/**
 * Rebuilds the storefront's search index, `canonical_parts_v4`, from
 * PostgreSQL.
 *
 * What it does and does not touch:
 *
 *  - It reads PostgreSQL and never writes to it. It assigns no slugs.
 *  - It writes to `canonical_parts_v4` only. Every write goes through
 *    `writableIndex()`, which refuses any other name.
 *  - It never moves an alias and never deletes an index. Switching the
 *    storefront to v4 is a separate, separately approved step.
 *  - A dry run builds every document and reports on them without calling
 *    OpenSearch at all.
 *
 * Run it as a standalone container on the app network, not with
 * `docker exec`: a job started inside the API container dies when that
 * container is recreated. See `rebuild-storefront-index.cli.ts`.
 */

import {
  buildStorefrontDocument,
  type StorefrontDocument,
} from './storefront-document.builder';
import {
  PROTECTED_INDEXES,
  STOREFRONT_INDEX,
  buildStorefrontIndexBody,
} from './storefront-index.schema';
import {
  VehicleNames,
  changedPartIds,
  eligiblePartIds,
  loadStorefrontParts,
  type StorefrontLoaderDb,
} from './storefront-part.loader';

/** The slice of the OpenSearch client the job uses. */
export interface RebuildSearchClient {
  indices: {
    exists(args: any): Promise<any>;
    create(args: any): Promise<any>;
    putSettings(args: any): Promise<any>;
    refresh(args: any): Promise<any>;
  };
  bulk(args: any): Promise<any>;
  search(args: any): Promise<any>;
  count(args: any): Promise<any>;
}

export interface RebuildOptions {
  /** Build and report; call OpenSearch for nothing. */
  dryRun?: boolean;
  /** Catch-up: only parts changed since this time. The index must exist. */
  since?: Date;
  /** Stop after this many parts (0 = all). A limited run never sweeps. */
  limit?: number;
  /** Parts per batch. */
  batch?: number;
  /** Batches in flight at once. */
  workers?: number;
  /** After a full run, remove documents for parts no longer eligible. */
  sweep?: boolean;
  /** How many sample documents to keep in the result (seller fields masked). */
  samples?: number;
}

export interface RebuildStats {
  index: string;
  mode: 'full' | 'catch-up';
  dryRun: boolean;
  candidates: number;
  scanned: number;
  indexed: number;
  /** Part exists but must not be in the index (hidden, or no visible offer). */
  notVisible: number;
  /** Id had no row in the database. */
  missing: number;
  removed: number;
  swept: number;
  failed: number;
  errors: string[];
  documentsInIndex: number | null;
  bytes: number;
  /** Documents carrying each field. */
  coverage: Record<string, number>;
  offers: {
    total: number;
    zeroPriced: number;
    byCurrency: Record<string, number>;
    byCondition: Record<string, number>;
  };
  fitmentRows: {
    total: number;
    inVehicleFilter: number;
    bySourceAndLevel: Record<string, number>;
  };
  largest: { fitments: number; vehicleModelYears: number; bytes: number };
  /** How often each part type was read from a title. */
  partTypeKeys: Record<string, number>;
  samples: StorefrontDocument[];
  elapsedMs: number;
}

const DEFAULT_BATCH = 500;
const DEFAULT_WORKERS = 4;
const SWEEP_PAGE = 5000;
const MAX_ERRORS_KEPT = 10;

const COVERAGE_FIELDS = [
  'manufacturerPartNumber',
  'oeNumbers',
  'normalizedPartNumbers',
  'interchangePartNumbers',
  'searchNumbers',
  'brand',
  'makes',
  'fitments',
  'fitmentsListed',
  'fitmentsConfirmed',
  'vehicleModels',
  'vehicleModelYears',
  'conditions',
  'sourceTags',
  'categoryGroup',
  'partTypeKey',
  'side',
  'positions',
  'hasImage',
  'minPriceAed',
] as const;

/** The only index this job may write to. Throws for anything else. */
export function writableIndex(index: string = STOREFRONT_INDEX): string {
  if (index !== STOREFRONT_INDEX || PROTECTED_INDEXES.includes(index)) {
    throw new Error(
      `Refusing to write to "${index}": the rebuild job writes to ${STOREFRONT_INDEX} only`,
    );
  }
  return index;
}

function bodyOf(response: any): any {
  return response?.body ?? response;
}

function present(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'boolean') return value;
  return value != null && value !== '';
}

