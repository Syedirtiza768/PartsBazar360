/**
 * Writes `coverGrade` and `browseSlot` on the buyer browse index, which set the
 * "Recommended" order (see modules/search/browse-rank.util.ts).
 *
 * Both depend on the whole catalogue, so run this after imports and on a daily
 * schedule. A listing added since the last run keeps its place after the graded
 * ones until then. Safe to re-run: only changed documents are written, and only
 * these two fields. Reads and writes OpenSearch alone.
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
import { lookAtCover, type CoverLook } from './modules/search/cover-look.util';
import {
  COVER_WEAK,
  DEFAULT_SHARED_PHOTO_LIMIT,
  rankListings,
  type BrowseRank,
  type RankInput,
} from './modules/search/browse-rank.util';
import { REVIEWED_WEAK_COVERS } from './modules/search/reviewed-weak-covers';

const PAGE = 5000;
const BATCH = 2000;
const LOOKERS = 16;

type Listing = RankInput & Partial<BrowseRank> & { title?: string };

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
        ],
      } as any,
    });
    const hits = response.body.hits.hits;
    if (!hits.length) return listings;
    after = hits[hits.length - 1].sort;
    for (const hit of hits) listings.push({ ...hit._source, id: hit._id });
  }
}

/** Fetches the covers not seen yet, and those that were missing last time. */
async function lookAtNewCovers(
  listings: Listing[],
  site: string,
): Promise<Set<string>> {
  const seen = new Map<string, CoverLook>();
  for (const { coverLook } of listings) {
    if (coverLook && !coverLook.gone) seen.set(coverLook.url, coverLook);
  }
  const queue = [
    ...new Set(listings.flatMap((l) => l.imageUrls?.slice(0, 1) ?? [])),
  ].filter((url) => !seen.has(url));
  console.log(`[browse-rank] looking at ${queue.length} covers`);

  let next = 0;
  const worker = async () => {
    while (next < queue.length) {
      const url = queue[next++];
      const look = await lookAtCover(url, site);
      if (look) seen.set(url, look);
      if (next % 5000 === 0)
        console.log(`[browse-rank] ${next}/${queue.length}`);
    }
  };
  await Promise.all(Array.from({ length: LOOKERS }, worker));

  const updated = new Set<string>();
  for (const listing of listings) {
    const look = seen.get(listing.imageUrls?.[0] ?? '');
    if (look && JSON.stringify(look) !== JSON.stringify(listing.coverLook)) {
      listing.coverLook = look;
      updated.add(listing.id);
    }
  }
  return updated;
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

  const listings = await readAll(client, index);
  const site = option('site', '');
  const looked = site
    ? await lookAtNewCovers(listings, site)
    : new Set<string>();
  const ranks = rankListings(listings, {
    sharedLimit,
    weakCovers: REVIEWED_WEAK_COVERS,
  });
  const changed = listings.filter((listing) => {
    const rank = ranks.get(listing.id)!;
    return (
      looked.has(listing.id) ||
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
  if (failed) throw new Error(`${failed} documents were not written`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
