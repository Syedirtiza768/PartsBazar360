import { ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/**
 * The vendor price multiplier, from VENDOR_PRICE_MULTIPLIER. The value is a
 * commercial term and this repository is public, so it is never written here.
 * There is no default: a missing or unusable value stops pricing, so no part
 * goes on sale at the bare vendor price.
 */
export function vendorPriceMultiplier(): Prisma.Decimal {
  const text = (process.env.VENDOR_PRICE_MULTIPLIER ?? '').trim();
  if (!/^\d+(\.\d+)?$/.test(text) || new Prisma.Decimal(text).lt(1)) {
    throw new ServiceUnavailableException(
      'VENDOR_PRICE_MULTIPLIER must be set to a number of 1 or more',
    );
  }
  return new Prisma.Decimal(text);
}

/**
 * Selling price from a vendor price: multiplied once, in exact decimal
 * arithmetic, and rounded half-up to two places only at the end. It is never a
 * margin divisor, and never applied to a price that already carries the markup.
 * `fxRate` converts the vendor currency to the selling currency; leave it out
 * when they match. Returns null when the vendor price is missing, not a number,
 * or not above zero: the caller must hold the price, not invent one.
 */
export function vendorSellingPrice(
  vendorPrice: string | number | null | undefined,
  fxRate: string | number = 1,
): string | null {
  const multiplier = vendorPriceMultiplier();
  if (vendorPrice === null || vendorPrice === undefined) return null;
  const text = String(vendorPrice).trim();
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const base = new Prisma.Decimal(text);
  if (base.lte(0)) return null;
  return base
    .mul(multiplier)
    .mul(new Prisma.Decimal(fxRate))
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
    .toFixed(2);
}
