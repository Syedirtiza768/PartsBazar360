import { listingProvenance, statedCondition } from './listing-condition.util';

const used = {
  partType: 'SALVAGE_OEM',
  partSource: 'OEM',
  qualityTier: 'USED',
};
const fresh = {
  partType: 'AFTERMARKET',
  partSource: 'AFTERMARKET',
  qualityTier: 'NEW',
};

describe('statedCondition', () => {
  it.each([
    ['New', 'NEW'],
    ['Brand New', 'NEW'],
    ['Nuovo', 'NEW'],
    ['Neuf', 'NEW'],
    ['USED', 'USED'],
    ['Used Excellent', 'USED'],
    ['Pre-owned - Good', 'USED'],
    ['Occasion', 'USED'],
    ["D'occasion", 'USED'],
    ['Gebraucht', 'USED'],
    ['Remanufactured', 'REMANUFACTURED'],
    ['For parts or not working', 'FOR_PARTS'],
    ['Newish', null],
    ['', null],
    [undefined, null],
  ])('reads %p as %p', (condition, expected) => {
    expect(statedCondition({ condition })).toBe(expected);
  });
});

describe('listingProvenance', () => {
  it('stores a new part of a parts brand as new aftermarket', () => {
    expect(listingProvenance({ condition: 'New' }, 'STELLOX', used)).toEqual(
      fresh,
    );
  });
  it('does not call a new part genuine because it names a car maker', () => {
    expect(listingProvenance({ condition: 'New' }, 'BMW', null)).toEqual({
      partType: 'UNCLASSIFIED',
      partSource: 'OEM',
      qualityTier: 'NEW',
    });
  });
  it('keeps the stored condition when the listing states none', () => {
    expect(listingProvenance({}, 'STELLOX', fresh)).toEqual(fresh);
  });
  it('takes a first listing that states nothing as a dismantled part', () => {
    expect(listingProvenance({}, 'Bentley', null)).toEqual(used);
  });
  it('lets a push hint win over the listing', () => {
    expect(
      listingProvenance({ condition: 'Used' }, 'Febi', used, {
        qualityTier: 'NEW',
        partSource: 'AFTERMARKET',
      }),
    ).toEqual(fresh);
  });
  it('keeps the stored origin while the condition is unchanged', () => {
    const kept = { ...fresh, partType: 'GENUINE_OEM', partSource: 'OEM' };
    expect(listingProvenance({ condition: 'New' }, 'BMW', kept)).toEqual(kept);
  });
});
