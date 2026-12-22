import {
  MAX_ATTEMPTS,
  SalvageOsOrderSender,
  decideCancelUpdate,
  decideJobUpdate,
  readOrderTarget,
  readSalvageOsOrderConfig,
} from './salvageos-order.sender';

const NOW = new Date('2026-12-19T12:00:00Z');

describe('decideJobUpdate', () => {
  it('marks 201 as sent and keeps the SalvageOS id', () => {
    expect(
      decideJobUpdate(
        { status: 201, body: { success: true, data: { internalId: 5501 } } },
        1,
        NOW,
      ),
    ).toEqual({
      status: 'SENT',
      lastHttpStatus: 201,
      lastError: null,
      salvageOsOrderId: '5501',
      sentAt: NOW,
    });
  });

  it('marks an idempotent 200 retry as sent', () => {
    expect(
      decideJobUpdate(
        { status: 200, body: { data: { internalId: 5501, idempotent: true } } },
        2,
        NOW,
      ).status,
    ).toBe('SENT');
  });

  it('stops on 422 (unknown SKU or out of stock) with the reason', () => {
    const update = decideJobUpdate(
      {
        status: 422,
        body: {
          message: 'Some items cannot be fulfilled',
          errors: [{ sku: 'A1', error: 'Out of stock' }],
        },
      },
      1,
      NOW,
    );
    expect(update.status).toBe('EXCEPTION');
    expect(update.lastError).toContain('Out of stock');
  });

  it('stops on 400 (invalid payload)', () => {
    expect(decideJobUpdate({ status: 400, body: {} }, 1, NOW).status).toBe(
      'EXCEPTION',
    );
  });

  it('retries 500, 503, 401 and network errors with growing delays', () => {
    const first = decideJobUpdate({ status: 500, body: null }, 1, NOW);
    const third = decideJobUpdate({ status: 503, body: null }, 3, NOW);
    const auth = decideJobUpdate({ status: 401, body: null }, 1, NOW);
    const network = decideJobUpdate(
      { status: 0, body: null, networkError: 'timeout' },
      1,
      NOW,
    );
    expect(first.status).toBe('PENDING');
    expect(first.nextAttemptAt!.getTime() - NOW.getTime()).toBe(60_000);
    expect(third.nextAttemptAt!.getTime() - NOW.getTime()).toBe(240_000);
    expect(auth.status).toBe('PENDING');
    expect(network.status).toBe('PENDING');
    expect(network.lastError).toContain('timeout');
  });

  it('caps the delay at one hour', () => {
    const update = decideJobUpdate({ status: 500, body: null }, 11, NOW);
    expect(update.nextAttemptAt!.getTime() - NOW.getTime()).toBe(3_600_000);
  });

  it('waits Retry-After seconds on 429', () => {
    const update = decideJobUpdate(
      { status: 429, body: null, retryAfterSeconds: 30 },
      1,
      NOW,
    );
    expect(update.status).toBe('PENDING');
    expect(update.nextAttemptAt!.getTime() - NOW.getTime()).toBe(30_000);
  });

  it('gives up after the last attempt', () => {
    const update = decideJobUpdate(
      { status: 500, body: null },
      MAX_ATTEMPTS,
      NOW,
    );
    expect(update.status).toBe('EXCEPTION');
    expect(update.lastError).toContain(`after ${MAX_ATTEMPTS} attempts`);
  });
});

describe('readSalvageOsOrderConfig', () => {
  it('needs seller ids and a valid start date', () => {
    expect(readSalvageOsOrderConfig({})).toBeNull();
    expect(
      readSalvageOsOrderConfig({
        SALVAGEOS_SELLER_IDS: 's1',
        SALVAGEOS_ORDERS_SINCE: 'not a date',
      }),
    ).toBeNull();
    expect(
      readSalvageOsOrderConfig({
        SALVAGEOS_SELLER_IDS: ' s1, s2 ,',
        SALVAGEOS_ORDERS_SINCE: '2026-12-20T00:00:00Z',
      }),
    ).toEqual({
      sellerIds: ['s1', 's2'],
      since: new Date('2026-12-20T00:00:00Z'),
    });
  });
});

