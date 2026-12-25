/**
 * Planning for place-uncategorised.mjs, kept apart from the database so it
 * can be tested with plain objects.
 */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { isUnplacedCategory, placeCategory } = require('@repo/catalog-contracts');

/**
 * One row per part the run would change. A part that already has a real
 * group, or whose title names no part, is left out: the run fills gaps and
 * never overrules a stored category.
 */
export function planPlacements(parts) {
  const changes = [];
  const left = [];
  for (const part of parts) {
    if (!isUnplacedCategory(part.categoryGroup)) continue;
    const placed = placeCategory(part);
    if (placed.source !== 'title') {
      left.push(part);
      continue;
    }
    changes.push({
      id: part.id,
      title: part.title,
      oldCategory: part.category ?? null,
      oldCategoryGroup: part.categoryGroup ?? null,
      category: placed.category,
      categoryGroup: placed.categoryGroup,
      matched: placed.matched,
      locked: Array.isArray(part.feedLockedFields) && part.feedLockedFields.includes('category'),
    });
  }
  return { changes, left };
}

/** Counts per group, largest first, for the run's summary. */
export function summarise(changes) {
  const byGroup = new Map();
  for (const change of changes) {
    byGroup.set(change.categoryGroup, (byGroup.get(change.categoryGroup) ?? 0) + 1);
  }
  return [...byGroup.entries()].sort((a, b) => b[1] - a[1]);
}

function csvCell(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * The plan as CSV. It is also the undo record: the old category and group of
 * every part the run touches.
 */
export function planCsv(changes) {
  const header = ['id', 'old_category', 'old_category_group', 'category', 'category_group', 'matched', 'locked', 'title'];
  const lines = changes.map((c) =>
    [c.id, c.oldCategory, c.oldCategoryGroup, c.category, c.categoryGroup, c.matched, c.locked ? 'yes' : '', c.title]
      .map(csvCell)
      .join(','),
  );
  return [header.join(','), ...lines].join('\n') + '\n';
}

/**
 * Apply a plan through a database client. Each update repeats the "still
 * unplaced" condition, so a part someone categorised after the plan was read
 * is not overwritten. Every changed part is queued for re-indexing.
 */
export async function applyPlacements(client, changes, { batch = 500, log = () => {} } = {}) {
  let updated = 0;
  for (let i = 0; i < changes.length; i += batch) {
    const slice = changes.slice(i, i + batch);
    const byTarget = new Map();
    for (const change of slice) {
      const key = `${change.categoryGroup}\u0000${change.category}`;
      if (!byTarget.has(key)) byTarget.set(key, { ...change, ids: [] });
      byTarget.get(key).ids.push(change.id);
    }
    const touched = [];
    for (const target of byTarget.values()) {
      const result = await client.canonicalPart.updateMany({
        where: {
          id: { in: target.ids },
          OR: [
            { categoryGroup: null },
            { categoryGroup: { in: ['', 'General', 'Other', 'Universal'] } },
          ],
        },
        data: { category: target.category, categoryGroup: target.categoryGroup },
      });
      updated += result.count;
      touched.push(...target.ids);
    }
    await client.searchOutbox.createMany({
      data: touched.map((entityId) => ({
        entityType: 'CanonicalPart',
        entityId,
        operation: 'UPSERT',
        payload: { reason: 'place-uncategorised' },
        status: 'PENDING',
      })),
    });
    log(`  updated ${Math.min(i + batch, changes.length)}/${changes.length}`);
  }
  return updated;
}
