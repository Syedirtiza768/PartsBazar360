import { BadRequestException, ConflictException } from '@nestjs/common';
import { SellerOrderStatus } from '@prisma/client';
import { OrderStatusService } from './order-status.service';
import { SellerOrderFulfillmentService } from './seller-order-fulfillment.service';

function setup(
  current: {
    status: SellerOrderStatus;
    trackingNumber?: string | null;
    carrier?: string | null;
    trackingUrl?: string | null;
  },
  updatedCount = 1,
) {
  const stored = {
    trackingNumber: null,
    carrier: null,
    trackingUrl: null,
    ...current,
  };
  const prisma = {
    sellerOrder: {
      findUniqueOrThrow: jest
        .fn()
        .mockResolvedValueOnce(stored)
        .mockImplementation(() =>
          Promise.resolve({
            id: 'so-1',
            parentOrderId: 'order-1',
            ...stored,
            ...lastData,
          }),
        ),
      updateMany: jest
        .fn()
        .mockImplementation(({ data }: { data: Record<string, unknown> }) => {
          lastData = Object.fromEntries(
            Object.entries(data).filter(([, v]) => v !== undefined),
          );
          return Promise.resolve({ count: updatedCount });
        }),
    },
  };
  let lastData: Record<string, unknown> = {};
  const notifications = {
    notifyOrderUpdated: jest.fn().mockResolvedValue(undefined),
  };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const service = new SellerOrderFulfillmentService(
    prisma as never,
    new OrderStatusService(),
    notifications as never,
    audit as never,
  );
  return { service, prisma, notifications, audit };
}

const actor = { type: 'ADMIN', id: 'user-1' };

describe('SellerOrderFulfillmentService', () => {
  it('moves status forward, records an audit event and notifies the buyer', async () => {
    const { service, prisma, notifications, audit } = setup({
      status: SellerOrderStatus.PROCESSING,
    });
    const result = await service.update(
      'so-1',
      {
        status: SellerOrderStatus.SHIPPED,
        trackingNumber: ' 123 ',
        carrier: 'Aramex',
      },
      actor,
    );
    expect(prisma.sellerOrder.updateMany).toHaveBeenCalledWith({
      where: { id: 'so-1', status: SellerOrderStatus.PROCESSING },
      data: {
        status: SellerOrderStatus.SHIPPED,
        trackingNumber: '123',
        carrier: 'Aramex',
        trackingUrl: undefined,
      },
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'SELLER_ORDER_STATUS_CHANGED',
        actorType: 'ADMIN',
        actorId: 'user-1',
        originalValue: { status: SellerOrderStatus.PROCESSING },
        normalizedValue: { status: SellerOrderStatus.SHIPPED },
      }),
    );
    expect(notifications.notifyOrderUpdated).toHaveBeenCalledWith(
      'order-1',
      expect.objectContaining({
        type: 'SELLER_ORDER_UPDATED',
        previousStatus: SellerOrderStatus.PROCESSING,
        status: SellerOrderStatus.SHIPPED,
        trackingNumber: '123',
      }),
    );
    expect(result.status).toBe(SellerOrderStatus.SHIPPED);
  });

  it('refuses a transition the lifecycle does not allow', async () => {
    const { service, prisma } = setup({ status: SellerOrderStatus.PROCESSING });
    await expect(
      service.update('so-1', { status: SellerOrderStatus.DELIVERED }, actor),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.sellerOrder.updateMany).not.toHaveBeenCalled();
  });

  it('reports a conflict when the status changed underneath', async () => {
    const { service } = setup({ status: SellerOrderStatus.PROCESSING }, 0);
    await expect(
      service.update('so-1', { status: SellerOrderStatus.SHIPPED }, actor),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('notifies on a tracking-only change without an audit event', async () => {
    const { service, prisma, notifications, audit } = setup({
      status: SellerOrderStatus.SHIPPED,
      trackingNumber: 'old',
    });
    await service.update('so-1', { trackingNumber: 'new' }, actor);
    expect(prisma.sellerOrder.updateMany).toHaveBeenCalledWith({
      where: { id: 'so-1' },
      data: {
        status: undefined,
        trackingNumber: 'new',
        carrier: undefined,
        trackingUrl: undefined,
      },
    });
    expect(audit.record).not.toHaveBeenCalled();
    expect(notifications.notifyOrderUpdated).toHaveBeenCalledTimes(1);
  });

  it('sends nothing when nothing changed', async () => {
    const { service, notifications, audit } = setup({
      status: SellerOrderStatus.SHIPPED,
      trackingNumber: 'same',
    });
    await service.update('so-1', { trackingNumber: 'same' }, actor);
    expect(audit.record).not.toHaveBeenCalled();
    expect(notifications.notifyOrderUpdated).not.toHaveBeenCalled();
  });

  it('clears a tracking field given as an empty string', async () => {
    const { service, prisma } = setup({
      status: SellerOrderStatus.SHIPPED,
      trackingUrl: 'https://track.example/1',
    });
    await service.update('so-1', { trackingUrl: '  ' }, actor);
    expect(prisma.sellerOrder.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ trackingUrl: null }),
      }),
    );
  });
});
