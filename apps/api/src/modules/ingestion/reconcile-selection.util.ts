import { isPushOwnedOffer } from './realtrack-push.contract';

/** The fields of an ACTIVE offer that the reconcile scripts read. */
export interface ReconcileOffer {
  externalOfferId: string | null;
  canonicalPart?: { ebayItemId: string | null } | null;
}

/**
 * ACTIVE offers whose eBay item is missing from an eBay export. Pushed offers
 * are never selected: the push path owns them, and the export does not decide
 * them.
 */
export function offersToDeactivateFromExport<T extends ReconcileOffer>(
  offers: T[],
  exportItemIds: { has(itemId: string): boolean },
): T[] {
  return offers.filter((offer) => {
    const itemId = offer.canonicalPart?.ebayItemId;
    if (!itemId) return false;
    return (
      !exportItemIds.has(itemId) && !isPushOwnedOffer(offer.externalOfferId)
    );
  });
}

/**
 * ACTIVE offers that a RealTrack report or scan no longer lists. Pushed offers
 * are never selected, even when the scan does not list them: the pull scan
 * never carries their ids, so its absence says nothing about them.
 */
export function offersToDeactivateFromScan<T extends ReconcileOffer>(
  offers: T[],
  inReport: (offer: T) => boolean,
  inScannedSource: (offer: T) => boolean,
): T[] {
  return offers.filter((offer) => {
    if (isPushOwnedOffer(offer.externalOfferId)) return false;
    if (inScannedSource(offer)) return false;
    // External RealTrack offers must match a current report row. Offers
    // without an external ID may be manual/catalog offers and remain
    // protected when their seller SKU is present in the report.
    if (!offer.externalOfferId) return !inReport(offer);
    return true;
  });
}
