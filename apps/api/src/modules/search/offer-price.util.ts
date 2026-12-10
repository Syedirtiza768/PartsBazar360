/**
 * Offer prices across currencies.
 *
 * Offers keep the currency the seller priced them in (about 78,000 USD and
 * 29,000 AED in the buyer index on 2026-12-10). A buyer's price filter is one
 * range in one currency, so it has to be compared with each offer in that
 * offer's own currency. It used to be compared with the bare number:
 * "alternator, 100 to 500" returned 199 parts, 103 of them outside the range
 * once converted, one priced at AED 1,689.
 *
 * The rates are the table checkout uses. An offer with no currency is read as
 * AED, which is what the storefront does when it shows the price; a currency
 * missing from the table is left unconverted. Both rules match the price sort
 * (`OFFER_PRICE_IN_AED_SCRIPT` in opensearch.service.ts).
 */
import { FX_TO_AED } from '../checkout/currency.util';

/** Currency a price filter is read in when the request does not say. */
export const DEFAULT_PRICE_CURRENCY = 'AED';

/** A currency code the rate table knows, or the default. */
export function resolvePriceCurrency(value: unknown): string {
  const code = String(value ?? '')
    .trim()
    .toUpperCase();
  return FX_TO_AED[code] ? code : DEFAULT_PRICE_CURRENCY;
}

function rateOf(currency: unknown): number {
  const code = String(currency ?? '')
    .trim()
    .toUpperCase();
  if (!code) return 1; // no currency recorded: AED
  return FX_TO_AED[code] ?? 1; // unknown currency: unconverted
}

/** An offer's price expressed in another currency. */
export function offerPriceIn(
  price: number,
  offerCurrency: unknown,
  targetCurrency: string,
): number {
  return (price * rateOf(offerCurrency)) / rateOf(targetCurrency);
}

const round = (value: number) => Math.round(value * 10000) / 10000;

/**
 * A price range typed in `buyerCurrency`, as a query over nested offers in
 * whatever currency each one is stored in. One indexed range per currency, so
 * no script runs for a filter.
 */
export function offerPriceRangeQuery(
  min: number | undefined,
  max: number | undefined,
  buyerCurrency: string,
): Record<string, unknown> {
  const buyerRate = rateOf(buyerCurrency);
  const rangeIn = (currencyRate: number) => {
    const range: Record<string, number> = {};
    if (min != null) range.gte = round((min * buyerRate) / currencyRate);
    if (max != null) range.lte = round((max * buyerRate) / currencyRate);
    return { range: { 'offers.price': range } };
  };
  const known = Object.keys(FX_TO_AED);
  const spellings = (code: string) => [code, code.toLowerCase()];
  return {
    bool: {
      should: [
        ...known.map((code) => ({
          bool: {
            filter: [
              { terms: { 'offers.currency': spellings(code) } },
              rangeIn(FX_TO_AED[code]),
            ],
          },
        })),
        // No currency (read as AED) or one the table does not know
        // (unconverted): compared as AED.
        {
          bool: {
            must_not: [
              { terms: { 'offers.currency': known.flatMap(spellings) } },
            ],
            filter: [rangeIn(1)],
          },
        },
      ],
      minimum_should_match: 1,
    },
  };
}
