/**
 * Applies a file of reviewed catalogue corrections (modules/catalogue-fixes):
 * a wrong condition, a description that contradicts it, or a photo of another
 * part. Without --apply it only counts what it would change.
 *
 *   node dist/src/apply-catalogue-fixes.cli.js --file fixes.jsonl --run condition-20261229
 *   node dist/src/apply-catalogue-fixes.cli.js --file fixes.jsonl --run condition-20261229 --apply
 *   node dist/src/apply-catalogue-fixes.cli.js --undo condition-20261229 --apply
 *
 * --limit N applies only the first N lines, for a small first batch; running
 * the whole file afterwards skips those. Then refresh buyer search:
 *   REASON=condition-20261229 node dist/src/reindex-legacy.cli.js
 */
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { PrismaService } from './prisma.service';
import {
  applyFixes,
  undoRun,
} from './modules/catalogue-fixes/catalogue-fix.runner';
import { parseFixes } from './modules/catalogue-fixes/catalogue-fix.util';

function option(name: string): string | undefined {
  const at = process.argv.indexOf(`--${name}`);
  const value = at < 0 ? undefined : process.argv[at + 1];
  return value?.startsWith('--') ? undefined : value;
}

async function main(): Promise<void> {
  const apply = process.argv.includes('--apply');
  const undo = option('undo');
  const file = option('file');
  const run = option('run');
  if (!undo && !(file && run)) {
    throw new Error('Give --file <path> --run <name>, or --undo <name>');
  }
  const limit = Number(option('limit') ?? Infinity);
  if (!(limit > 0)) throw new Error('--limit must be a number above 0');

  const prisma = new PrismaService();
  await prisma.onModuleInit();
  try {
    const result = undo
      ? await undoRun(prisma, undo, apply)
      : await applyFixes(
          prisma,
          parseFixes(readFileSync(file!, 'utf8')).slice(0, limit),
          { id: run!, apply },
        );
    console.log(
      `${apply ? 'Changed' : 'Would change'} ${result.changed} (${result.partIds.length} parts)`,
    );
    for (const [reason, count] of Object.entries(result.skipped)) {
      console.log(`Left out ${count}: ${reason}`);
    }
  } finally {
    await prisma.onModuleDestroy();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
