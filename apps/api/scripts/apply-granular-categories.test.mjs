import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  deactivateOffers,
  planOffList,
  scopeActiveOffers,
  SUPERIOR_SELLER_ID,
} from './apply-granular-categories.lib.mjs';

/**
 * A stand-in client with only the offer write this script may make. A call to
 * any delete is a TypeError, so a deletion fails the test.
 */
function fakeClient() {
  const updates = [];
  return {
    updates,
    sellerOffer: {
      updateMany: async ({ where, data }) => {
        updates.push({ where, data });
        return { count: where.id.in.length };
      },
    },
  };
}

test('planOffList returns the ACTIVE offers that are not in the keep-list', () => {
  const active = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
  const keep = new Map([
    ['a', {}],
    ['c', {}],
  ]);

  assert.deepEqual(planOffList(active, keep), ['b', 'd']);
});

test('planOffList never returns a kept offer', () => {
  const active = [{ id: 'a' }, { id: 'b' }];

  assert.deepEqual(planOffList(active, new Set(['a', 'b'])), []);
});

test('deactivateOffers sets the listed offers to INACTIVE in batches, only where still ACTIVE', async () => {
  const client = fakeClient();
  const ids = Array.from({ length: 1200 }, (_, i) => `offer-${i}`);

  const deactivated = await deactivateOffers(client, ids, { batch: 500 });

  assert.equal(client.updates.length, 3);
  for (const update of client.updates) {
    assert.deepEqual(update.data, { status: 'INACTIVE' });
    assert.equal(update.where.status, 'ACTIVE');
  }
  assert.equal(deactivated, 1200);
});

test('deactivateOffers with nothing to deactivate writes nothing', async () => {
  const client = fakeClient();

  assert.equal(await deactivateOffers(client, []), 0);
  assert.equal(client.updates.length, 0);
});

test('scopeActiveOffers drops the offers of the excluded sellers and keeps the rest', () => {
  const offers = [
    { id: 'a', sellerId: 'seller-salvage' },
    { id: 'b', sellerId: SUPERIOR_SELLER_ID },
    { id: 'c', sellerId: 'seller-blackline' },
  ];

  assert.deepEqual(
    scopeActiveOffers(offers, [SUPERIOR_SELLER_ID]).map((o) => o.id),
    ['a', 'c'],
  );
});

test('a pass over the scoped offers never deactivates a Superior offer, even with an empty keep-list', () => {
  const offers = [
    { id: 'a', sellerId: 'seller-salvage' },
    { id: 'b', sellerId: SUPERIOR_SELLER_ID },
  ];
  const inScope = scopeActiveOffers(offers, [SUPERIOR_SELLER_ID]);

  assert.deepEqual(planOffList(inScope, new Map()), ['a']);
});
