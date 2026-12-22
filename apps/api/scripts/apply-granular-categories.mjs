#!/usr/bin/env node
/**
 * Apply the granular-category classification export back onto the DB.
 *
 * The CSV (active_listings_export_granular_categories.csv) is the FINAL
 * keep-list of SellerOffers that should remain ACTIVE, each carrying the
 * resolved category/category_group for its CanonicalPart. Every other offer
 * that is currently ACTIVE fell out somewhere upstream (non-English title,
 * SAL/BLK dedup, etc.) and is set to INACTIVE. Nothing is deleted: a deleted
 * offer and its inventory cannot be restored from the database, while a wrong
 * keep-list is corrected by setting the status back (PB-W-28).
 *
 * For every offer that IS in the keep-list, category/categoryGroup from the
 * CSV is written onto its CanonicalPart (grouped by canonicalPartId; if
 * sibling offers for the same part disagree in the CSV, first-wins and the
 * conflict is logged for review).
 *
 * Usage (inside API container / standalone container on the app network):
 *   node scripts/apply-granular-categories.mjs /path/to/categories.csv
 *   CONFIRM=1 node scripts/apply-granular-categories.mjs /path/to/categories.csv
 */
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import {
  deactivateOffers,
  planOffList,
  scopeActiveOffers,
  SUPERIOR_SELLER_ID,
  SUPERIOR_SELLER_NAME,
} from './apply-granular-categories.lib.mjs';

const CONFIRM = process.env.CONFIRM === '1';
const CSV_PATH = process.argv[2];
const BATCH = 500;

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQuotes) {
      if (c === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; }
        else inQuotes = false;
      } else cur += c;
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      out.push(cur);
      cur = '';
    } else {
      cur += c;
    }
  }
  out.push(cur);
  return out;
}

async function readCsv(path) {
  const rl = createInterface({ input: createReadStream(path), crlfDelay: Infinity });
  let header = null;
  const rows = [];
  for await (const line of rl) {
    if (!line) continue;
    const fields = parseCsvLine(line);
    if (!header) {
      header = fields;
      continue;
    }
    const row = {};
    header.forEach((h, i) => { row[h] = fields[i]; });
    rows.push(row);
  }
  return rows;
}

async function main() {
  if (!CSV_PATH) throw new Error('Usage: node apply-granular-categories.mjs <csv-path>');
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');

  console.log(`Reading ${CSV_PATH} ...`);
  const rows = await readCsv(CSV_PATH);
  console.log(`Parsed ${rows.length} CSV rows`);

  const keepMap = new Map(); // listing_id -> { category, categoryGroup }
  for (const r of rows) {
    if (!r.listing_id) continue;
    keepMap.set(r.listing_id, {
      category: r.category || null,
      categoryGroup: r.category_group || null,
    });
  }
  console.log(`Keep-list size: ${keepMap.size}`);

  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
  const prisma = new PrismaClient({ adapter });

  try {
    // Superior is spreadsheet-only and is left alone, as the wipe leaves it alone (PB-W-28).
    const superiorIds = (await prisma.seller.findMany({
      where: { OR: [{ id: SUPERIOR_SELLER_ID }, { name: SUPERIOR_SELLER_NAME }] },
      select: { id: true },
    })).map((s) => s.id);
    const allActive = await prisma.sellerOffer.findMany({
      where: { status: 'ACTIVE' },
      select: { id: true, sellerId: true, canonicalPartId: true },
    });
    const activeOffers = scopeActiveOffers(allActive, superiorIds);
    console.log(`Active offers in DB: ${allActive.length}`);
    console.log(`Superior offers left alone: ${allActive.length - activeOffers.length}`);
    console.log(`Active offers in scope: ${activeOffers.length}`);

    const offList = planOffList(activeOffers, keepMap);
    console.log(`Off-list (ACTIVE, not in CSV, to deactivate): ${offList.length}`);

    const keptOffers = activeOffers.filter((o) => keepMap.has(o.id));
    const partUpdates = new Map(); // canonicalPartId -> { category, categoryGroup, conflict }
    for (const o of keptOffers) {
      const csvRow = keepMap.get(o.id);
      const existing = partUpdates.get(o.canonicalPartId);
      if (!existing) {
        partUpdates.set(o.canonicalPartId, { ...csvRow, conflict: false });
      } else if (existing.category !== csvRow.category || existing.categoryGroup !== csvRow.categoryGroup) {
        existing.conflict = true;
      }
    }
    const conflicts = [...partUpdates.entries()].filter(([, v]) => v.conflict);
    console.log(`Parts to update: ${partUpdates.size} (conflicting sibling rows: ${conflicts.length})`);
    if (conflicts.length) {
      console.log('Sample conflicting canonicalPartIds (first-wins used):', conflicts.slice(0, 10).map(([id]) => id));
    }

    if (!CONFIRM) {
      console.log('\nDRY RUN — set CONFIRM=1 to apply. Nothing was changed.');
      return;
    }

    const deactivated = await deactivateOffers(prisma, offList, {
      batch: BATCH,
      log: console.log,
    });

    let categoryUpdated = 0;
    const partIds = [...partUpdates.keys()];
    for (let i = 0; i < partIds.length; i += BATCH) {
      const slice = partIds.slice(i, i + BATCH);
      await Promise.all(slice.map((id) => {
        const v = partUpdates.get(id);
        return prisma.canonicalPart.update({
          where: { id },
          data: { category: v.category, categoryGroup: v.categoryGroup },
        });
      }));
      categoryUpdated += slice.length;
      console.log(`  category-updated ${Math.min(i + BATCH, partIds.length)}/${partIds.length}`);
    }

    console.log('\n=== SUMMARY ===');
    console.log(JSON.stringify({
      keepListSize: keepMap.size,
      activeOffersScanned: activeOffers.length,
      superiorOffersLeftAlone: allActive.length - activeOffers.length,
      deactivated,
      categoryUpdated,
      conflicts: conflicts.length,
    }, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
