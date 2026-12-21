import { PrismaService } from '../../prisma.service';
import {
  MARKETPLACE_SELLERS,
  REALTRACK_MARKETPLACE_SELLERS,
} from './marketplace-sellers.config';

/**
 * Wipe the offers and inventory of Salvage and Blackline so a fresh seed can
 * repopulate active in-stock USD listings only. Superior is spreadsheet-only
 * and is never wiped here.
 *
 * An offer that has orders is not deleted. Its order items are history, and an
 * offer cannot be deleted while an order item points at it. It is deactivated
 * instead (status INACTIVE, as deactivateLegacySellers does), which takes it
 * off the storefront; its stock, prices and links stay. The check and the
 * deletes are not one transaction, so run the wipe when no orders are being
 * placed for Salvage or Blackline.
 */
export async function wipeMarketplaceSellerInventory(prisma: PrismaService) {
  const sellers = await prisma.seller.findMany({
    where: {
      OR: [
        { id: { in: Object.values(MARKETPLACE_SELLERS).map((s) => s.id) } },
        { name: { in: Object.values(MARKETPLACE_SELLERS).map((s) => s.name) } },
        {
          storeId: {
            in: REALTRACK_MARKETPLACE_SELLERS.map((s) => s.storeId!).filter(
              Boolean,
            ),
          },
        },
      ],
    },
    select: { id: true, name: true, storeId: true },
  });
  // Superior's offers and upload jobs are kept: it is spreadsheet-only, and its
  // imported stock took hours to process. Its jobs are COMPLETED, so a re-run
  // returns them rather than importing again, and wiping its offers would lose
  // that stock for good.
  const wipeSellers = sellers.filter(
    (s) =>
      s.id !== MARKETPLACE_SELLERS.superior.id &&
      s.name !== MARKETPLACE_SELLERS.superior.name,
  );

  const sellerIds = wipeSellers.map((s) => s.id);
  if (sellerIds.length === 0) {
    return {
      sellers: [],
      deletedOffers: 0,
      deactivatedOffers: 0,
      deletedStaging: 0,
      deletedUploadJobs: 0,
    };
  }

  const offers = await prisma.sellerOffer.findMany({
    where: { sellerId: { in: sellerIds } },
    select: { id: true },
  });
  const offerIds = offers.map((o) => o.id);

  // Offers with orders are deactivated; the others are deleted with their stock and links.
  const ordered =
    offerIds.length > 0
      ? await prisma.orderItem.findMany({
          where: { sellerOfferId: { in: offerIds } },
          select: { sellerOfferId: true },
          distinct: ['sellerOfferId'],
        })
      : [];
  const keepIds = ordered.map((o) => o.sellerOfferId);
  const keepSet = new Set(keepIds);
  const deleteIds = offerIds.filter((id) => !keepSet.has(id));

  const deactivated =
    keepIds.length > 0
      ? await prisma.sellerOffer.updateMany({
          where: { id: { in: keepIds }, status: { not: 'INACTIVE' } },
          data: { status: 'INACTIVE' },
        })
      : { count: 0 };

  if (deleteIds.length > 0) {
    await prisma.cartItem.deleteMany({
      where: { sellerOfferId: { in: deleteIds } },
    });
    await prisma.salvageUnit.deleteMany({
      where: { sellerOfferId: { in: deleteIds } },
    });
    await prisma.inventory.deleteMany({
      where: { offerId: { in: deleteIds } },
    });
    await prisma.offerPrice.deleteMany({
      where: { offerId: { in: deleteIds } },
    });
    await prisma.sellerUploadRow.updateMany({
      where: { sellerOfferId: { in: deleteIds } },
      data: { sellerOfferId: null },
    });
    await prisma.sourceRecord.updateMany({
      where: { sellerOfferId: { in: deleteIds } },
      data: { sellerOfferId: null },
    });
    await prisma.supportTicket.updateMany({
      where: { sellerOfferId: { in: deleteIds } },
      data: { sellerOfferId: null },
    });
  }

  const deletedOffers =
    deleteIds.length > 0
      ? await prisma.sellerOffer.deleteMany({
          where: { id: { in: deleteIds } },
        })
      : { count: 0 };

  const storeIds = REALTRACK_MARKETPLACE_SELLERS.map((s) => s.storeId!);
  const deletedStaging = await prisma.rawStagingListing.deleteMany({
    where: { storeId: { in: storeIds } },
  });

  // Superior's upload jobs are not touched (see wipeSellers above).
  const deletedUploadJobs = 0;

  return {
    sellers: wipeSellers,
    deletedOffers: deletedOffers.count,
    deactivatedOffers: deactivated.count,
    deletedStaging: deletedStaging.count,
    deletedUploadJobs,
  };
}