describe('SalvageOsOrderSender', () => {
  const config = { sellerIds: ['seller-1'], since: new Date('2026-12-20') };

  function setup() {
    const prisma = {
      sellerOrder: { findMany: jest.fn(), findUnique: jest.fn() },
      salvageOsOrderJob: {
        findMany: jest.fn(),
        createMany: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    const client = { createOrder: jest.fn() };
    const sender = new SalvageOsOrderSender(prisma as never, client as never);
    return { sender, prisma, client };
  }

  it('queues only paid, processing orders of the configured sellers since the start date', async () => {
    const { sender, prisma } = setup();
    prisma.sellerOrder.findMany.mockResolvedValue([
      { id: 'so-1' },
      { id: 'so-2' },
    ]);
    prisma.salvageOsOrderJob.findMany.mockResolvedValue([
      { sellerOrderId: 'so-1' },
    ]);
    prisma.salvageOsOrderJob.createMany.mockResolvedValue({ count: 1 });

    expect(await sender.enqueueEligible(config)).toBe(1);
    expect(prisma.sellerOrder.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          sellerId: { in: ['seller-1'] },
          status: 'PROCESSING',
          createdAt: { gte: config.since },
          parentOrder: { status: 'PAID' },
        },
      }),
    );
    expect(prisma.salvageOsOrderJob.createMany).toHaveBeenCalledWith({
      data: [{ sellerOrderId: 'so-2' }],
      skipDuplicates: true,
    });
  });

  it('records a payload problem as an exception without calling SalvageOS', async () => {
    const { sender, prisma, client } = setup();
    prisma.salvageOsOrderJob.findMany.mockResolvedValue([
      { id: 'job-1', sellerOrderId: 'so-1', attempts: 0 },
    ]);
    prisma.sellerOrder.findUnique.mockResolvedValue({
      id: 'so-1',
      status: 'PROCESSING',
      subTotal: 10,
      discountTotal: 0,
      shippingTotal: 0,
      parentOrder: {
        status: 'PAID',
        orderNumber: '1',
        currency: 'AED',
        updatedAt: new Date(),
        paymentIntent: null,
        shippingAddress: { name: 'A', line1: 'B', city: 'C', country: 'Oman' },
      },
      items: [
        {
          id: 'i1',
          quantity: 1,
          unitPrice: 10,
          lineSnapshot: null,
          sellerOffer: { id: 'o1', sellerSku: 'A1', canonicalPart: null },
        },
      ],
    });

    const result = await sender.sendDue();

    expect(client.createOrder).not.toHaveBeenCalled();
    expect(result).toEqual({ sent: 0, retrying: 0, exceptions: 1, skipped: 0 });
    expect(prisma.salvageOsOrderJob.update).toHaveBeenCalledWith({
      where: { id: 'job-1' },
      data: expect.objectContaining({
        status: 'EXCEPTION',
        lastError: 'Postal code is missing (SalvageOS requires one)',
      }),
    });
  });

  it('does not send a seller order that is no longer processing', async () => {
    const { sender, prisma, client } = setup();
    prisma.salvageOsOrderJob.findMany.mockResolvedValue([
      { id: 'job-1', sellerOrderId: 'so-1', attempts: 0 },
    ]);
    prisma.sellerOrder.findUnique.mockResolvedValue({
      id: 'so-1',
      status: 'CANCELLED',
      parentOrder: { status: 'CANCELLED' },
    });

    await sender.sendDue();

    expect(client.createOrder).not.toHaveBeenCalled();
    expect(prisma.salvageOsOrderJob.update).toHaveBeenCalledWith({
      where: { id: 'job-1' },
      data: expect.objectContaining({ status: 'SKIPPED' }),
    });
  });

  it('skips a seller order whose order was refunded before sending', async () => {
    const { sender, prisma, client } = setup();
    prisma.salvageOsOrderJob.findMany.mockResolvedValue([
      { id: 'job-1', sellerOrderId: 'so-1', attempts: 0 },
    ]);
    prisma.sellerOrder.findUnique.mockResolvedValue({
      id: 'so-1',
      status: 'PROCESSING',
      parentOrder: { status: 'REFUNDED' },
    });

    expect((await sender.sendDue()).skipped).toBe(1);
    expect(client.createOrder).not.toHaveBeenCalled();
  });

  it('skips a job another runner already claimed', async () => {
    const { sender, prisma, client } = setup();
    prisma.salvageOsOrderJob.findMany.mockResolvedValue([
      { id: 'job-1', sellerOrderId: 'so-1', attempts: 0 },
    ]);
    prisma.salvageOsOrderJob.updateMany.mockResolvedValue({ count: 0 });

    expect(await sender.sendDue()).toEqual({
      sent: 0,
      retrying: 0,
      exceptions: 0,
      skipped: 0,
    });
    expect(prisma.sellerOrder.findUnique).not.toHaveBeenCalled();
    expect(client.createOrder).not.toHaveBeenCalled();
  });
});

