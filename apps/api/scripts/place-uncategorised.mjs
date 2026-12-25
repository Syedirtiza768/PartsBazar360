#!/usr/bin/env node
/**
 * Place live parts that sit outside the category pages.
 *
 * A part is "unplaced" when its categoryGroup is empty, "General" or "Other".
 * For each such part with an ACTIVE offer, the part named in the title is
 * read with the storefront's placement rules (@repo/catalog-contracts,
 * category-rules.ts) and written to category and categoryGroup. A part whose
 * title names nothing is left as it is. A part that already has a real group
 * is never touched. Each changed part is queued for re-indexing.
 *
 * The run always writes its plan as CSV first: id, old values, new values,
 * the words that decided it. That file is the undo record.
 *
 * Usage (inside the API container, or a standalone container on the app
 * network for a long run):
 *   node scripts/place-uncategorised.mjs [plan.csv]            # dry run
 *   CONFIRM=1 node scripts/place-uncategorised.mjs [plan.csv]  # apply
 *   SKIP_LOCKED=1 ...   leave parts whose category staff locked
 */
import { writeFileSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { applyPlacements, planCsv, planPlacements, summarise } from './place-uncategorised.lib.mjs';

const CONFIRM = process.env.CONFIRM === '1';
const SKIP_LOCKED = process.env.SKIP_LOCKED === '1';
const OUT = process.argv[2] || `place-uncategorised-plan-${new Date().toISOString().slice(0, 10)}.csv`;

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  try {
    const parts = await prisma.canonicalPart.findMany({
      where: {
        offers: { some: { status: 'ACTIVE' } },
        OR: [{ categoryGroup: null }, { categoryGroup: { in: ['', 'General', 'Other', 'Universal'] } }],
      },
      select: { id: true, title: true, category: true, categoryGroup: true, feedLockedFields: true },
    });
    console.log(`Live parts outside the category pages: ${parts.length}`);

    const plan = planPlacements(parts);
    const changes = SKIP_LOCKED ? plan.changes.filter((c) => !c.locked) : plan.changes;
    console.log(`Placed by title: ${plan.changes.length} (${((100 * plan.changes.length) / Math.max(1, parts.length)).toFixed(1)}%)`);
    console.log(`  of which category-locked by staff: ${plan.changes.filter((c) => c.locked).length}${SKIP_LOCKED ? ' (skipped)' : ''}`);
    console.log(`Left as they are (title names no part): ${plan.left.length}`);
    for (const [group, count] of summarise(changes)) console.log(`  ${group}: ${count}`);

    writeFileSync(OUT, planCsv(changes));
    console.log(`Plan written to ${OUT} (${changes.length} rows). Keep it: it holds the old values.`);

    if (!CONFIRM) {
      console.log('\nDRY RUN. Set CONFIRM=1 to apply. Nothing was changed.');
      return;
    }
    const updated = await applyPlacements(prisma, changes, { log: console.log });
    console.log(`\nDone. Updated ${updated} parts and queued them for re-indexing.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
