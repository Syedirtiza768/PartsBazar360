import { PrismaService } from '../../prisma.service';
import {
  MARKETPLACE_SELLERS,
  REALTRACK_MARKETPLACE_SELLERS,
} from './marketplace-sellers.config';

/**
 * Wipe all offers/inventory for Salvage and Blackline so a fresh seed can
 * repopulate active in-stock USD listings only. Superior is spreadsheet-only
 * and is never wiped here.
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
      deletedStaging: 0,
      deletedUploadJobs: 0,
    };
  }

  const offers = await prisma.sellerOffer.findMany({
    where: { sellerId: { in: sellerIds } },
    select: { id: true },
  });
  const offerIds = offers.map((o) => o.id);

  if (offerIds.length > 0) {
    await prisma.cartItem.deleteMany({
      where: { sellerOfferId: { in: offerIds } },
    });
    await prisma.orderItem.deleteMany({
      where: { sellerOfferId: { in: offerIds } },
    });
    await prisma.salvageUnit.deleteMany({
      where: { sellerOfferId: { in: offerIds } },
    });
    await prisma.inventory.deleteMany({ where: { offerId: { in: offerIds } } });
    await prisma.offerPrice.deleteMany({
      where: { offerId: { in: offerIds } },
    });
    await prisma.sellerUploadRow.updateMany({
      where: { sellerOfferId: { in: offerIds } },
      data: { sellerOfferId: null },
    });
    await prisma.sourceRecord.updateMany({
      where: { sellerOfferId: { in: offerIds } },
      data: { sellerOfferId: null },
    });
    await prisma.supportTicket.updateMany({
      where: { sellerOfferId: { in: offerIds } },
      data: { sellerOfferId: null },
    });
  }

  const deletedOffers = await prisma.sellerOffer.deleteMany({
    where: { sellerId: { in: sellerIds } },
  });

  const storeIds = REALTRACK_MARKETPLACE_SELLERS.map((s) => s.storeId!);
  const deletedStaging = await prisma.rawStagingListing.deleteMany({
    where: { storeId: { in: storeIds } },
  });

  // Superior's upload jobs are not touched (see wipeSellers above).
  const deletedUploadJobs = 0;

  return {
    sellers: wipeSellers,
    deletedOffers: deletedOffers.count,
    deletedStaging: deletedStaging.count,
    deletedUploadJobs,
  };
}