describe('decideCancelUpdate', () => {
  it('marks 200 as cancelled', () => {
    expect(decideCancelUpdate({ status: 200, body: {} }, 1, NOW)).toEqual({
      cancelStatus: 'DONE',
      cancelError: null,
      cancelledAt: NOW,
    });
  });

  it('marks 409 as refused because SalvageOS already shipped it', () => {
    const update = decideCancelUpdate({ status: 409, body: {} }, 1, NOW);
    expect(update.cancelStatus).toBe('REFUSED');
    expect(update.cancelError).toContain('arrange a return');
  });

  it('fails on 404 and retries on 5xx, then gives up', () => {
    expect(
      decideCancelUpdate({ status: 404, body: {} }, 1, NOW).cancelStatus,
    ).toBe('FAILED');
    const retry = decideCancelUpdate({ status: 502, body: null }, 2, NOW);
    expect(retry.cancelStatus).toBe('PENDING');
    expect(retry.cancelNextAttemptAt!.getTime() - NOW.getTime()).toBe(120_000);
    expect(
      decideCancelUpdate({ status: 502, body: null }, MAX_ATTEMPTS, NOW)
        .cancelStatus,
    ).toBe('FAILED');
  });
});

describe('SalvageOsOrderSender cancellations', () => {
  const config = { sellerIds: ['seller-1'], since: new Date('2026-12-20') };

  function setup() {
    const prisma = {
      sellerOrder: { findMany: jest.fn() },
      salvageOsOrderJob: {
        findMany: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    const client = { cancelOrder: jest.fn() };
    const sender = new SalvageOsOrderSender(prisma as never, client as never);
    return { sender, prisma, client };
  }

  it('flags sent jobs whose seller order or order was cancelled or refunded', async () => {
    const { sender, prisma } = setup();
    prisma.sellerOrder.findMany.mockResolvedValue([
      { id: 'so-1' },
      { id: 'so-2' },
    ]);
    prisma.salvageOsOrderJob.updateMany.mockResolvedValue({ count: 2 });

    expect(await sender.markCancellations(config)).toBe(2);

    const query = prisma.sellerOrder.findMany.mock.calls[0][0] as {
      where: { OR: unknown[] };
    };
    expect(query.where.OR).toEqual([
      { status: 'CANCELLED' },
      {
        status: { in: ['AWAITING_PAYMENT', 'PROCESSING'] },
        parentOrder: { status: { in: ['CANCELLED', 'REFUNDED'] } },
      },
    ]);
    expect(prisma.salvageOsOrderJob.updateMany).toHaveBeenCalledWith({
      where: {
        sellerOrderId: { in: ['so-1', 'so-2'] },
        status: 'SENT',
        cancelStatus: null,
      },
      data: { cancelStatus: 'PENDING', cancelNextAttemptAt: expect.any(Date) },
    });
  });

  it('cancels in SalvageOS and records the result', async () => {
    const { sender, prisma, client } = setup();
    prisma.salvageOsOrderJob.findMany.mockResolvedValue([
      { id: 'job-1', sellerOrderId: 'so-1', cancelAttempts: 0 },
      { id: 'job-2', sellerOrderId: 'so-2', cancelAttempts: 0 },
    ]);
    client.cancelOrder
      .mockResolvedValueOnce({ status: 200, body: {} })
      .mockResolvedValueOnce({ status: 409, body: {} });

    expect(await sender.sendCancellations()).toEqual({
      cancelled: 1,
      refused: 1,
      failed: 0,
      retrying: 0,
    });
    expect(client.cancelOrder.mock.calls).toEqual([['so-1'], ['so-2']]);
  });
});

describe('SalvageOsOrderSender with Omni Core as the target', () => {
  const config = { sellerIds: ['seller-1'], since: new Date('2026-12-20') };
  const before = process.env.SALVAGEOS_ORDERS_TARGET;
  beforeEach(() => {
    process.env.SALVAGEOS_ORDERS_TARGET = 'omnicore';
  });
  afterEach(() => {
    if (before === undefined) delete process.env.SALVAGEOS_ORDERS_TARGET;
    else process.env.SALVAGEOS_ORDERS_TARGET = before;
  });

  function codOrder(paymentStatus = 'PENDING') {
    return {
      id: 'so-1',
      sellerId: 'seller-1',
      status: 'PROCESSING',
      subTotal: 10,
      discountTotal: 0,
      shippingTotal: 0,
      parentOrder: {
        status: 'PENDING_PAYMENT',
        orderNumber: '1',
        currency: 'AED',
        updatedAt: new Date(),
        paymentIntent: {
          provider: 'cod',
          status: paymentStatus,
          updatedAt: new Date(),
        },
        // No postal code: normal for a UAE address.
        shippingAddress: { name: 'A', line1: 'B', city: 'C', country: 'Oman' },
      },
      items: [
        {
          id: 'i1',
          quantity: 1,
          unitPrice: 10,
          lineSnapshot: null,
          sellerOffer: { id: 'o1', sellerSku: 'A1', canonicalPart: null },
        },
      ],
    };
  }

  function setup(order: unknown) {
    const prisma = {
      sellerOrder: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(order),
      },
      salvageOsOrderJob: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { id: 'job-1', sellerOrderId: 'so-1', attempts: 0 },
          ]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    const client = {
      createOrder: jest.fn().mockResolvedValue({
        status: 201,
        body: { data: { internalId: 'omni-1' } },
      }),
    };
    const sender = new SalvageOsOrderSender(prisma as never, client as never);
    return { sender, prisma, client };
  }

  it('reads the target, and falls back to SalvageOS', () => {
    expect(readOrderTarget({ SALVAGEOS_ORDERS_TARGET: ' OmniCore ' })).toBe(
      'omnicore',
    );
    expect(readOrderTarget({})).toBe('salvageos');
    expect(readOrderTarget({ SALVAGEOS_ORDERS_TARGET: 'typo' })).toBe(
      'salvageos',
    );
  });

  it('queues paid orders and confirmed cash-on-delivery orders', async () => {
    const { sender, prisma } = setup(null);
    await sender.enqueueEligible(config);
    expect(prisma.sellerOrder.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: 'PROCESSING',
          parentOrder: {
            OR: [
              { status: 'PAID' },
              {
                status: 'PENDING_PAYMENT',
                paymentIntent: { provider: 'cod', status: 'PENDING' },
              },
            ],
          },
        }),
      }),
    );
  });

  it('sends a cash-on-delivery order that has no postal code', async () => {
    const { sender, client } = setup(codOrder());
    expect((await sender.sendDue()).sent).toBe(1);
    expect(client.createOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: 'so-1',
        sellerId: 'seller-1',
        paymentMethod: 'cod',
        items: [expect.objectContaining({ sku: 'A1', quantity: 1 })],
      }),
    );
  });

  it('skips a cash-on-delivery order whose payment was closed', async () => {
    const { sender, client } = setup(codOrder('FAILED'));
    expect((await sender.sendDue()).skipped).toBe(1);
    expect(client.createOrder).not.toHaveBeenCalled();
  });

  it('never sends a cash-on-delivery order to SalvageOS', async () => {
    process.env.SALVAGEOS_ORDERS_TARGET = 'salvageos';
    const { sender, client } = setup(codOrder());
    expect((await sender.sendDue()).skipped).toBe(1);
    expect(client.createOrder).not.toHaveBeenCalled();
  });
});