/** A document with what identifies a seller removed, for logs and reports. */
export function maskForReport(
  document: StorefrontDocument,
): StorefrontDocument {
  return {
    ...document,
    sourceTags: undefined,
    listingUrl: undefined,
    ebayItemId: undefined,
    offers: (document.offers as Array<Record<string, unknown>>).map(
      ({ sellerId, sellerName, sourceTag, ...rest }) => rest,
    ),
  };
}

function emptyStats(options: RebuildOptions): RebuildStats {
  return {
    index: STOREFRONT_INDEX,
    mode: options.since ? 'catch-up' : 'full',
    dryRun: Boolean(options.dryRun),
    candidates: 0,
    scanned: 0,
    indexed: 0,
    notVisible: 0,
    missing: 0,
    removed: 0,
    swept: 0,
    failed: 0,
    errors: [],
    documentsInIndex: null,
    bytes: 0,
    coverage: Object.fromEntries(COVERAGE_FIELDS.map((field) => [field, 0])),
    offers: { total: 0, zeroPriced: 0, byCurrency: {}, byCondition: {} },
    fitmentRows: { total: 0, inVehicleFilter: 0, bySourceAndLevel: {} },
    largest: { fitments: 0, vehicleModelYears: 0, bytes: 0 },
    partTypeKeys: {},
    samples: [],
    elapsedMs: 0,
  };
}

const bump = (counts: Record<string, number>, key: string, by = 1) => {
  counts[key] = (counts[key] ?? 0) + by;
};

function recordError(stats: RebuildStats, message: string) {
  stats.failed++;
  if (stats.errors.length < MAX_ERRORS_KEPT) stats.errors.push(message);
}

function tally(stats: RebuildStats, document: StorefrontDocument, part: any) {
  const bytes = Buffer.byteLength(JSON.stringify(document));
  stats.bytes += bytes;
  stats.largest.bytes = Math.max(stats.largest.bytes, bytes);
  for (const field of COVERAGE_FIELDS)
    if (present(document[field])) stats.coverage[field]++;
  bump(
    stats.coverage,
    `brandKind:${(document.brandKind as string | null) ?? 'none'}`,
  );

  if (document.partTypeKey)
    bump(stats.partTypeKeys, document.partTypeKey as string);

  const offers = document.offers as Array<Record<string, unknown>>;
  stats.offers.total += offers.length;
  for (const offer of offers) {
    if (!(Number(offer.price) > 0)) stats.offers.zeroPriced++;
    bump(stats.offers.byCurrency, String(offer.currency ?? '(none)'));
    bump(stats.offers.byCondition, String(offer.condition ?? '(none)'));
  }

  const fitments = document.fitments as string[];
  const modelYears = document.vehicleModelYears as string[];
  stats.largest.fitments = Math.max(stats.largest.fitments, fitments.length);
  stats.largest.vehicleModelYears = Math.max(
    stats.largest.vehicleModelYears,
    modelYears.length,
  );
  const rows: any[] = Array.isArray(part?.fitments) ? part.fitments : [];
  stats.fitmentRows.total += rows.length;
  const inFilter = new Set(fitments);
  for (const row of rows) {
    if (inFilter.has(row.vehicleConfigId)) stats.fitmentRows.inVehicleFilter++;
    bump(
      stats.fitmentRows.bySourceAndLevel,
      `${String(row.source ?? '(none)').toUpperCase()} ${row.evidenceLevel ?? '?'}`,
    );
  }
}

async function indexExists(client: RebuildSearchClient): Promise<boolean> {
  const response = await client.indices.exists({ index: writableIndex() });
  const body = bodyOf(response);
  if (typeof body === 'boolean') return body;
  return response?.statusCode === 200;
}

/** Send index and delete operations; count what OpenSearch refused. */
async function sendBulk(
  client: RebuildSearchClient,
  documents: StorefrontDocument[],
  removals: string[],
  stats: RebuildStats,
): Promise<void> {
  const index = writableIndex();
  const body: unknown[] = [];
  for (const document of documents) {
    body.push({ index: { _index: index, _id: document.id } });
    body.push(document);
  }
  for (const id of removals) body.push({ delete: { _index: index, _id: id } });
  if (body.length === 0) return;

  const response = bodyOf(await client.bulk({ body, refresh: false }));
  const items: any[] = response?.items ?? [];
  let refusedIndexes = 0;
  let removed = 0;
  for (const item of items) {
    const action = item.index ?? item.delete;
    if (action?.error) {
      if (item.index) refusedIndexes++;
      recordError(
        stats,
        `${action._id}: ${action.error.type}: ${action.error.reason}`,
      );
    } else if (item.delete && action?.result === 'deleted') {
      removed++;
    }
  }
  stats.indexed += documents.length - refusedIndexes;
  stats.removed += removed;
}

