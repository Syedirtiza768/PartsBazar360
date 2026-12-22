/** Shared RealTrack listing eligibility + USD pricing helpers for marketplace sync. */
import { FX_TO_AED } from '../checkout/currency.util';

/** Buyer catalog is eBay Motors US only (RealTrack / eBay Mag). */
export const BUYER_MARKETPLACE_ID = 'EBAY_MOTORS_US';

/** True when the RealTrack listing is published on eBay Motors US. */
export function isUsMotorsMarketplace(listing: any): boolean {
  return (
    String(listing?.marketplaceId ?? '')
      .trim()
      .toUpperCase() === BUYER_MARKETPLACE_ID
  );
}

/**
 * Returns stock quantity when the payload carries one; `null` when unknown.
 * Explicit zero is zero (not treated as missing).
 */
export function listingQuantity(listing: any): number | null {
  const raw =
    listing?.quantityAvailable ??
    listing?.quantity ??
    listing?.availableQuantity ??
    listing?.qty;
  if (raw === undefined || raw === null || raw === '') return null;
  const n =
    typeof raw === 'number' ? raw : parseInt(String(raw).replace(/,/g, ''), 10);
  return Number.isFinite(n) ? n : null;
}

/** True when RealTrack listing is publishable/active (not ended/draft/etc.). */
export function isActiveListingStatus(listing: any): boolean {
  const status = String(
    listing?.listingStatus ?? listing?.status ?? listing?.offerStatus ?? '',
  )
    .trim()
    .toUpperCase();
  if (!status) return true; // published-listings feed with no status field
  const inactive = [
    'ENDED',
    'INACTIVE',
    'DRAFT',
    'UNPUBLISHED',
    'OUT_OF_STOCK',
    'SOLD',
    'COMPLETED',
    'ARCHIVED',
    'DELETED',
    'WITHDRAWN',
    'DELISTED',
  ];
  if (inactive.includes(status)) return false;
  return (
    [
      'ACTIVE',
      'PUBLISHED',
      'LIVE',
      'AVAILABLE',
      'FOR_SALE',
      'PUBLISH',
    ].includes(status) || !inactive.includes(status)
  );
}

/**
 * Marketplace import rule: only active, in-stock listings.
 * Explicit zero quantity is excluded; missing quantity is allowed (treated as in stock).
 */
export function isImportableListing(listing: any): boolean {
  if (!isActiveListingStatus(listing)) return false;
  const qty = listingQuantity(listing);
  if (qty === null) return true;
  return qty > 0;
}

export function stockQuantityForImport(listing: any): number {
  const qty = listingQuantity(listing);
  return qty === null ? 1 : qty;
}

/** Buyer-facing catalog currency for RealTrack + Superior seed imports. */
export const MARKETPLACE_CURRENCY = 'USD';

/**
 * The listing's price converted to MARKETPLACE_CURRENCY (USD).
 *
 * eBay Motors US listings can be priced in GBP, EUR, AUD or CAD when the
 * seller lists cross-border, and the RealTrack payload says so in `currency`.
 * Storing the bare number as USD misprices the offer (a £320 part sold as
 * $320), so convert it. A missing currency is USD. Returns `null` when the
 * listing has no usable price, or names a currency we hold no rate for: the
 * caller must not guess in that case.
 */
export function listingPriceUsd(listing: any): number | null {
  const raw = listing?.price;
  if (raw === undefined || raw === null || raw === '') return null;
  const amount =
    typeof raw === 'number' ? raw : parseFloat(String(raw).replace(/,/g, ''));
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const currency = String(listing?.currency ?? MARKETPLACE_CURRENCY)
    .trim()
    .toUpperCase();
  if (currency === MARKETPLACE_CURRENCY) return amount;
  const fromRate = FX_TO_AED[currency];
  if (!fromRate) return null;
  return (
    Math.round(((amount * fromRate) / FX_TO_AED[MARKETPLACE_CURRENCY]) * 100) /
    100
  );
}

/** True when the listing carries a price whose currency has no FX rate. */
export function hasUnsupportedListingCurrency(listing: any): boolean {
  const raw = listing?.price;
  if (raw === undefined || raw === null || raw === '') return false;
  const currency = String(listing?.currency ?? MARKETPLACE_CURRENCY)
    .trim()
    .toUpperCase();
  return currency !== MARKETPLACE_CURRENCY && !FX_TO_AED[currency];
}
