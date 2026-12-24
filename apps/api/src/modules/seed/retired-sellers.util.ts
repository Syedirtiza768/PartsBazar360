import { SALVAGE_STORE_ID } from './marketplace-sellers.config';

/**
 * Sellers that must never have a live offer again. Their rows and order history
 * stay; no feed, push or replay may switch an offer back on.
 */
export const RETIRED_SELLER_STORE_IDS: ReadonlySet<string> = new Set([
  SALVAGE_STORE_ID,
]);

export function isRetiredSellerStore(storeId: string | null | undefined) {
  return !!storeId && RETIRED_SELLER_STORE_IDS.has(storeId);
}