/** Remove documents whose part is no longer eligible. */
async function sweep(
  client: RebuildSearchClient,
  keep: Set<string>,
  stats: RebuildStats,
): Promise<void> {
  const index = writableIndex();
  let after: unknown[] | undefined;
  for (;;) {
    const response = bodyOf(
      await client.search({
        index,
        body: {
          size: SWEEP_PAGE,
          _source: false,
          sort: [{ id: 'asc' }],
          query: { match_all: {} },
          ...(after ? { search_after: after } : {}),
        },
      }),
    );
    const hits: any[] = response?.hits?.hits ?? [];
    if (hits.length === 0) break;
    after = hits[hits.length - 1].sort;
    const stale = hits.map((hit) => hit._id).filter((id) => !keep.has(id));
    if (stale.length) {
      const before = stats.removed;
      await sendBulk(client, [], stale, stats);
      stats.swept += stats.removed - before;
    }
    if (hits.length < SWEEP_PAGE) break;
  }
}

export async function runStorefrontRebuild(
  deps: {
    db: StorefrontLoaderDb;
    /** Not used, and may be omitted, on a dry run. */
    client?: RebuildSearchClient;
    log?: (line: string) => void;
    now?: () => Date;
  },
  options: RebuildOptions = {},
): Promise<RebuildStats> {
  const startedAt = Date.now();
  const log = deps.log ?? (() => undefined);
  const now = deps.now ?? (() => new Date());
  const dryRun = Boolean(options.dryRun);
  const batch = Math.max(1, options.batch ?? DEFAULT_BATCH);
  const workers = Math.max(1, Math.min(16, options.workers ?? DEFAULT_WORKERS));
  const limit = Math.max(0, options.limit ?? 0);
  const stats = emptyStats(options);
  const client = dryRun ? undefined : deps.client;
  if (!dryRun && !client)
    throw new Error(
      'An OpenSearch client is required unless this is a dry run',
    );

  const all = options.since
    ? await changedPartIds(deps.db, options.since)
    : await eligiblePartIds(deps.db);
  const ids = limit ? all.slice(0, limit) : all;
  stats.candidates = ids.length;
  log(
    `${stats.mode} run, ${dryRun ? 'dry (no index writes)' : `writing ${STOREFRONT_INDEX}`}: ` +
      `${ids.length} parts${limit && all.length > limit ? ` of ${all.length}` : ''}`,
  );

  if (client) {
    if (!(await indexExists(client))) {
      // A catch-up against a missing index would let OpenSearch create it
      // with a guessed mapping on the first write.
      if (options.since)
        throw new Error(
          `${STOREFRONT_INDEX} does not exist: run the full build before a catch-up`,
        );
      await client.indices.create({
        index: writableIndex(),
        body: buildStorefrontIndexBody(),
      });
      log(`created ${STOREFRONT_INDEX}`);
    }
    if (!options.since)
      await client.indices.putSettings({
        index: writableIndex(),
        body: { 'index.refresh_interval': '-1' },
      });
  }

  const names = new VehicleNames(deps.db);
  await names.loadModels();
  log(`vehicle tables: ${names.modelCount} models`);

  const queue: string[][] = [];
  for (let i = 0; i < ids.length; i += batch)
    queue.push(ids.slice(i, i + batch));
  const wantedSamples = Math.max(0, options.samples ?? 0);
  let lastLogged = 0;

  const work = async () => {
    for (;;) {
      const slice = queue.shift();
      if (!slice) return;
      const parts = await loadStorefrontParts(deps.db, slice, names);
      const byId = new Map(parts.map((part) => [part.id, part]));
      const documents: StorefrontDocument[] = [];
      const removals: string[] = [];
      for (const id of slice) {
        stats.scanned++;
        const part = byId.get(id);
        if (!part) {
          stats.missing++;
          removals.push(id);
          continue;
        }
        let document: StorefrontDocument | null;
        try {
          document = buildStorefrontDocument(part, {
            knownModel: names.knownModel,
            now: now(),
          });
        } catch (error: any) {
          recordError(stats, `${id}: build failed: ${error?.message ?? error}`);
          continue;
        }
        if (!document) {
          stats.notVisible++;
          removals.push(id);
          continue;
        }
        tally(stats, document, part);
        if (stats.samples.length < wantedSamples)
          stats.samples.push(maskForReport(document));
        documents.push(document);
      }
      if (client) await sendBulk(client, documents, removals, stats);
      else stats.indexed += documents.length;

      if (stats.scanned - lastLogged >= 5000 || queue.length === 0) {
        lastLogged = stats.scanned;
        const seconds = Math.max((Date.now() - startedAt) / 1000, 0.001);
        log(
          `scanned=${stats.scanned}/${ids.length} indexed=${stats.indexed} ` +
            `notVisible=${stats.notVisible} missing=${stats.missing} ` +
            `failed=${stats.failed} (${(stats.scanned / seconds).toFixed(0)}/s)`,
        );
      }
    }
  };

  try {
    await Promise.all(
      Array.from(
        { length: Math.min(workers, Math.max(queue.length, 1)) },
        work,
      ),
    );
  } finally {
    if (client) {
      // Restored even when a batch failed, so a broken run cannot leave the
      // index without refresh.
      await client.indices.putSettings({
        index: writableIndex(),
        body: { 'index.refresh_interval': '1s' },
      });
      await client.indices.refresh({ index: writableIndex() });
    }
  }

  if (client) {
    const fullAndUnlimited = !options.since && !limit;
    if (fullAndUnlimited && options.sweep !== false && stats.failed === 0) {
      await sweep(client, new Set(ids), stats);
      await client.indices.refresh({ index: writableIndex() });
      log(
        `sweep removed ${stats.swept} documents for parts no longer eligible`,
      );
    } else if (fullAndUnlimited && options.sweep !== false) {
      log('sweep skipped: the run had failures');
    }
    const counted = bodyOf(await client.count({ index: writableIndex() }));
    stats.documentsInIndex = Number(counted?.count ?? 0);
  }

  stats.elapsedMs = Date.now() - startedAt;
  return stats;
}

