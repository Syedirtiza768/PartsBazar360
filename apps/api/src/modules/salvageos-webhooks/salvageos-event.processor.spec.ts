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
        where: { status: 'RECEIVED', eventType: { startsWith: 'order.' } },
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
