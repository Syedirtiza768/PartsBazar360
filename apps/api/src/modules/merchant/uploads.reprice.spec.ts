import { MerchantUploadsService } from './uploads.service';

/**
 * Reprice-from-file writes prices directly, without the listing-edit path that rebuilds the
 * browse document. Every part the file prices must be rebuilt, so buyers see the new prices,
 * and a re-run after a failed queue must queue those parts again, even though it changes
 * nothing.
 */
function offer(over: Record<string, unknown>) {
  return {
    sellerId: 's1',
    priceLockedAt: null,
    prices: [{ isPrimary: true, amount: 70 }],
    ...over,
  };
}

function build(offers: unknown[]) {
  const prisma = {
    sellerOffer: {
      findMany: jest.fn().mockResolvedValue(offers),
      update: jest.fn().mockResolvedValue({}),
    },
  };
  const legacyBrowse = { enqueueParts: jest.fn().mockResolvedValue(0) };
  const service = Object.create(
    MerchantUploadsService.prototype,
  ) as MerchantUploadsService & Record<string, unknown>;
  Object.assign(service, { prisma, legacyBrowse });
  return { service, prisma, legacyBrowse };
}

describe('MerchantUploadsService.repriceFromFilePrices', () => {
  const saved = process.env.VENDOR_PRICE_MULTIPLIER;
  beforeEach(() => {
    process.env.VENDOR_PRICE_MULTIPLIER = '1.5'; // a test value
  });
  afterAll(() => {
    if (saved === undefined) delete process.env.VENDOR_PRICE_MULTIPLIER;
    else process.env.VENDOR_PRICE_MULTIPLIER = saved;
  });

  it('changes nothing when the multiplier is not set', async () => {
    delete process.env.VENDOR_PRICE_MULTIPLIER;
    const { service, prisma } = build([]);
    await expect(service.repriceFromFilePrices('s1')).rejects.toThrow(
      /VENDOR_PRICE_MULTIPLIER/,
    );
    expect(prisma.sellerOffer.findMany).not.toHaveBeenCalled();
  });

  it('queues a browse rebuild of every part with a file price, not only the parts whose price changed', async () => {
    const { service, legacyBrowse } = build([
      offer({
        id: 'o1',
        canonicalPartId: 'p1',
        price: 50,
        sellerBasePrice: 60,
      }),
      offer({
        id: 'o2',
        canonicalPartId: 'p2',
        price: 105,
        sellerBasePrice: 70,
      }),
      offer({
        id: 'o3',
        canonicalPartId: 'p3',
        price: 80,
        sellerBasePrice: 70,
      }),
    ]);

    const result = await service.repriceFromFilePrices('s1');

    expect(result).toMatchObject({ updated: 2, skipped: 1, total: 3 });
    expect(legacyBrowse.enqueueParts).toHaveBeenCalledWith(['p1', 'p2', 'p3']);
  });

  it('queues the same parts again when a re-run finds the prices already written', async () => {
    const { service, prisma, legacyBrowse } = build([
      offer({
        id: 'o1',
        canonicalPartId: 'p1',
        price: 105,
        sellerBasePrice: 70,
      }),
    ]);

    const result = await service.repriceFromFilePrices('s1');

    expect(result).toMatchObject({ updated: 0, skipped: 1 });
    expect(prisma.sellerOffer.update).not.toHaveBeenCalled();
    expect(legacyBrowse.enqueueParts).toHaveBeenCalledWith(['p1']);
  });

  it('does not queue a part whose offer has no usable file price', async () => {
    const { service, legacyBrowse } = build([
      offer({
        id: 'o1',
        canonicalPartId: 'p1',
        prices: [],
        sellerBasePrice: 0,
      }),
    ]);

    await service.repriceFromFilePrices('s1');

    expect(legacyBrowse.enqueueParts).toHaveBeenCalledWith([]);
  });
});
