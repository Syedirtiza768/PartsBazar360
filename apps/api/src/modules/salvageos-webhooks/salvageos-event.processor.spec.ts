import { SellerOrderStatus } from '@prisma/client';
import { SalvageOsEventProcessor } from './salvageos-event.processor';

type Current = {
  status: SellerOrderStatus;
  trackingNumber?: string | null;
  carrier?: string | null;
} | null;

function setup(current: Current) {
  const prisma = {
    sellerOrder: {
      findUnique: jest
        .fn()
        .mockResolvedValue(
          current && { trackingNumber: null, carrier: null, ...current },
        ),
    },
    salvageOsWebhookEvent: {
      findMany: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      update: jest.fn().mockResolvedValue({}),
    },
  };
  const fulfillment = { update: jest.fn().mockResolvedValue({}) };
  const processor = new SalvageOsEventProcessor(
    prisma as never,
    fulfillment as never,
    { apply: jest.fn() } as never,
  );
  return { processor, prisma, fulfillment };
}

const ACTOR = { type: 'SYSTEM', id: 'salvageos' };

describe('SalvageOsEventProcessor.apply', () => {
  it('ships a processing order with carrier and tracking', async () => {
    const { processor, fulfillment } = setup({
      status: SellerOrderStatus.PROCESSING,
    });
    const out = await processor.apply('order.shipped', {
      orderId: 'so-1',
      carrier: 'Aramex',
      trackingNumber: '123',
    });
    expect(out).toEqual({
      result: 'applied',
      steps: [SellerOrderStatus.SHIPPED],
    });
    expect(fulfillment.update).toHaveBeenCalledWith(
      'so-1',
      {
        status: SellerOrderStatus.SHIPPED,
        carrier: 'Aramex',
        trackingNumber: '123',
      },
      ACTOR,
    );
  });

  it('steps through SHIPPED when delivered arrives before shipped', async () => {
    const { processor, fulfillment } = setup({
      status: SellerOrderStatus.PROCESSING,
    });
    const out = await processor.apply('order.delivered', { orderId: 'so-1' });
    expect(out).toEqual({
      result: 'applied',
      steps: [SellerOrderStatus.SHIPPED, SellerOrderStatus.DELIVERED],
    });
    const calls = fulfillment.update.mock.calls as [
      string,
      { status?: string },
    ][];
    expect(calls.map((c) => c[1].status)).toEqual([
      SellerOrderStatus.SHIPPED,
      SellerOrderStatus.DELIVERED,
    ]);
  });

  it('treats allocated, picking and packed as PROCESSING (no change)', async () => {
    const { processor, fulfillment } = setup({
      status: SellerOrderStatus.PROCESSING,
    });
    for (const type of ['order.allocated', 'order.picking', 'order.packed']) {
      expect(await processor.apply(type, { orderId: 'so-1' })).toEqual({
        result: 'unchanged',
      });
    }
    expect(fulfillment.update).not.toHaveBeenCalled();
  });

  it('ignores an event older than the current status', async () => {
    const { processor, fulfillment } = setup({
      status: SellerOrderStatus.SHIPPED,
    });
    expect(await processor.apply('order.picking', { orderId: 'so-1' })).toEqual(
      {
        result: 'stale',
      },
    );
    expect(fulfillment.update).not.toHaveBeenCalled();
  });

  it('fills missing tracking from a late order.shipped without changing status', async () => {
    const { processor, fulfillment } = setup({
      status: SellerOrderStatus.DELIVERED,
    });
    const out = await processor.apply('order.shipped', {
      orderId: 'so-1',
      carrier: 'Aramex',
      trackingNumber: '123',
    });
    expect(out).toEqual({ result: 'applied', steps: [] });
    expect(fulfillment.update).toHaveBeenCalledWith(
      'so-1',
      { trackingNumber: '123', carrier: 'Aramex' },
      ACTOR,
    );
  });

  it('does not overwrite tracking that is already set', async () => {
    const { processor, fulfillment } = setup({
      status: SellerOrderStatus.SHIPPED,
      trackingNumber: 'existing',
      carrier: 'DHL',
    });
    expect(
      await processor.apply('order.shipped', {
        orderId: 'so-1',
        carrier: 'Aramex',
        trackingNumber: 'other',
      }),
    ).toEqual({ result: 'unchanged' });
    expect(fulfillment.update).not.toHaveBeenCalled();
  });

  it('cancels an order that has not shipped', async () => {
    const { processor, fulfillment } = setup({
      status: SellerOrderStatus.PROCESSING,
    });
    expect(
      await processor.apply('order.cancelled', { orderId: 'so-1' }),
    ).toEqual({
      result: 'applied',
      steps: [SellerOrderStatus.CANCELLED],
    });
    expect(fulfillment.update).toHaveBeenCalledWith(
      'so-1',
      { status: SellerOrderStatus.CANCELLED },
      ACTOR,
    );
  });

  it('fails a cancel for an order that already shipped', async () => {
    const { processor, fulfillment } = setup({
      status: SellerOrderStatus.SHIPPED,
    });
    const out = await processor.apply('order.cancelled', { orderId: 'so-1' });
    expect(out.result).toBe('failed');
    expect(fulfillment.update).not.toHaveBeenCalled();
  });

  it('fails any status change for a cancelled order', async () => {
    const { processor } = setup({ status: SellerOrderStatus.CANCELLED });
    expect(
      (await processor.apply('order.shipped', { orderId: 'so-1' })).result,
    ).toBe('failed');
  });

  it('fails an unknown seller order or a missing orderId', async () => {
    const { processor } = setup(null);
    expect(
      (await processor.apply('order.shipped', { orderId: 'nope' })).result,
    ).toBe('failed');
    expect((await processor.apply('order.shipped', {})).result).toBe('failed');
  });
});

