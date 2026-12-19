import {
  SalvageOsInventoryService,
  readSalvageOsSellerIds,
} from './salvageos-inventory.service';

const EVENT_AT = new Date('2026-12-20T10:00:00Z');
const SELLERS = ['seller-1'];

type Row = {
  id: string;
  warehouseId: string;
  quantity: number;
  status: string;
  quantitySourceAt: Date | null;
};

function offer(
  id: string,
  sku: string,
  rows: Row[],
  warehouseId: string | null = 'wh-1',
) {
  return {
    id,
    sellerSku: sku,
    canonicalPartId: `part-${id}`,
    seller: { warehouses: warehouseId ? [{ id: warehouseId }] : [] },
    inventory: rows,
  };
}

function row(overrides: Partial<Row> = {}): Row {
  return {
    id: 'inv-1',
    warehouseId: 'wh-1',
    quantity: 1,
    status: 'AVAILABLE',
    quantitySourceAt: null,
    ...overrides,
  };
}

function setup(offers: unknown[]) {
  const prisma = {
    sellerOffer: { findMany: jest.fn().mockResolvedValue(offers) },
    inventory: {
      update: jest.fn().mockResolvedValue({}),
      create: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const searchOutbox = { enqueueMany: jest.fn().mockResolvedValue(1) };
  const service = new SalvageOsInventoryService(
    prisma as never,
    searchOutbox as never,
  );
  return { service, prisma, searchOutbox };
}

describe('SalvageOsInventoryService', () => {
  it('sets the stock row, takes ownership from the feed and reindexes the part', async () => {
    const { service, prisma, searchOutbox } = setup([
      offer('o1', 'A1', [row({ quantity: 1 })]),
    ]);

    const result = await service.apply(
      [{ sku: 'A1', stock: 4 }],
      EVENT_AT,
      SELLERS,
    );

    expect(prisma.sellerOffer.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { sellerId: { in: SELLERS }, sellerSku: { in: ['A1'] } },
      }),
    );
    expect(prisma.inventory.update).toHaveBeenCalledWith({
      where: { id: 'inv-1' },
      data: {
        quantity: 4,
        status: 'AVAILABLE',
        quantitySource: 'SALVAGEOS',
        quantitySourceAt: EVENT_AT,
      },
    });
    expect(searchOutbox.enqueueMany).toHaveBeenCalledWith(
      ['part-o1'],
      'UPSERT',
      'salvageos inventory.updated',
    );
    expect(result).toEqual({
      skus: 1,
      offersUpdated: 1,
      offersStale: 0,
      unmatched: [],
      invalid: 0,
    });
  });

  it('marks zero stock as out of stock', async () => {
    const { service, prisma } = setup([offer('o1', 'A1', [row()])]);
    await service.apply([{ sku: 'A1', stock: 0 }], EVENT_AT, SELLERS);
    expect(prisma.inventory.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ quantity: 0, status: 'OUT_OF_STOCK' }),
      }),
    );
  });

  it('does not reindex when the count is unchanged', async () => {
    const { service, searchOutbox } = setup([
      offer('o1', 'A1', [row({ quantity: 2 })]),
    ]);
    await service.apply([{ sku: 'A1', stock: 2 }], EVENT_AT, SELLERS);
    expect(searchOutbox.enqueueMany).not.toHaveBeenCalled();
  });

  it('ignores a count older than the one stored', async () => {
    const { service, prisma } = setup([
      offer('o1', 'A1', [
        row({ quantitySourceAt: new Date('2026-12-20T11:00:00Z') }),
      ]),
    ]);
    const result = await service.apply(
      [{ sku: 'A1', stock: 9 }],
      EVENT_AT,
      SELLERS,
    );
    expect(prisma.inventory.update).not.toHaveBeenCalled();
    expect(result.offersStale).toBe(1);
    expect(result.unmatched).toEqual([]);
  });

  it('creates a stock row in the seller warehouse when the offer has none', async () => {
    const { service, prisma } = setup([offer('o1', 'A1', [])]);
    await service.apply([{ sku: 'A1', stock: 2 }], EVENT_AT, SELLERS);
    expect(prisma.inventory.create).toHaveBeenCalledWith({
      data: {
        warehouseId: 'wh-1',
        offerId: 'o1',
        quantity: 2,
        status: 'AVAILABLE',
        quantitySource: 'SALVAGEOS',
        quantitySourceAt: EVENT_AT,
      },
    });
  });

  it('zeroes the offer other stock rows so stock is not counted twice', async () => {
    const { service, prisma } = setup([
      offer('o1', 'A1', [
        row({ id: 'inv-home', warehouseId: 'wh-1', quantity: 1 }),
        row({ id: 'inv-other', warehouseId: 'wh-9', quantity: 5 }),
      ]),
    ]);
    await service.apply([{ sku: 'A1', stock: 3 }], EVENT_AT, SELLERS);
    expect(prisma.inventory.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'inv-home' } }),
    );
    expect(prisma.inventory.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['inv-other'] } },
      data: {
        quantity: 0,
        status: 'OUT_OF_STOCK',
        quantitySource: 'SALVAGEOS',
        quantitySourceAt: EVENT_AT,
      },
    });
  });

  it('applies one SKU to every matching offer and reports unknown SKUs', async () => {
    const { service, prisma } = setup([
      offer('o1', 'A1', [row({ id: 'inv-1' })]),
      offer('o2', 'A1', [row({ id: 'inv-2' })]),
    ]);
    const result = await service.apply(
      [
        { sku: 'A1', stock: 1 },
        { sku: 'ZZ', stock: 5 },
      ],
      EVENT_AT,
      SELLERS,
    );
    expect(prisma.inventory.update).toHaveBeenCalledTimes(2);
    expect(result.offersUpdated).toBe(2);
    expect(result.unmatched).toEqual(['ZZ']);
  });

  it('counts invalid items and ignores them', async () => {
    const { service, prisma } = setup([]);
    const result = await service.apply(
      [
        { sku: '', stock: 1 },
        { sku: 'A1', stock: -1 },
        { sku: 'B1', stock: 1.5 },
        'x',
      ],
      EVENT_AT,
      SELLERS,
    );
    expect(result).toEqual({
      skus: 0,
      offersUpdated: 0,
      offersStale: 0,
      unmatched: [],
      invalid: 4,
    });
    expect(prisma.sellerOffer.findMany).not.toHaveBeenCalled();
  });

  it('matches nothing when no SalvageOS sellers are configured', async () => {
    const { service, prisma } = setup([]);
    const result = await service.apply([{ sku: 'A1', stock: 1 }], EVENT_AT, []);
    expect(prisma.sellerOffer.findMany).not.toHaveBeenCalled();
    expect(result.unmatched).toEqual(['A1']);
  });
});

describe('readSalvageOsSellerIds', () => {
  it('splits and trims the list', () => {
    expect(
      readSalvageOsSellerIds({ SALVAGEOS_SELLER_IDS: ' a, b ,,' }),
    ).toEqual(['a', 'b']);
    expect(readSalvageOsSellerIds({})).toEqual([]);
  });
});
