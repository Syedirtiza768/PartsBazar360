import { vendorSellingPrice } from './vendor-price.util';

// 1.5 is a test value, not the real multiplier.
describe('vendorSellingPrice', () => {
  const saved = process.env.VENDOR_PRICE_MULTIPLIER;
  beforeEach(() => {
    process.env.VENDOR_PRICE_MULTIPLIER = '1.5';
  });
  afterAll(() => {
    if (saved === undefined) delete process.env.VENDOR_PRICE_MULTIPLIER;
    else process.env.VENDOR_PRICE_MULTIPLIER = saved;
  });

  it.each([
    ['100', undefined, '150.00'],
    ['0.01', undefined, '0.02'], // 0.015 rounds half-up
    ['1.01', undefined, '1.52'],
    ['100', '3.6725', '550.88'], // 550.875: one conversion, one rounding
    [12.49, undefined, '18.74'],
  ])('prices %s at rate %s as %s', (base, fx, expected) => {
    expect(vendorSellingPrice(base, fx)).toBe(expected);
  });

  it.each([null, undefined, '', '0', '-5', 'free', 'NaN'])(
    'returns null for %p instead of inventing a price',
    (base) => expect(vendorSellingPrice(base)).toBeNull(),
  );

  it.each([undefined, '', '0.7', '0', 'abc'])(
    'stops pricing when the multiplier is %p',
    (value) => {
      if (value === undefined) delete process.env.VENDOR_PRICE_MULTIPLIER;
      else process.env.VENDOR_PRICE_MULTIPLIER = value;
      expect(() => vendorSellingPrice('100')).toThrow(
        /VENDOR_PRICE_MULTIPLIER/,
      );
    },
  );
});
