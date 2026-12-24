import { validatePushedListing } from './realtrack-publish.validation';

const valid = () => ({
  title: 'Genuine BMW Headlight',
  price: '120.50',
  currency: 'USD',
  quantityAvailable: 2,
  condition: 'Used',
  listingStatus: 'active',
  imageUrls: ['https://example.com/a.jpg'],
});

describe('validatePushedListing', () => {
  it('accepts a complete listing', () => {
    expect(validatePushedListing(valid())).toBeNull();
  });

  it('rejects a listing with no quantity: the receiver never guesses stock', () => {
    const { title, price, currency } = valid();
    expect(validatePushedListing({ title, price, currency })).toMatch(
      /quantityAvailable is required/,
    );
  });

  it('rejects a listing with no currency: prices are USD only', () => {
    const { title, price, quantityAvailable } = valid();
    expect(validatePushedListing({ title, price, quantityAvailable })).toMatch(
      /currency must be USD/,
    );
  });

  it.each([
    ['missing title', { ...valid(), title: '  ' }, /title is required/],
    ['non-numeric price', { ...valid(), price: 'free' }, /price/],
    ['negative price', { ...valid(), price: -1 }, /price/],
    [
      'non-USD currency',
      { ...valid(), currency: 'AED' },
      /currency must be USD/,
    ],
    ['fractional quantity', { ...valid(), quantityAvailable: 1.5 }, /quantity/],
    ['missing condition', { ...valid(), condition: ' ' }, /condition/],
    ['missing status', { ...valid(), listingStatus: null }, /listingStatus/],
    ['unknown status', { ...valid(), listingStatus: 'paused' }, /listingStatus/],
    ['non-array images', { ...valid(), imageUrls: 'x' }, /imageUrls/],
  ])('rejects %s', (_label, listing, message) => {
    expect(validatePushedListing(listing as Record<string, unknown>)).toMatch(
      message,
    );
  });

  it('still accepts an ended listing with no condition, so it comes off sale', () => {
    expect(
      validatePushedListing({
        ...valid(),
        listingStatus: 'ended',
        condition: null,
      }),
    ).toBeNull();
  });

  it('treats an explicit zero quantity as valid (it means "ended")', () => {
    expect(
      validatePushedListing({ ...valid(), quantityAvailable: 0 }),
    ).toBeNull();
  });
});
