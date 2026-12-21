import { MARKETPLACE_SELLERS } from './marketplace-sellers.config';
import { wipeMarketplaceSellerInventory } from './wipe-marketplace-inventory';

function model() {
  return {
    findMany: jest.fn().mockResolvedValue([]),
    deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    updateMany: jest.fn().mockResolvedValue({ count: 0 }),
  };
}

describe('wipeMarketplaceSellerInventory', () => {
  it('never deletes Superior offers, even though the seller query matches Superior', async () => {
    const prisma = {
      seller: {
        // Each Superior row matches on one field only, so each check is tested on its own.
        findMany: jest.fn().mockResolvedValue([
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
      cartItem: model(),
      orderItem: model(),
      salvageUnit: model(),
      inventory: model(),
      offerPrice: model(),
      sellerUploadRow: model(),
      sourceRecord: model(),
      supportTicket: model(),
      rawStagingListing: model(),
    };
    prisma.sellerOffer.findMany.mockResolvedValue([{ id: 'offer-1' }]);

    const result = await wipeMarketplaceSellerInventory(prisma as never);

    expect(prisma.sellerOffer.findMany).toHaveBeenCalledWith({
      where: { sellerId: { in: ['seller-salvage'] } },
      select: { id: true },
    });
    expect(prisma.sellerOffer.deleteMany).toHaveBeenCalledWith({
      where: { sellerId: { in: ['seller-salvage'] } },
    });
    expect(result.sellers.map((s) => s.name)).toEqual(['Salvage']);
  });
});
