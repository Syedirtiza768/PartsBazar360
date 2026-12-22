import { activateSuperiorInStockOffers } from './activate-superior-offers';

function prismaMock(offers: unknown[] = []) {
  return {
    seller: {
      findFirst: jest.fn().mockResolvedValue({ id: 's1', name: 'Superior' }),
    },
    sellerOffer: {
      findMany: jest.fn().mockResolvedValue(offers),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      count: jest.fn().mockResolvedValue(0),
    },
    sellerUploadJob: {
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
  };
}

describe('activateSuperiorInStockOffers', () => {
  it('moves Superior jobs left in NEEDS_REVIEW to COMPLETED by default', async () => {
    const prisma = prismaMock();

    await activateSuperiorInStockOffers(prisma as never);

    expect(prisma.sellerUploadJob.updateMany).toHaveBeenCalledWith({
      where: { sellerId: 's1', status: 'NEEDS_REVIEW' },
      data: { status: 'COMPLETED' },
    });
  });

  it('leaves job statuses alone when sweepJobStatus is false', async () => {
    const prisma = prismaMock();

    await activateSuperiorInStockOffers(prisma as never, {
      sweepJobStatus: false,
    });

    expect(prisma.sellerUploadJob.updateMany).not.toHaveBeenCalled();
  });

  it('activates only the offers that have stock', async () => {
    const prisma = prismaMock([
      { id: 'in-stock', inventory: [{ quantity: 3 }] },
      { id: 'out-of-stock', inventory: [{ quantity: 0 }] },
    ]);
    prisma.sellerOffer.updateMany.mockResolvedValue({ count: 1 });

    const result = await activateSuperiorInStockOffers(prisma as never);

    expect(prisma.sellerOffer.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['in-stock'] } },
      data: { status: 'ACTIVE' },
    });
    expect(result).toMatchObject({ activated: 1 });
  });
});
