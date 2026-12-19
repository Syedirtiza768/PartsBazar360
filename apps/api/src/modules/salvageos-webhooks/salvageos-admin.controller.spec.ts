import { BadRequestException, NotFoundException } from '@nestjs/common';
import { SalvageOsAdminController } from './salvageos-admin.controller';

const user = { userId: 'admin-1', role: 'ADMIN' } as never;

function setup() {
  const prisma = {
    salvageOsOrderJob: {
      findUnique: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    salvageOsWebhookEvent: {
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    sellerOrder: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const controller = new SalvageOsAdminController(
    prisma as never,
    audit as never,
  );
  return { controller, prisma, audit };
}

describe('SalvageOsAdminController', () => {
  const originalEnv = { ...process.env };
  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('reports which switches are on without returning secrets', async () => {
    process.env.SALVAGEOS_WEBHOOKS_ENABLED = 'true';
    process.env.SALVAGEOS_WEBHOOK_SECRET = 'top-secret';
    process.env.SALVAGEOS_API_KEY = 'secret-key';
    process.env.SALVAGEOS_API_URL = 'https://salvageos.example/api/v1';
    process.env.SALVAGEOS_SELLER_IDS = 'a, b';
    const { controller, prisma } = setup();
    prisma.salvageOsOrderJob.groupBy
      .mockResolvedValueOnce([{ status: 'SENT', _count: { _all: 3 } }])
      .mockResolvedValueOnce([
        { cancelStatus: 'REFUSED', _count: { _all: 1 } },
      ]);

    const summary = await controller.summary();

    expect(summary.switches).toEqual({
      webhooksEnabled: true,
      webhookSecretSet: true,
      ordersEnabled: false,
      apiConfigured: true,
      sellerCount: 2,
      ordersSince: null,
    });
    expect(summary.orderJobs).toEqual({ SENT: 3 });
    expect(summary.cancellations).toEqual({ REFUSED: 1 });
    expect(JSON.stringify(summary)).not.toContain('secret');
  });

  it('lists jobs that need attention with their order details', async () => {
    const { controller, prisma } = setup();
    prisma.salvageOsOrderJob.findMany.mockResolvedValue([
      {
        id: 'job-1',
        sellerOrderId: 'so-1',
        status: 'EXCEPTION',
        lastError: 'Postal code is missing',
      },
    ]);
    prisma.sellerOrder.findMany.mockResolvedValue([
      {
        id: 'so-1',
        status: 'PROCESSING',
        parentOrderId: 'order-1',
        seller: { name: 'Salvage Auto Parts' },
        parentOrder: { orderNumber: '1110', status: 'PAID' },
      },
    ]);

    const rows = await controller.orderJobs();

    expect(prisma.salvageOsOrderJob.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            { status: 'EXCEPTION' },
            { cancelStatus: { in: ['REFUSED', 'FAILED'] } },
          ],
        },
      }),
    );
    expect(rows[0]).toEqual(
      expect.objectContaining({
        orderId: 'order-1',
        orderNumber: '1110',
        sellerName: 'Salvage Auto Parts',
        lastError: 'Postal code is missing',
      }),
    );
  });

  it('requeues a held order and records who did it', async () => {
    const { controller, prisma, audit } = setup();
    prisma.salvageOsOrderJob.findUnique.mockResolvedValue({
      id: 'job-1',
      sellerOrderId: 'so-1',
      status: 'EXCEPTION',
      cancelStatus: null,
    });

    expect(await controller.retryOrderJob('job-1', user)).toEqual({
      retried: true,
    });
    expect(prisma.salvageOsOrderJob.updateMany).toHaveBeenCalledWith({
      where: { id: 'job-1', status: 'EXCEPTION' },
      data: { status: 'PENDING', attempts: 0, nextAttemptAt: expect.any(Date) },
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'SALVAGEOS_ORDER_RETRY',
        entityId: 'so-1',
        actorId: 'admin-1',
      }),
    );
  });

  it('requeues a failed cancel', async () => {
    const { controller, prisma } = setup();
    prisma.salvageOsOrderJob.findUnique.mockResolvedValue({
      id: 'job-1',
      sellerOrderId: 'so-1',
      status: 'SENT',
      cancelStatus: 'FAILED',
    });
    await controller.retryOrderJob('job-1', user);
    expect(prisma.salvageOsOrderJob.updateMany).toHaveBeenCalledWith({
      where: { id: 'job-1', cancelStatus: 'FAILED' },
      data: {
        cancelStatus: 'PENDING',
        cancelAttempts: 0,
        cancelNextAttemptAt: expect.any(Date),
      },
    });
  });

  it('refuses to retry a cancel SalvageOS refused because it shipped', async () => {
    const { controller, prisma } = setup();
    prisma.salvageOsOrderJob.findUnique.mockResolvedValue({
      id: 'job-1',
      status: 'SENT',
      cancelStatus: 'REFUSED',
    });
    await expect(
      controller.retryOrderJob('job-1', user),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses a job that does not need a retry, or does not exist', async () => {
    const { controller, prisma } = setup();
    prisma.salvageOsOrderJob.findUnique.mockResolvedValueOnce({
      id: 'job-1',
      status: 'SENT',
      cancelStatus: null,
    });
    await expect(
      controller.retryOrderJob('job-1', user),
    ).rejects.toBeInstanceOf(BadRequestException);
    prisma.salvageOsOrderJob.findUnique.mockResolvedValueOnce(null);
    await expect(controller.retryOrderJob('nope', user)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('retries only failed webhook events', async () => {
    const { controller, prisma } = setup();
    expect(await controller.retryEvent('evt-1', user)).toEqual({
      retried: true,
    });
    expect(prisma.salvageOsWebhookEvent.updateMany).toHaveBeenCalledWith({
      where: { id: 'evt-1', status: 'FAILED' },
      data: { status: 'RECEIVED', claimedAt: null, processedAt: null },
    });
    prisma.salvageOsWebhookEvent.updateMany.mockResolvedValue({ count: 0 });
    await expect(controller.retryEvent('evt-2', user)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('lists failed events with the seller order they refer to', async () => {
    const { controller, prisma } = setup();
    prisma.salvageOsWebhookEvent.findMany.mockResolvedValue([
      {
        id: 'e1',
        eventId: 'evt_1',
        eventType: 'order.cancelled',
        status: 'FAILED',
        payload: { data: { orderId: 'so-9' } },
        lastError: 'SalvageOS cancelled an order that is already SHIPPED',
        receivedAt: new Date(),
        processedAt: new Date(),
      },
    ]);
    const rows = await controller.events();
    expect(prisma.salvageOsWebhookEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: 'FAILED' } }),
    );
    expect(rows[0].sellerOrderId).toBe('so-9');
  });
});
