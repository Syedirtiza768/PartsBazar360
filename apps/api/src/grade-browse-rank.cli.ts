/**
 * Writes `coverGrade` and `browseSlot` on the buyer browse index, which set the
 * "Recommended" order (see modules/search/browse-rank.util.ts).
 *
 * Both depend on the whole catalogue, so run this after imports and on a daily
 * schedule. A listing added since the last run keeps its place after the graded
 * ones until then. Safe to re-run: only changed documents are written, and only
 * these two fields.
 *
 * A listing whose first photo is weak also has its gallery looked through: a
 * photo that shows the part is moved to the front (photo-choice.util.ts), and
 * a listing with none is marked `photoUnusable`, which the admin switch hides.
 * Both are recorded in `PartPhotoChoice` for the part page and sitemaps.
 * With the switch on, a run that would hide over 2% more of the catalogue than
 * before hides none of the new ones and fails; --allow-large-hide accepts it.
 *
 *   node dist/src/grade-browse-rank.cli.js --dry-run
 *   node dist/src/grade-browse-rank.cli.js
 *   node dist/src/grade-browse-rank.cli.js --shared-limit 20
 *
 * With --site, covers not looked at before are downloaded and read
 * (cover-look.util.ts). What was seen is kept on the document, so later runs
 * fetch only new covers. The first run fetches them all.
 *   node dist/src/grade-browse-rank.cli.js --site https://partsbazar360.com
 */
import { Client } from '@opensearch-project/opensearch';
import { PrismaService } from './prisma.service';
import { lookAtCover, type CoverLook } from './modules/search/cover-look.util';
import {
  COVER_WEAK,
  DEFAULT_SHARED_PHOTO_LIMIT,
  rankListings,
  type BrowseRank,
  type RankInput,
} from './modules/search/browse-rank.util';
import { REVIEWED_WEAK_COVERS } from './modules/search/reviewed-weak-covers';
import { choosePhoto, withFront } from './modules/search/photo-choice.util';
import { HIDE_PHOTOS_SETTING_KEY } from './modules/search/photo-hiding.service';

const PAGE = 5000;
const BATCH = 2000;
const LOOKERS = 16;
/** Share of the catalogue one run may newly hide while the switch is on. */
const MAX_NEW_HIDDEN_SHARE = 0.02;

type Listing = RankInput &
  Partial<BrowseRank> & {
    title?: string;
    /** The first photo as imported, when another was moved ahead of it. */
    originalCover?: string | null;
    galleryLooks?: CoverLook[];
    photoUnusable?: boolean;
  };

function option(name: string, fallback: string): string {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return fallback;
  return process.argv[index + 1] ?? fallback;
}

async function readAll(client: Client, index: string): Promise<Listing[]> {
  const listings: Listing[] = [];
  let after: unknown;
  for (;;) {
    const response: any = await client.search({
      index,
      body: {
        size: PAGE,
        sort: [{ id: { order: 'asc' } }],
        ...(after ? { search_after: after } : {}),
        _source: [
          'title',
          'imageUrls',
          'createdAt',
          'categoryGroup',
          'offers.sourceTag',
          'offers.condition',
          'coverGrade',
          'browseSlot',
          'coverLook',
          'originalCover',
          'galleryLooks',
          'photoUnusable',
        ],
      } as any,
    });
    const hits = response.body.hits.hits;
    if (!hits.length) return listings;
    after = hits[hits.length - 1].sort;
    for (const hit of hits) listings.push({ ...hit._source, id: hit._id });
  }
}

type Choice = {
  canonicalPartId: string;
  coverUrl: string | null;
  frontUrl: string | null;
  reason: string | null;
};

async function inParallel<T>(items: T[], work: (item: T) => Promise<void>) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      await work(items[next++]);
      if (next % 5000 === 0)
        console.log(`[browse-rank] ${next}/${items.length}`);
    }
  };
  await Promise.all(Array.from({ length: LOOKERS }, worker));
}

/**
 * Looks at covers, then through the gallery of each listing whose cover is
 * weak, and puts the chosen photo first. Only photos not seen before, and
 * those that were missing last time, are fetched; without a site, none are.
 */
