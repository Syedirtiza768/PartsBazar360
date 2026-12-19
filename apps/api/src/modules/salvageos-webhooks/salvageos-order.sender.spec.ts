import {
  MAX_ATTEMPTS,
  SalvageOsOrderSender,
  decideJobUpdate,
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
    expect(result).toEqual({ sent: 0, retrying: 0, exceptions: 1 });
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
    });

    await sender.sendDue();

    expect(client.createOrder).not.toHaveBeenCalled();
    expect(prisma.salvageOsOrderJob.update).toHaveBeenCalledWith({
      where: { id: 'job-1' },
      data: expect.objectContaining({ status: 'EXCEPTION' }),
    });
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
    });
    expect(prisma.sellerOrder.findUnique).not.toHaveBeenCalled();
    expect(client.createOrder).not.toHaveBeenCalled();
  });
});