/** The result as lines for a log. */
export function describeRebuild(stats: RebuildStats): string[] {
  const share = (count: number) =>
    `${count} (${((count / Math.max(stats.indexed, 1)) * 100).toFixed(1)}%)`;
  const sorted = (counts: Record<string, number>) =>
    Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .map(([key, count]) => `${key}=${count}`)
      .join(' ');
  const lines = [
    `index                 ${stats.index}`,
    `mode                  ${stats.mode}${stats.dryRun ? ', dry run (nothing written)' : ''}`,
    `parts considered      ${stats.candidates}`,
    `documents built       ${stats.indexed}`,
    `not buyer-visible     ${stats.notVisible}`,
    `id not in database    ${stats.missing}`,
    `removed from index    ${stats.removed} (of which swept ${stats.swept})`,
    `failed                ${stats.failed}`,
    `documents in index    ${stats.documentsInIndex ?? 'not read (dry run)'}`,
    `size of documents     ${(stats.bytes / 1_048_576).toFixed(1)} MB of JSON, largest ${stats.largest.bytes} bytes`,
    `elapsed               ${(stats.elapsedMs / 1000).toFixed(0)} s (${(stats.scanned / Math.max(stats.elapsedMs / 1000, 0.001)).toFixed(0)} parts/s)`,
    '',
    'documents with each field:',
    ...Object.entries(stats.coverage).map(
      ([field, count]) => `  ${field.padEnd(26)} ${share(count)}`,
    ),
    '',
    `offers                ${stats.offers.total}, priced at zero or below: ${stats.offers.zeroPriced}`,
    `  by currency         ${sorted(stats.offers.byCurrency)}`,
    `  by condition        ${sorted(stats.offers.byCondition)}`,
    `fitment rows          ${stats.fitmentRows.total}, in the vehicle filter: ${stats.fitmentRows.inVehicleFilter}`,
    `  by source and level ${sorted(stats.fitmentRows.bySourceAndLevel)}`,
    `largest document      ${stats.largest.fitments} configurations, ${stats.largest.vehicleModelYears} model-years`,
    `part types from titles ${Object.keys(stats.partTypeKeys).length} distinct; most common: ${Object.entries(
      stats.partTypeKeys,
    )
      .sort((a, b) => b[1] - a[1])
      .slice(0, 30)
      .map(([key, count]) => `${key}=${count}`)
      .join(', ')}`,
  ];
  if (stats.errors.length)
    lines.push('', 'first errors:', ...stats.errors.map((e) => `  ${e}`));
  return lines;
}