async function choosePhotos(
  listings: Listing[],
  site: string,
  sharedLimit: number,
): Promise<{ choices: Choice[]; updated: Set<string> }> {
  const seen = new Map<string, CoverLook>();
  for (const listing of listings) {
    for (const look of [listing.coverLook, ...(listing.galleryLooks ?? [])]) {
      if (look && !(site && look.gone)) seen.set(look.url, look);
    }
  }
  const pending = new Map<string, Promise<CoverLook | null>>();
  const lookAt = (url: string): Promise<CoverLook | null> => {
    const known = seen.get(url);
    if (known || !site) return Promise.resolve(known ?? null);
    let fetched = pending.get(url);
    if (!fetched) {
      fetched = lookAtCover(url, site).then((look) => {
        if (look) seen.set(url, look);
        return look;
      });
      pending.set(url, fetched);
    }
    return fetched;
  };

  // Put back the imported order, so each run judges the same gallery.
  const stored = new Map<string, string>();
  for (const listing of listings) {
    stored.set(listing.id, JSON.stringify(listing.imageUrls ?? []));
    listing.imageUrls = withFront(
      listing.imageUrls ?? [],
      listing.originalCover,
    );
  }

  const covers = [
    ...new Set(listings.flatMap((l) => l.imageUrls!.slice(0, 1))),
  ];
  console.log(`[browse-rank] looking at ${covers.length} covers`);
  await inParallel(covers, async (url) => {
    await lookAt(url);
  });

  const perPhoto = new Map<string, number>();
  const perHash = new Map<string, number>();
  for (const { imageUrls } of listings) {
    for (const url of new Set(imageUrls)) {
      perPhoto.set(url, (perPhoto.get(url) ?? 0) + 1);
    }
    const hash = seen.get(imageUrls![0] ?? '')?.hash;
    if (hash) perHash.set(hash, (perHash.get(hash) ?? 0) + 1);
  }
  const isShared = (url: string) =>
    (perPhoto.get(url) ?? 0) >= sharedLimit ||
    (perHash.get(seen.get(url)?.hash ?? '') ?? 0) >= sharedLimit;

  const choices: Choice[] = [];
  const updated = new Set<string>();
  console.log('[browse-rank] looking through galleries with a weak cover');
  await inParallel(listings, async (listing) => {
    const imageUrls = listing.imageUrls!;
    const looked: string[] = [];
    const choice = await choosePhoto({
      imageUrls,
      used: !!listing.offers?.some((offer) => offer.condition === 'USED'),
      lookAt: (url) => {
        looked.push(url);
        return lookAt(url);
      },
      isShared,
      reviewedWeak: REVIEWED_WEAK_COVERS,
    });
    const original = imageUrls[0];
    if (choice.front || choice.unusable) {
      choices.push({
        canonicalPartId: listing.id,
        coverUrl: original ?? null,
        frontUrl: choice.front ?? null,
        reason: choice.unusable ?? null,
      });
    }

    const ordered = withFront(imageUrls, choice.front);
    const coverLook = seen.get(ordered[0] ?? '') ?? listing.coverLook;
    const galleryLooks = looked
      .filter((url) => url !== ordered[0])
      .flatMap((url) => seen.get(url) ?? []);
    const next = {
      imageUrls: ordered,
      originalCover: choice.front ? original : null,
      photoUnusable: !!choice.unusable,
      coverLook,
      galleryLooks,
    };
    const changed =
      JSON.stringify(ordered) !== stored.get(listing.id) ||
      next.originalCover !== (listing.originalCover ?? null) ||
      next.photoUnusable !== !!listing.photoUnusable ||
      JSON.stringify(coverLook) !== JSON.stringify(listing.coverLook) ||
      JSON.stringify(galleryLooks) !==
        JSON.stringify(listing.galleryLooks ?? []);
    // photoUnusable keeps its old value here until the hide limit is checked.
    Object.assign(listing, next, { photoUnusable: listing.photoUnusable });
    if (next.photoUnusable !== !!listing.photoUnusable || changed) {
      updated.add(listing.id);
    }
  });
  return { choices, updated };
}

/**
 * Stops a bad night at the image server from emptying the shop: returns the
 * ids that may not be newly hidden in this run.
 */
async function heldBack(
  prisma: PrismaService,
  listings: Listing[],
  choices: Choice[],
): Promise<Set<string>> {
  if (process.argv.includes('--allow-large-hide')) return new Set();
  const [setting, before] = await Promise.all([
    prisma.appSetting.findUnique({ where: { key: HIDE_PHOTOS_SETTING_KEY } }),
    prisma.partPhotoChoice.findMany({
      where: { frontUrl: null },
      select: { canonicalPartId: true },
    }),
  ]);
  if ((setting?.value as { enabled?: boolean } | null)?.enabled !== true) {
    return new Set();
  }
  const known = new Set(before.map((row) => row.canonicalPartId));
  const added = choices
    .filter((c) => !c.frontUrl && !known.has(c.canonicalPartId))
    .map((c) => c.canonicalPartId);
  return added.length > listings.length * MAX_NEW_HIDDEN_SHARE
    ? new Set(added)
    : new Set();
}

async function saveChoices(prisma: PrismaService, choices: Choice[]) {
  await prisma.$transaction(
    async (tx) => {
      await tx.partPhotoChoice.deleteMany();
      for (let i = 0; i < choices.length; i += BATCH) {
        await tx.partPhotoChoice.createMany({
          data: choices.slice(i, i + BATCH),
        });
      }
    },
    { timeout: 300_000 },
  );
}

