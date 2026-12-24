import { Logger } from '@nestjs/common';
import { SALVAGE_STORE_ID } from '../seed/marketplace-sellers.config';
import { IngestionProcessor } from './ingestion.processor';

const listing = (over: Record<string, unknown> = {}) => ({
  id: 'l1',
  title: 'Used door',
  price: '99',
  currency: 'USD',
  marketplaceId: 'EBAY_MOTORS_US',
  listingStatus: 'active',
  quantityAvailable: 1,
  ...over,
});

function build() {
  const processor = Object.create(
    IngestionProcessor.prototype,
  ) as IngestionProcessor & Record<string, unknown>;
  const prisma = new Proxy(
    {},
    {
      get: () => {
        throw new Error('the database was touched');
      },
    },
  );
  const zeroStockForListing = jest.fn().mockResolvedValue(undefined);
  Object.assign(processor, {
    logger: new Logger('test'),
    prisma,
    zeroStockForListing,
  });
  const run = processor['processListing'] as (
    listing: unknown,
    storeId: string,
  ) => Promise<string>;
  return {
    zeroStockForListing,
    run: (l: unknown) => run.call(processor, l, SALVAGE_STORE_ID),
  };
}

describe('IngestionProcessor retired sellers', () => {
  it('skips a sellable Salvage listing before any read or write', async () => {
    const { run, zeroStockForListing } = build();
    await expect(run(listing())).resolves.toBe('skipped_retired_seller');
    expect(zeroStockForListing).not.toHaveBeenCalled();
  });

  it.each([
    ['sold out', { quantityAvailable: 0 }],
    ['ended', { listingStatus: 'ended' }],
  ])('still takes a %s Salvage listing off sale', async (_label, over) => {
    const { run, zeroStockForListing } = build();
    await expect(run(listing(over))).resolves.toBe(
      'skipped_inactive_or_zero_stock',
    );
    expect(zeroStockForListing).toHaveBeenCalledTimes(1);
  });
});
