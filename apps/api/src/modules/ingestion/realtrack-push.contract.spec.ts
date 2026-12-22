import {
  isPushOwnedOffer,
  PUSH_ID_PREFIX,
  pushListingId,
} from './realtrack-push.contract';

describe('isPushOwnedOffer', () => {
  it('recognises an id that a push created', () => {
    expect(isPushOwnedOffer(pushListingId('store-1', 'rt-1'))).toBe(true);
  });

  it('does not recognise a raw RealTrack or eBay id', () => {
    expect(isPushOwnedOffer('123456789012')).toBe(false);
    expect(isPushOwnedOffer('ebay-1')).toBe(false);
  });

  it('treats a missing id as not pushed', () => {
    expect(isPushOwnedOffer(null)).toBe(false);
    expect(isPushOwnedOffer(undefined)).toBe(false);
    expect(isPushOwnedOffer('')).toBe(false);
  });

  it('needs the prefix at the start of the id', () => {
    expect(isPushOwnedOffer('ebay-push:store-1:rt-1')).toBe(false);
    expect(isPushOwnedOffer('pushstore-1:rt-1')).toBe(false);
  });

  it('pins the prefix that offers already in the database carry', () => {
    expect(PUSH_ID_PREFIX).toBe('push:');
  });
});
