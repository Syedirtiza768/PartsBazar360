import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyPlacements, planCsv, planPlacements, summarise } from './place-uncategorised.lib.mjs';

const PARTS = [
  { id: 'a', title: '2017-2019 Audi Q7 Kick Panel Trim 4M1867271A', category: 'Body', categoryGroup: null },
  { id: 'b', title: 'NAPA Brake Pads AD-7318B New Replacement', category: 'Brakes', categoryGroup: 'General' },
  { id: 'c', title: 'Bentley Support Bracket 4W0821230', category: 'General', categoryGroup: null },
  { id: 'd', title: '2016 Cadillac CT6 Rear Pillar Trim A075144', category: 'Wheels', categoryGroup: null, feedLockedFields: ['category'] },
  { id: 'e', title: 'BOSCH Brake Pad Set 0986424699', category: 'Brake Pads', categoryGroup: 'Brakes' },
];

test('a part is placed by the part its title names', () => {
  const { changes } = planPlacements(PARTS);
  const byId = Object.fromEntries(changes.map((c) => [c.id, c]));
  assert.equal(byId.a.categoryGroup, 'Interior');
  assert.equal(byId.b.category, 'Brake Pads');
  assert.equal(byId.b.categoryGroup, 'Brakes');
  // "Trim" contains "rim": the import filed this pillar trim under Wheels.
  assert.equal(byId.d.categoryGroup, 'Interior');
  assert.equal(byId.d.locked, true);
});

test('a title that names no part is left alone, and so is a part already placed', () => {
  const { changes, left } = planPlacements(PARTS);
  assert.deepEqual(left.map((p) => p.id), ['c']);
  assert.equal(changes.some((c) => c.id === 'e'), false);
});

test('the plan keeps the old values, so it can be undone', () => {
  const { changes } = planPlacements(PARTS);
  const csv = planCsv(changes);
  assert.match(csv, /^id,old_category,old_category_group,category,category_group,matched,locked,title\n/);
  assert.match(csv, /\nd,Wheels,,Interior,Interior,/);
  assert.deepEqual(summarise(changes)[0], ['Interior', 2]);
});

test('applying writes only parts that are still unplaced and queues each for re-indexing', async () => {
  const writes = [];
  const queued = [];
  const client = {
    canonicalPart: {
      updateMany: async ({ where, data }) => {
        writes.push({ where, data });
        return { count: where.id.in.length };
      },
    },
    searchOutbox: {
      createMany: async ({ data }) => {
        queued.push(...data);
        return { count: data.length };
      },
    },
  };
  const { changes } = planPlacements(PARTS);
  const updated = await applyPlacements(client, changes);
  assert.equal(updated, 3);
  for (const write of writes) {
    assert.ok(write.where.OR, 'the update repeats the unplaced condition');
    assert.deepEqual(Object.keys(write.data).sort(), ['category', 'categoryGroup']);
  }
  assert.deepEqual(queued.map((row) => row.entityId).sort(), ['a', 'b', 'd']);
  assert.equal(queued.every((row) => row.operation === 'UPSERT' && row.status === 'PENDING'), true);
});
