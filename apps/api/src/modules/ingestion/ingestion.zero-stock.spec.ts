import { Logger } from '@nestjs/common';
import { IngestionProcessor } from './ingestion.processor';

type ZeroStock = {
  zeroStockForListing: (
    listing: { id: string },
    expectedStoreId: string,
    push: boolean,
  ) => Promise<void>;
};

/**
 * A listing that is no longer for sale keeps its offer, but the offer's stock must
 * read zero, or browse keeps showing it. The processor's constructor opens Redis, so
 * the instance is built without it and given only what zeroStockForListing uses.
 */
function build(options: { updated?: number } = {}) {
  const prisma = {
    sellerOffer: {
      findMany: jest
        .fn()
        .mockResolvedValue([{ id: 'o1', canonicalPartId: 'p1' }]),
    },
    inventory: {
      updateMany: jest.fn().mockResolvedValue({ count: options.updated ?? 1 }),
    },
  };
  const legacyBrowse = { enqueueParts: jest.fn().mockResolvedValue(1) };
  const processor = Object.create(
    IngestionProcessor.prototype,
  ) as IngestionProcessor & Record<string, unknown>;
  Object.assign(processor, {
    prisma,
    legacyBrowse,
    logger: new Logger('test'),
  });
  return { processor, prisma, legacyBrowse };
}

function zeroStock(processor: unknown, push = false) {
  return (processor as ZeroStock).zeroStockForListing(
    { id: 'ebay-1' },
    'store-1',
    push,
  );
}

describe('IngestionProcessor.zeroStockForListing', () => {
  const savedSkip = process.env.SKIP_OS_INDEX_ON_INGEST;

  afterEach(() => {
    if (savedSkip === undefined) delete process.env.SKIP_OS_INDEX_ON_INGEST;
    else process.env.SKIP_OS_INDEX_ON_INGEST = savedSkip;
  });

  it('finds the active offers of the listing by its eBay id or its source key', async () => {
    const { processor, prisma } = build();

    await zeroStock(processor);

    expect(prisma.sellerOffer.findMany).toHaveBeenCalledWith({
      where: {
        status: 'ACTIVE',
        OR: [{ externalOfferId: 'ebay-1' }, { sourceKey: 'rt:store-1:ebay-1' }],
      },
      select: { id: true, canonicalPartId: true },
    });
  });

  it('sets the stock of each offer to zero, and leaves SalvageOS-owned stock alone', async () => {
    const { processor, prisma } = build();

    await zeroStock(processor);

    expect(prisma.inventory.updateMany).toHaveBeenCalledWith({
      where: {
        offerId: 'o1',
        quantity: { gt: 0 },
        quantitySource: { not: 'SALVAGEOS' },
      },
      data: { quantity: 0, status: 'OUT_OF_STOCK' },
    });
  });

  it('queues a browse rebuild for the parts whose stock changed', async () => {
    const { processor, legacyBrowse } = build();

    await zeroStock(processor);

    expect(legacyBrowse.enqueueParts).toHaveBeenCalledWith(['p1']);
  });

  it('queues nothing when the stock was already zero', async () => {
    const { processor, legacyBrowse } = build({ updated: 0 });

    await zeroStock(processor);

    expect(legacyBrowse.enqueueParts).not.toHaveBeenCalled();
  });

  it('leaves the rebuild to the bulk pass during a bulk sync, but not for a push', async () => {
    process.env.SKIP_OS_INDEX_ON_INGEST = '1';

    const pull = build();
    await zeroStock(pull.processor, false);
    expect(pull.prisma.inventory.updateMany).toHaveBeenCalled();
    expect(pull.legacyBrowse.enqueueParts).not.toHaveBeenCalled();

    const push = build();
    await zeroStock(push.processor, true);
    expect(push.legacyBrowse.enqueueParts).toHaveBeenCalledWith(['p1']);
  });

  it('logs a failed browse queue rather than failing the listing', async () => {
    const { processor, legacyBrowse } = build();
    legacyBrowse.enqueueParts.mockRejectedValueOnce(new Error('redis down'));

    await expect(zeroStock(processor)).resolves.toBeUndefined();
  });
});

type Routing = ZeroStock & {
  processListing: (
    listing: Record<string, unknown>,
    expectedStoreId: string,
    options?: { push: boolean },
  ) => Promise<string>;
};

describe('IngestionProcessor.processListing, delisted listings', () => {
  const delisted = {
    id: 'ebay-1',
    storeId: 'store-1',
    marketplaceId: 'EBAY_MOTORS_US',
    listingStatus: 'DELISTED',
    quantityAvailable: 5,
    price: '10',
    currency: 'USD',
  };

  it('takes a delisted push off sale instead of importing it, even with stock left', async () => {
    const { processor } = build();
    const target = processor as unknown as Routing;
    const zero = jest
      .spyOn(target, 'zeroStockForListing')
      .mockResolvedValue(undefined);

    const outcome = await target.processListing(delisted, 'store-1', {
      push: true,
    });

    expect(outcome).toBe('skipped_inactive_or_zero_stock');
    expect(zero).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'ebay-1' }),
      'store-1',
      true,
    );
  });

  it('takes a delisted listing off sale on the pull path too', async () => {
    const { processor } = build();
    const target = processor as unknown as Routing;
    const zero = jest
      .spyOn(target, 'zeroStockForListing')
      .mockResolvedValue(undefined);

    const outcome = await target.processListing(delisted, 'store-1');

    expect(outcome).toBe('skipped_inactive_or_zero_stock');
    expect(zero).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'ebay-1' }),
      'store-1',
      false,
    );
  });
});
