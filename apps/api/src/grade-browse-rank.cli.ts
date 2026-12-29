/**
 * Writes `coverGrade` and `browseSlot` on the buyer browse index, which set the
 * "Recommended" order (see modules/search/browse-rank.util.ts).
 *
 * Both depend on the whole catalogue, so run this after imports and on a daily
 * schedule. A listing added since the last run keeps its place after the graded
 * ones until then. Safe to re-run: only changed documents are written, and only
 * these two fields.
 *
 * A listing with no usable photo anywhere in its gallery is marked
 * `photoUnusable`, which the admin switch hides, and recorded in
 * `PartPhotoChoice` for the part page and sitemaps (photo-choice.util.ts).
 * One with a brand and a part number is shown as text instead: its photos go to
 * `PhotoBlock`, and its document keeps none.
 * Photos are never reordered; a document an earlier run reordered is put back
 * in the database's order.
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
import {
  importedOrder,
  noUsablePhoto,
  readsWithoutPhoto,
} from './modules/search/photo-choice.util';
import {
  EVERY_PART,
  photoKey,
  type PhotoBlockReason,
} from './modules/search/photo-block.service';
import { HIDE_PHOTOS_SETTING_KEY } from './modules/search/photo-hiding.service';

const PAGE = 5000;
const BATCH = 2000;
const LOOKERS = 16;
/** Share of the catalogue one run may newly hide while the switch is on. */
const MAX_NEW_HIDDEN_SHARE = 0.02;