async function main(): Promise<void> {
  const client = new Client({
    node: process.env.OPENSEARCH_URL || 'http://opensearch:9200',
  });
  const index = option('index', 'canonical_parts');
  const dryRun = process.argv.includes('--dry-run');
  const sharedLimit = Number(
    option('shared-limit', String(DEFAULT_SHARED_PHOTO_LIMIT)),
  );
  if (!Number.isInteger(sharedLimit) || sharedLimit < 2) {
    throw new Error('--shared-limit must be a whole number of 2 or more');
  }

  // Reach the database before the long look at the pictures, not after it.
  // A dry run needs none, so it can run before the migration.
  const prisma = dryRun ? null : new PrismaService();
  await prisma?.partPhotoChoice.count();

  const listings = await readAll(client, index);
  const { choices, updated } = await choosePhotos(
    listings,
    option('site', ''),
    sharedLimit,
  );
  const held = prisma
    ? await heldBack(prisma, listings, choices)
    : new Set<string>();
  const kept = choices.filter((c) => !held.has(c.canonicalPartId));
  const unusable = new Set(
    kept.filter((c) => !c.frontUrl).map((c) => c.canonicalPartId),
  );
  for (const listing of listings) {
    if (unusable.has(listing.id) !== !!listing.photoUnusable) {
      updated.add(listing.id);
    }
    listing.photoUnusable = unusable.has(listing.id);
  }
  console.log(
    `[browse-rank] ${unusable.size} without a usable photo, ${kept.length - unusable.size} led by a later photo`,
  );
  const ranks = rankListings(listings, {
    sharedLimit,
    weakCovers: REVIEWED_WEAK_COVERS,
  });
  const changed = listings.filter((listing) => {
    const rank = ranks.get(listing.id)!;
    return (
      updated.has(listing.id) ||
      rank.coverGrade !== listing.coverGrade ||
      rank.browseSlot !== listing.browseSlot
    );
  });
  const weak = [...ranks.values()].filter(
    (rank) => rank.coverGrade === COVER_WEAK,
  ).length;
  console.log(
    `[browse-rank] ${listings.length} listings, ${weak} with a weak cover, ${changed.length} to write`,
  );

  const gone = listings.filter((l) => l.coverLook?.gone).length;
  const drawn = listings.filter((l) => l.coverLook?.drawing).length;
  console.log(
    `[browse-rank] covers missing: ${gone}, drawings or text: ${drawn}`,
  );

  if (dryRun) {
    console.log('[browse-rank] dry run, no writes. First 24 would be:');
    const order = [...listings].sort((a, b) => {
      const x = ranks.get(a.id)!;
      const y = ranks.get(b.id)!;
      return (
        y.coverGrade - x.coverGrade ||
        x.browseSlot - y.browseSlot ||
        String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')) ||
        a.id.localeCompare(b.id)
      );
    });
    for (const listing of order.slice(0, 24)) {
      console.log(
        JSON.stringify([
          listing.offers?.[0]?.sourceTag,
          listing.categoryGroup,
          listing.title,
          listing.imageUrls?.[0],
        ]),
      );
    }
    return;
  }

  await client.indices.putMapping({
    index,
    body: {
      properties: {
        coverGrade: { type: 'byte' },
        browseSlot: { type: 'integer' },
        coverLook: { type: 'object', enabled: false },
        galleryLooks: { type: 'object', enabled: false },
        originalCover: { type: 'keyword', index: false },
        photoUnusable: { type: 'boolean' },
      },
    },
  });
  let failed = 0;
  for (let i = 0; i < changed.length; i += BATCH) {
    const response: any = await client.bulk(
      {
        body: changed.slice(i, i + BATCH).flatMap((listing) => [
          { update: { _index: index, _id: listing.id } },
          {
            doc: {
              ...ranks.get(listing.id),
              ...(listing.coverLook ? { coverLook: listing.coverLook } : {}),
              imageUrls: listing.imageUrls,
              originalCover: listing.originalCover ?? null,
              galleryLooks: listing.galleryLooks ?? [],
              photoUnusable: listing.photoUnusable,
            },
          },
        ]),
      },
      { requestTimeout: 120_000 },
    );
    // A listing removed since it was read is not an error.
    failed += response.body.items.filter(
      (item: any) => item.update.error && item.update.status !== 404,
    ).length;
    console.log(
      `[browse-rank] ${Math.min(i + BATCH, changed.length)}/${changed.length}`,
    );
  }
  if (prisma) {
    await saveChoices(prisma, kept);
    await prisma.onModuleDestroy();
  }
  if (failed) throw new Error(`${failed} documents were not written`);
  if (held.size) {
    throw new Error(
      `${held.size} more listings would be hidden than at the last run; they are still shown. Check the image server, then run with --allow-large-hide.`,
    );
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
