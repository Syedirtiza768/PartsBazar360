import {
  offersToDeactivateFromExport,
  offersToDeactivateFromScan,
} from './reconcile-selection.util';

const pushed = {
  id: 'pushed',
  externalOfferId: 'push:store-1:rt-1',
  canonicalPart: { ebayItemId: 'E1' },
};
const raw = {
  id: 'raw',
  externalOfferId: 'rt-2',
  canonicalPart: { ebayItemId: 'E2' },
};
const noItemId = {
  id: 'no-item',
  externalOfferId: 'rt-3',
  canonicalPart: { ebayItemId: null },
};
const manual = { id: 'manual', externalOfferId: null, canonicalPart: null };

describe('offersToDeactivateFromExport', () => {
  const exportWithoutOurItems = new Set(['E9']);

  it('selects an active raw offer whose eBay item is missing from the export', () => {
    expect(offersToDeactivateFromExport([raw], exportWithoutOurItems)).toEqual([
      raw,
    ]);
  });

  it('keeps an offer whose eBay item is in the export', () => {
    expect(offersToDeactivateFromExport([raw], new Set(['E2']))).toEqual([]);
  });

  it('never selects a pushed offer, even when its eBay item is missing from the export', () => {
    expect(
      offersToDeactivateFromExport([pushed], exportWithoutOurItems),
    ).toEqual([]);
  });

  it('ignores an offer with no eBay item id', () => {
    expect(
      offersToDeactivateFromExport([noItemId], exportWithoutOurItems),
    ).toEqual([]);
  });
});

describe('offersToDeactivateFromScan', () => {
  const never = () => false;

  it('never selects a pushed offer, even when the scan does not list it', () => {
    expect(offersToDeactivateFromScan([pushed], () => false, never)).toEqual(
      [],
    );
  });

  it('keeps a raw offer the scan matched', () => {
    expect(
      offersToDeactivateFromScan(
        [raw],
        () => false,
        () => true,
      ),
    ).toEqual([]);
  });

  it('selects a raw offer the scan did not match', () => {
    expect(offersToDeactivateFromScan([raw], () => false, never)).toEqual([
      raw,
    ]);
  });

  it('keeps a manual offer without an external id when its SKU is in the report', () => {
    expect(offersToDeactivateFromScan([manual], () => true, never)).toEqual([]);
  });

  it('selects a manual offer without an external id when its SKU is not in the report', () => {
    expect(offersToDeactivateFromScan([manual], () => false, never)).toEqual([
      manual,
    ]);
  });
});