type Listing = RankInput &
  Partial<BrowseRank> & {
    title?: string;
    brand?: string | null;
    manufacturerPartNumber?: string | null;
    oeNumbers?: string[] | null;
    /** Set on a document an earlier run reordered: its imported first photo. */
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
          'brand',
          'manufacturerPartNumber',
          'oeNumbers',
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
  reason: string;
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

/** Puts back the imported order of any document an earlier run reordered. */
async function restoreOrder(
  prisma: PrismaService,
  listings: Listing[],
): Promise<Set<string>> {
  const moved = listings.filter((listing) => listing.originalCover);
  console.log(`[browse-rank] restoring photo order on ${moved.length}`);
  for (let i = 0; i < moved.length; i += BATCH) {
    const batch = moved.slice(i, i + BATCH);
    const rows = await prisma.canonicalPart.findMany({
      where: { id: { in: batch.map((listing) => listing.id) } },
      select: { id: true, imageUrls: true },
    });
    const imported = new Map(rows.map((row) => [row.id, row.imageUrls]));
    for (const listing of batch) {
      listing.imageUrls = importedOrder(
        listing.imageUrls ?? [],
        listing.originalCover!,
        imported.get(listing.id),
      );
      listing.originalCover = null;
    }
  }
  return new Set(moved.map((listing) => listing.id));
}

/**
 * Looks at covers, then through the gallery of each listing whose cover cannot
 * show the part. Only photos not seen before, and those that were missing last
 * time, are fetched; without a site, none are.
 */
async function findUnusable(
  listings: Listing[],
  site: string,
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

  const covers = [
    ...new Set(listings.flatMap((l) => l.imageUrls?.slice(0, 1) ?? [])),
  ];
  console.log(`[browse-rank] looking at ${covers.length} covers`);
  await inParallel(covers, async (url) => {
    await lookAt(url);
  });

  const choices: Choice[] = [];
  const updated = new Set<string>();
  console.log('[browse-rank] looking through galleries with a weak cover');
  await inParallel(listings, async (listing) => {
    const imageUrls = listing.imageUrls ?? [];
    const looked: string[] = [];
    const reason = await noUsablePhoto({
      imageUrls,
      used: !!listing.offers?.some((offer) => offer.condition === 'USED'),
      lookAt: (url) => {
        looked.push(url);
        return lookAt(url);
      },
      reviewedWeak: REVIEWED_WEAK_COVERS,
    });
    if (reason) {
      choices.push({
        canonicalPartId: listing.id,
        coverUrl: imageUrls[0] ?? null,
        reason,
      });
    }

    // An earlier "missing" that this run could not confirm is dropped.
    const coverLook =
      seen.get(imageUrls[0] ?? '') ??
      (site && listing.coverLook?.gone ? null : listing.coverLook);
    const galleryLooks = looked
      .filter((url) => url !== imageUrls[0])
      .flatMap((url) => seen.get(url) ?? []);
    if (
      JSON.stringify(coverLook) !== JSON.stringify(listing.coverLook) ||
      JSON.stringify(galleryLooks) !==
        JSON.stringify(listing.galleryLooks ?? [])
    ) {
      updated.add(listing.id);
    }
    Object.assign(listing, { coverLook, galleryLooks });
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
    .filter((c) => !known.has(c.canonicalPartId))
    .map((c) => c.canonicalPartId);
  return added.length > listings.length * MAX_NEW_HIDDEN_SHARE
    ? new Set(added)
    : new Set();
}

const BLOCK_REASONS: Record<string, PhotoBlockReason> = {
  missing: 'MISSING',
  diagram: 'CATALOGUE_PAGE',
  'drawing or text on a used part': 'CATALOGUE_PAGE',
};

/** Records why a listing now shown as text lost its photos. */
async function blockPhotos(
  prisma: PrismaService,
  shownAsText: Array<{ id: string; urls: string[]; reason: string }>,
) {
  const rows = shownAsText.flatMap(({ id, urls, reason }) =>
    [...new Set(urls.map(photoKey))].map((key) => ({
      photoKey: key,
      canonicalPartId: id,
      reason: BLOCK_REASONS[reason] ?? 'WRONG_PART',
      detail: reason,
      source: 'grade-browse-rank',
    })),
  );
  for (let i = 0; i < rows.length; i += BATCH) {
    // A decision staff made before stands.
    await prisma.photoBlock.createMany({
      data: rows.slice(i, i + BATCH),
      skipDuplicates: true,
    });
  }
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
  const restored = prisma
    ? await restoreOrder(prisma, listings)
    : new Set<string>();
  const { choices, updated } = await findUnusable(listings, option('site', ''));
  for (const id of restored) updated.add(id);
  const held = prisma
    ? await heldBack(prisma, listings, choices)
    : new Set<string>();
  // A photo staff allowed on a listing outranks what this run sees in it.
  const allowed = new Set(
    (
      (await prisma?.photoBlock.findMany({
        where: { status: 'ALLOWED', canonicalPartId: { not: EVERY_PART } },
        select: { canonicalPartId: true },
      })) ?? []
    ).map((row) => row.canonicalPartId),
  );
  const accepted = choices.filter(
    (c) => !held.has(c.canonicalPartId) && !allowed.has(c.canonicalPartId),
  );
  const byId = new Map(listings.map((listing) => [listing.id, listing]));
  const asText = accepted.filter((c) =>
    readsWithoutPhoto(byId.get(c.canonicalPartId)!),
  );
  const textIds = new Set(asText.map((c) => c.canonicalPartId));
  const kept = accepted.filter((c) => !textIds.has(c.canonicalPartId));
  const shownAsText = asText.flatMap((c) => {
    const listing = byId.get(c.canonicalPartId)!;
    const urls = listing.imageUrls ?? [];
    if (!urls.length) return [];
    listing.imageUrls = [];
    updated.add(listing.id);
    return [{ id: listing.id, urls, reason: c.reason }];
  });
  console.log(`[browse-rank] ${asText.length} shown as text`);
  const unusable = new Set(kept.map((c) => c.canonicalPartId));
  for (const listing of listings) {
    if (unusable.has(listing.id) !== !!listing.photoUnusable) {
      updated.add(listing.id);
    }
    listing.photoUnusable = unusable.has(listing.id);
  }
  console.log(`[browse-rank] ${unusable.size} without a usable photo`);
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
              ...(listing.coverLook !== undefined
                ? { coverLook: listing.coverLook }
                : {}),
              imageUrls: listing.imageUrls,
              hasImage: (listing.imageUrls ?? []).length > 0,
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
    await blockPhotos(prisma, shownAsText);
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
