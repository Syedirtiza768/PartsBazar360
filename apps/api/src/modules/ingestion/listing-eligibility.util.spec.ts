import {
  BUYER_MARKETPLACE_ID,
  hasUnsupportedListingCurrency,
  isActiveListingStatus,
  isImportableListing,
  isUsMotorsMarketplace,
  listingPriceUsd,
  listingQuantity,
  MARKETPLACE_CURRENCY,
} from './listing-eligibility.util';

describe('listing eligibility', () => {
  it('rejects zero stock and inactive statuses', () => {
    expect(
      isImportableListing({ listingStatus: 'ACTIVE', quantityAvailable: 0 }),
    ).toBe(false);
    expect(
      isImportableListing({ listingStatus: 'ENDED', quantityAvailable: 5 }),
    ).toBe(false);
    expect(
      isImportableListing({ listingStatus: 'ACTIVE', quantityAvailable: 2 }),
    ).toBe(true);
    expect(listingQuantity({ quantityAvailable: 0 })).toBe(0);
  });

  it('treats a delisted listing as inactive, even with stock', () => {
    expect(isActiveListingStatus({ listingStatus: 'DELISTED' })).toBe(false);
    expect(
      isImportableListing({ listingStatus: 'DELISTED', quantityAvailable: 5 }),
    ).toBe(false);
  });

  it('allows published listings with unknown quantity', () => {
    expect(isImportableListing({ listingStatus: 'PUBLISHED' })).toBe(true);
    expect(MARKETPLACE_CURRENCY).toBe('USD');
  });

  it('accepts only EBAY_MOTORS_US marketplace', () => {
    expect(BUYER_MARKETPLACE_ID).toBe('EBAY_MOTORS_US');
    expect(
      isUsMotorsMarketplace({ marketplaceId: 'EBAY_MOTORS_US' }),
    ).toBe(true);
    expect(isUsMotorsMarketplace({ marketplaceId: 'EBAY_GB' })).toBe(false);
    expect(isUsMotorsMarketplace({ marketplaceId: 'EBAY_MOTORS' })).toBe(
      false,
    );
    expect(isUsMotorsMarketplace({})).toBe(false);
  });
});

describe('listingPriceUsd', () => {
  it('keeps USD prices and treats a missing currency as USD', () => {
    expect(listingPriceUsd({ price: '93.99', currency: 'USD' })).toBe(93.99);
    expect(listingPriceUsd({ price: 93.99 })).toBe(93.99);
    expect(listingPriceUsd({ price: '1,250.00', currency: 'usd' })).toBe(1250);
  });

  it('converts GBP, EUR, AUD and CAD listings to USD', () => {
    // £320.89 on eBay Motors US was stored as $320.89 before this fix.
    expect(listingPriceUsd({ price: '320.89', currency: 'GBP' })).toBe(406.3);
    expect(listingPriceUsd({ price: '100', currency: 'EUR' })).toBe(108.37);
    expect(listingPriceUsd({ price: '100', currency: 'AUD' })).toBe(65.35);
    expect(listingPriceUsd({ price: '100', currency: 'CAD' })).toBe(72.16);
  });

  it('returns null rather than guessing', () => {
    expect(listingPriceUsd({ price: '50', currency: 'JPY' })).toBeNull();
    expect(listingPriceUsd({ price: '' })).toBeNull();
    expect(listingPriceUsd({ price: '0' })).toBeNull();
    expect(listingPriceUsd({})).toBeNull();
  });

  it('flags only priced listings in a currency without a rate', () => {
    expect(hasUnsupportedListingCurrency({ price: '50', currency: 'JPY' })).toBe(
      true,
    );
    expect(hasUnsupportedListingCurrency({ price: '50', currency: 'GBP' })).toBe(
      false,
    );
    expect(hasUnsupportedListingCurrency({ price: '50' })).toBe(false);
    expect(hasUnsupportedListingCurrency({ currency: 'JPY' })).toBe(false);
  });
});
