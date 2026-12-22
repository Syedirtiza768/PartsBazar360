import { MARKETPLACE_SELLERS } from './marketplace-sellers.config';
import { wipeMarketplaceSellerInventory } from './wipe-marketplace-inventory';

function model() {
  return {
    findMany: jest.fn().mockResolvedValue([]),
    deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    updateMany: jest.fn().mockResolvedValue({ count: 0 }),
  };
}

/** Every model the wipe touches, with a seller query that matches Superior and Salvage. */
function wipePrisma() {
  return {
    seller: {
      findMany: jest.fn().mockResolvedValue([
        // Each Superior row matches on one field only, so each check is tested on its own.
        {
          id: MARKETPLACE_SELLERS.superior.id,
          name: 'Superior (renamed)',
          storeId: null,
        },
        {
          id: 'seller-superior-by-name',
          name: MARKETPLACE_SELLERS.superior.name,
          storeId: null,
        },
        { id: 'seller-salvage', name: 'Salvage', storeId: 'store-1' },
      ]),
    },
    sellerOffer: model(),
    orderItem: model(),
    cartItem: model(),
    salvageUnit: model(),
    inventory: model(),
    offerPrice: model(),
    sellerUploadRow: model(),
    sourceRecord: model(),
    supportTicket: model(),
    rawStagingListing: model(),
  };
}

describe('wipeMarketplaceSellerInventory', () => {
  it('never deletes Superior offers, even though the seller query matches Superior', async () => {
    const prisma = wipePrisma();
    prisma.sellerOffer.findMany.mockResolvedValue([{ id: 'offer-1' }]);

    const result = await wipeMarketplaceSellerInventory(prisma as never);

    expect(prisma.sellerOffer.findMany).toHaveBeenCalledWith({
      where: { sellerId: { in: ['seller-salvage'] } },
      select: { id: true },
    });
    expect(prisma.sellerOffer.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ['offer-1'] } },
    });
    expect(result.sellers.map((s) => s.name)).toEqual(['Salvage']);
  });

  it('keeps an offer that has orders: it is deactivated, not deleted, and its order items are never touched', async () => {
    const prisma = wipePrisma();
    prisma.sellerOffer.findMany.mockResolvedValue([
      { id: 'offer-ordered' },
      { id: 'offer-free' },
    ]);
    prisma.orderItem.findMany.mockResolvedValue([
      { sellerOfferId: 'offer-ordered' },
    ]);
    prisma.sellerOffer.updateMany.mockResolvedValue({ count: 1 });
    prisma.sellerOffer.deleteMany.mockResolvedValue({ count: 1 });

    const result = await wipeMarketplaceSellerInventory(prisma as never);

    expect(prisma.orderItem.deleteMany).not.toHaveBeenCalled();
    expect(prisma.sellerOffer.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['offer-ordered'] }, status: { not: 'INACTIVE' } },
      data: { status: 'INACTIVE' },
    });
    expect(prisma.sellerOffer.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ['offer-free'] } },
    });
    // Only the offer without orders loses its stock, prices, cart lines and links.
    expect(prisma.inventory.deleteMany).toHaveBeenCalledWith({
      where: { offerId: { in: ['offer-free'] } },
    });
    expect(prisma.offerPrice.deleteMany).toHaveBeenCalledWith({
      where: { offerId: { in: ['offer-free'] } },
    });
    expect(prisma.cartItem.deleteMany).toHaveBeenCalledWith({
      where: { sellerOfferId: { in: ['offer-free'] } },
    });
    expect(prisma.sourceRecord.updateMany).toHaveBeenCalledWith({
      where: { sellerOfferId: { in: ['offer-free'] } },
      data: { sellerOfferId: null },
    });
    expect(result).toMatchObject({ deactivatedOffers: 1, deletedOffers: 1 });
  });

  it('when every offer has orders, nothing is deleted', async () => {
    const prisma = wipePrisma();
    prisma.sellerOffer.findMany.mockResolvedValue([{ id: 'offer-1' }]);
    prisma.orderItem.findMany.mockResolvedValue([{ sellerOfferId: 'offer-1' }]);

    const result = await wipeMarketplaceSellerInventory(prisma as never);

    expect(prisma.sellerOffer.deleteMany).not.toHaveBeenCalled();
    expect(prisma.inventory.deleteMany).not.toHaveBeenCalled();
    expect(prisma.cartItem.deleteMany).not.toHaveBeenCalled();
    expect(prisma.sellerOffer.updateMany).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ deletedOffers: 0 });
  });
});