describe('SalvageOsEventProcessor.processPending', () => {
  it('marks each claimed event processed or failed', async () => {
    const { processor, prisma } = setup({
      status: SellerOrderStatus.PROCESSING,
    });
    prisma.salvageOsWebhookEvent.findMany.mockResolvedValue([
      {
        id: 'e1',
        eventId: 'evt_1',
        eventType: 'order.shipped',
        payload: { data: { orderId: 'so-1', trackingNumber: '1' } },
      },
      {
        id: 'e2',
        eventId: 'evt_2',
        eventType: 'order.shipped',
        payload: { data: {} },
      },
    ]);

    const result = await processor.processPending();

    expect(result).toEqual({ processed: 1, failed: 1 });
    expect(prisma.salvageOsWebhookEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: 'RECEIVED',
          OR: [{ eventType: { startsWith: 'order.' } }],
        },
      }),
    );
    const updateCalls = prisma.salvageOsWebhookEvent.update.mock.calls as [
      { where: { id: string }; data: { status: string } },
    ][];
    const updates = updateCalls.map((c) => [c[0].where.id, c[0].data.status]);
    expect(updates).toEqual([
      ['e1', 'PROCESSED'],
      ['e2', 'FAILED'],
    ]);
  });

  it('skips an event another runner already claimed', async () => {
    const { processor, prisma, fulfillment } = setup({
      status: SellerOrderStatus.PROCESSING,
    });
    prisma.salvageOsWebhookEvent.findMany.mockResolvedValue([
      {
        id: 'e1',
        eventId: 'evt_1',
        eventType: 'order.shipped',
        payload: { data: { orderId: 'so-1' } },
      },
    ]);
    prisma.salvageOsWebhookEvent.updateMany.mockResolvedValue({ count: 0 });

    expect(await processor.processPending()).toEqual({
      processed: 0,
      failed: 0,
    });
    expect(fulfillment.update).not.toHaveBeenCalled();
    expect(prisma.salvageOsWebhookEvent.update).not.toHaveBeenCalled();
  });
});

describe('SalvageOsEventProcessor inventory events', () => {
  const originalEnv = { ...process.env };
  afterEach(() => {
    process.env = { ...originalEnv };
  });

  function setupInventory(result: Record<string, unknown>) {
    const inventory = { apply: jest.fn().mockResolvedValue(result) };
    const prisma = {
      salvageOsWebhookEvent: {
        findMany: jest.fn().mockResolvedValue([]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    const processor = new SalvageOsEventProcessor(
      prisma as never,
      {} as never,
      inventory as never,
    );
    return { processor, inventory, prisma };
  }

  const base = {
    skus: 2,
    offersUpdated: 2,
    offersStale: 0,
    unmatched: [],
    invalid: 0,
  };
  const RECEIVED = new Date('2026-12-20T10:00:00Z');

  it('picks up inventory events only when SalvageOS sellers are configured', async () => {
    process.env.SALVAGEOS_SELLER_IDS = 'seller-1';
    const { processor, prisma } = setupInventory(base);
    await processor.processPending();
    const call = prisma.salvageOsWebhookEvent.findMany.mock.calls[0] as [
      { where: { OR: unknown[] } },
    ];
    expect(call[0].where.OR).toEqual([
      { eventType: { startsWith: 'order.' } },
      { eventType: 'inventory.updated' },
    ]);
  });

  it('passes the items, the event time and the sellers to the inventory service', async () => {
    process.env.SALVAGEOS_SELLER_IDS = 'seller-1,seller-2';
    const { processor, inventory } = setupInventory(base);
    const items = [{ sku: 'A1', stock: 3 }];
    const out = await processor.applyInventory(
      { createdAt: '2026-12-20T09:59:00Z', data: { items } },
      RECEIVED,
    );
    expect(out).toEqual({ result: 'applied', steps: [], note: undefined });
    expect(inventory.apply).toHaveBeenCalledWith(
      items,
      new Date('2026-12-20T09:59:00Z'),
      ['seller-1', 'seller-2'],
    );
  });

  it('falls back to the received time when the event has no createdAt', async () => {
    const { processor, inventory } = setupInventory(base);
    await processor.applyInventory({ data: { items: [] } }, RECEIVED);
    expect((inventory.apply.mock.calls[0] as unknown[])[1]).toEqual(RECEIVED);
  });

  it('fails when no SKU matched, which points at a wrong SKU mapping', async () => {
    const { processor } = setupInventory({
      ...base,
      offersUpdated: 0,
      unmatched: ['A1', 'B2'],
    });
    const out = await processor.applyInventory(
      { data: { items: [] } },
      RECEIVED,
    );
    expect(out.result).toBe('failed');
    expect(out.result === 'failed' && out.error).toContain('A1, B2');
  });

  it('applies and notes unknown SKUs when some matched', async () => {
    const { processor } = setupInventory({
      ...base,
      offersUpdated: 1,
      unmatched: ['B2'],
      offersStale: 1,
    });
    const out = await processor.applyInventory(
      { data: { items: [] } },
      RECEIVED,
    );
    expect(out).toEqual({
      result: 'applied',
      steps: [],
      note: '1 unknown SKU(s): B2; 1 offer(s) already had a newer count',
    });
  });

  it('fails an event with no valid items', async () => {
    const { processor } = setupInventory({
      ...base,
      skus: 0,
      offersUpdated: 0,
      invalid: 3,
    });
    const out = await processor.applyInventory(
      { data: { items: [] } },
      RECEIVED,
    );
    expect(out).toEqual({
      result: 'failed',
      error: 'No valid items in the event (3 invalid)',
    });
  });
});
