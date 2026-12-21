/**
 * Planning, and the one write this script makes to offer rows. No Prisma import
 * here, so the tests can run this module with a stand-in client.
 */

/**
 * Superior is spreadsheet-only. The marketplace wipe leaves it alone, and so
 * does this pass: its offers are neither deactivated nor used for categories.
 */
export const SUPERIOR_SELLER_ID = 'seller-superior-auto-parts';
export const SUPERIOR_SELLER_NAME = 'Superior Auto Parts';

/** The ACTIVE offers that belong to sellers outside the excluded set. */
export function scopeActiveOffers(activeOffers, excludedSellerIds) {
  const excluded = new Set(excludedSellerIds);
  return activeOffers.filter((o) => !excluded.has(o.sellerId));
}

/**
 * The ACTIVE offers that are not in the keep-list. Every one of them is
 * deactivated; none is deleted, so a wrong keep-list is corrected by setting the
 * status back.
 */
export function planOffList(activeOffers, keepIds) {
  return activeOffers.filter((o) => !keepIds.has(o.id)).map((o) => o.id);
}

/**
 * Sets the given offers to INACTIVE in batches and returns how many changed.
 * updateMany is the only offer write here; there is no delete. The status guard
 * leaves alone an offer that stopped being ACTIVE since it was read.
 */
export async function deactivateOffers(
  prisma,
  ids,
  { batch = 500, log = () => {} } = {},
) {
  let deactivated = 0;
  for (let i = 0; i < ids.length; i += batch) {
    const slice = ids.slice(i, i + batch);
    const result = await prisma.sellerOffer.updateMany({
      where: { id: { in: slice }, status: 'ACTIVE' },
      data: { status: 'INACTIVE' },
    });
    deactivated += result.count;
    log(`  deactivated ${Math.min(i + batch, ids.length)}/${ids.length}`);
  }
  return deactivated;
}
