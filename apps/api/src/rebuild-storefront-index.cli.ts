/**
 * Build or catch up the storefront's rebuilt search index,
 * `canonical_parts_v4`, from PostgreSQL.
 *
 * It writes to `canonical_parts_v4` and nowhere else: not to the database
 * (the connection is opened read-only and the job stops if it is not), not to
 * `canonical_parts` or `canonical_parts_v3`, and not to any alias. Nothing a
 * buyer sees changes when it runs. Pointing the storefront at v4 is a separate
 * step.
 *
 *   node dist/src/rebuild-storefront-index.cli.js --dry-run
 *       Build every document and print coverage. OpenSearch is not called.
 *   node dist/src/rebuild-storefront-index.cli.js --dry-run --limit 2000 --samples 3
 *   node dist/src/rebuild-storefront-index.cli.js
 *       Create the index if it is missing, write every eligible part, then
 *       remove documents for parts that are no longer eligible.
 *   node dist/src/rebuild-storefront-index.cli.js --since 2026-12-12T08:00:00Z
 *       Catch-up: re-write parts changed since then, remove the ones that
 *       stopped being visible. Needs the index to exist.
 *
 * Options: --dry-run, --since <ISO time>, --limit <n>, --batch <n> (500),
 *          --workers <n> (4), --no-sweep, --samples <n>.
 *
 * It does not load the Nest application, so none of the app's start-up work
 * (index settings, queues, the outbox runner) happens in this process.
 *
 * On the server, run it as its own container on the data network rather than
 * with `docker exec` (a job inside the API container dies when that container
 * is recreated):
 *
 *   docker run -d --name pb-storefront-rebuild \
 *     --network partsbazar360_data-network \
 *     -e DATABASE_URL="$(docker exec partsbazar360-api-1 printenv DATABASE_URL)" \
 *     -e OPENSEARCH_URL="$(docker exec partsbazar360-api-1 printenv OPENSEARCH_URL)" \
 *     partsbazar360-api sh -c 'cd /app && node dist/src/rebuild-storefront-index.cli.js'
 */
import 'dotenv/config';
import { Client } from '@opensearch-project/opensearch';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import {
  describeRebuild,
  runStorefrontRebuild,
  type RebuildOptions,
} from './modules/search/index/storefront-rebuild';

function value(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return undefined;
  const next = process.argv[index + 1];
  return next && !next.startsWith('--') ? next : undefined;
}

const flag = (name: string) => process.argv.includes(`--${name}`);

function numberOption(name: string): number | undefined {
  const raw = value(name);
  if (raw == null) return undefined;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0)
    throw new Error(`--${name} must be a number, got "${raw}"`);
  return parsed;
}

export function readOptions(): RebuildOptions {
  const sinceRaw = value('since');
  let since: Date | undefined;
  if (flag('since')) {
    since = new Date(sinceRaw ?? '');
    if (Number.isNaN(since.getTime()))
      throw new Error(`--since needs an ISO time, got "${sinceRaw ?? ''}"`);
  }
  return {
    dryRun: flag('dry-run'),
    since,
    limit: numberOption('limit'),
    batch: numberOption('batch'),
    workers: numberOption('workers'),
    sweep: !flag('no-sweep'),
    samples: numberOption('samples'),
  };
}

async function main(): Promise<void> {
  const options = readOptions();
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');

  // Every session is read-only: a write from this process fails in PostgreSQL
  // itself, whatever the code does.
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: Math.max(2, Number(process.env.DATABASE_POOL_MAX || 6)),
    options: '-c default_transaction_read_only=on',
  });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

  try {
    const readOnly = await pool.query('SHOW default_transaction_read_only');
    if (readOnly.rows[0]?.default_transaction_read_only !== 'on')
      throw new Error('The database session is not read-only; stopping');

    const client = options.dryRun
      ? undefined
      : new Client({
          node: process.env.OPENSEARCH_URL || 'http://opensearch:9200',
        });

    const stats = await runStorefrontRebuild(
      {
        db: prisma as any,
        client: client as any,
        log: (line) => console.log(`[storefront-rebuild] ${line}`),
      },
      options,
    );

    console.log('\n=== storefront index rebuild ===');
    for (const line of describeRebuild(stats)) console.log(line);
    for (const sample of stats.samples)
      console.log(`\nsample: ${JSON.stringify(sample)}`);

    // More than 1% refused is a failed run, so the container exits non-zero.
    process.exitCode = stats.failed > stats.candidates * 0.01 ? 1 : 0;
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error('[storefront-rebuild] fatal', error);
    process.exit(1);
  });
}
