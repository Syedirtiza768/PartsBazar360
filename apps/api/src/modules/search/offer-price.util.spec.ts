import {
  offerPriceIn,
  offerPriceRangeQuery,
  resolvePriceCurrency,
} from './offer-price.util';
import { sanitizeSearchItem } from './buyer-visible-offers.util';

describe('resolvePriceCurrency', () => {
  it('accepts a currency the rate table knows, in any case', () => {
    expect(resolvePriceCurrency('usd')).toBe('USD');
    expect(resolvePriceCurrency(' SAR ')).toBe('SAR');
    expect(resolvePriceCurrency('AED')).toBe('AED');
  });

  it('falls back to AED otherwise', () => {
    for (const value of [undefined, null, '', 'XYZ', 'dollars', 42])
      expect(resolvePriceCurrency(value)).toBe('AED');
  });
});

describe('offerPriceIn', () => {
  it('converts between currencies with the checkout rate table', () => {
    expect(offerPriceIn(100, 'USD', 'AED')).toBeCloseTo(367.25, 2);
    expect(offerPriceIn(367.25, 'AED', 'USD')).toBeCloseTo(100, 2);
    expect(offerPriceIn(100, 'usd', 'aed')).toBeCloseTo(367.25, 2);
    expect(offerPriceIn(250, 'AED', 'AED')).toBe(250);
  });

  it('reads an offer with no currency as AED and leaves an unknown one unconverted', () => {
    expect(offerPriceIn(250, null, 'AED')).toBe(250);
    expect(offerPriceIn(250, undefined, 'USD')).toBeCloseTo(68.07, 2);
    expect(offerPriceIn(250, 'XYZ', 'AED')).toBe(250);
  });
});

describe('offerPriceRangeQuery', () => {
  const clauseFor = (query: any, code: string) =>
    query.bool.should.find((c: any) =>
      c.bool.filter?.[0]?.terms?.['offers.currency']?.includes(code),
    );

  it('gives each offer currency its own converted range', () => {
    const query: any = offerPriceRangeQuery(100, 500, 'AED');
    expect(query.bool.minimum_should_match).toBe(1);
    expect(clauseFor(query, 'AED').bool.filter[1]).toEqual({
      range: { 'offers.price': { gte: 100, lte: 500 } },
    });
    expect(clauseFor(query, 'USD').bool.filter[1]).toEqual({
      range: { 'offers.price': { gte: 27.2294, lte: 136.147 } },
    });
    // Stored codes are matched in either case.
    expect(clauseFor(query, 'USD').bool.filter[0]).toEqual({
      terms: { 'offers.currency': ['USD', 'usd'] },
    });
  });

  it('keeps an open-ended range open', () => {
    const from: any = offerPriceRangeQuery(50, undefined, 'AED');
    expect(clauseFor(from, 'AED').bool.filter[1]).toEqual({
      range: { 'offers.price': { gte: 50 } },
    });
    const upTo: any = offerPriceRangeQuery(undefined, 50, 'AED');
    expect(clauseFor(upTo, 'AED').bool.filter[1]).toEqual({
      range: { 'offers.price': { lte: 50 } },
    });
  });

  it('compares offers with no currency, or an unknown one, as AED', () => {
    const query: any = offerPriceRangeQuery(100, 500, 'USD');
    const rest = query.bool.should.find((c: any) => c.bool.must_not);
    expect(rest.bool.must_not[0].terms['offers.currency']).toEqual(
      expect.arrayContaining(['AED', 'aed', 'USD', 'usd', 'EUR', 'SAR']),
    );
    expect(rest.bool.filter[0]).toEqual({
      range: { 'offers.price': { gte: 367.25, lte: 1836.25 } },
    });
  });
});

describe('sanitizeSearchItem price range across currencies', () => {
  const item = (offers: Array<{ price: number; currency?: string | null }>) => ({
    id: 'part-1',
    title: 'Alternator',
    offers: offers.map((offer, index) => ({
      id: `offer-${index}`,
      sellerId: 'seller-1',
      sellerName: 'Seller',
      condition: 'USED',
      ...offer,
    })),
  });
  const pricesOf = (result: any) =>
    (result?.offers ?? []).map((o: any) => `${o.currency ?? 'none'} ${o.price}`);

  it('drops a USD offer whose converted price is outside an AED range', () => {
    // USD 460 is AED 1,689: the card must not show it for "100 to 500".
    const result = sanitizeSearchItem(item([{ price: 460, currency: 'USD' }]), {
      minPrice: 100,
      maxPrice: 500,
    });
    expect(result).toBeNull();
  });

  it('keeps a USD offer whose converted price is inside an AED range', () => {
    // USD 100 is AED 367.25.
    const result = sanitizeSearchItem(item([{ price: 100, currency: 'USD' }]), {
      minPrice: 100,
      maxPrice: 500,
    });
    expect(pricesOf(result)).toEqual(['USD 100']);
  });

  it('prices the card from the offers that are inside the range only', () => {
    const result = sanitizeSearchItem(
      item([
        { price: 460, currency: 'USD' }, // AED 1,689
        { price: 300, currency: 'AED' },
        { price: 20, currency: 'USD' }, // AED 73
      ]),
      { minPrice: 100, maxPrice: 500 },
    );
    expect(pricesOf(result)).toEqual(['AED 300']);
  });

  it('reads the range in the buyer currency when one is given', () => {
    const offers = [
      { price: 460, currency: 'USD' },
      { price: 300, currency: 'AED' }, // USD 81.69
    ];
    const result = sanitizeSearchItem(item(offers), {
      minPrice: 100,
      maxPrice: 500,
      priceCurrency: 'USD',
    });
    expect(pricesOf(result)).toEqual(['USD 460']);
  });

  it('keeps an offer exactly on the boundary after conversion', () => {
    // USD 136.147 x 3.6725 is AED 500.0 within rounding.
    const result = sanitizeSearchItem(
      item([{ price: 136.147, currency: 'USD' }]),
      { maxPrice: 500 },
    );
    expect(pricesOf(result)).toEqual(['USD 136.147']);
  });

  it('treats an offer with no currency as AED', () => {
    const result = sanitizeSearchItem(item([{ price: 300, currency: null }]), {
      minPrice: 100,
      maxPrice: 500,
    });
    expect(pricesOf(result)).toEqual(['none 300']);
  });
});
