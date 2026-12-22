import { BadRequestException, Logger } from '@nestjs/common';
import { OrderStatus, PaymentStatus, SellerOrderStatus } from '@prisma/client';
import {
  BROWSE_REFRESH_JOB_OPTIONS,
  BROWSE_REFRESH_PARTS_JOB,
} from '../search/browse-refresh-queue.util';
import { CARD_STOCK_TAKEN_FROM } from './card-stock-cutover.util';
import { OperationsController } from './operations.controller';

/**
 * cancelOrder and markCodRefused run on a controller built without its constructor, because
 * the constructor opens a Redis connection. Only the collaborators they reach are supplied.
 * The mocks do not evaluate where clauses, so a guard inside one is asserted by its call
 * arguments, not by its effect on the database.
 */

const AFTER_CUTOVER = new Date('2026-09-01T00:00:00Z');
const BEFORE_CUTOVER = new Date('2026-06-01T00:00:00Z');
const ADMIN = { role: 'ADMIN', userId: 'admin-1' };

type StockRow = { id: string; quantitySource: 'FEED' | 'SALVAGEOS' };

type OrderItemRow = {
  sellerOrderId: string;
  sellerOfferId: string;
  quantity: number;
  sellerOffer: { canonicalPartId: string };
};

type Scenario = {
  createdAt?: Date;
  orderStatus?: OrderStatus;
  paymentStatus?: PaymentStatus;
  provider?: string;
  sellerOrders?: Array<{ id: string; status: SellerOrderStatus }>;
  /** Orders the cancel moves to CANCELLED: 0 when a concurrent cancel got there first. */
  moved?: number;
  items?: OrderItemRow[];
  stockRows?: Record<string, StockRow[]>;
  /** SalvageOS order jobs by seller order. SENT means SalvageOS accepted the order. */
  salvageOsJobs?: Array<{ sellerOrderId: string; status: string }>;
};

const PROCESSING = [{ id: 'so-1', status: SellerOrderStatus.PROCESSING }];

function item(
  sellerOfferId: string,
  quantity: number,
  canonicalPartId: string,
  sellerOrderId = 'so-1',
): OrderItemRow {
  return {
    sellerOrderId,
    sellerOfferId,
    quantity,
    sellerOffer: { canonicalPartId },
  };
}

function stock(
  id: string,
  quantitySource: StockRow['quantitySource'] = 'FEED',
): StockRow {
  return { id, quantitySource };
}

type Api = {
  cancelOrder(orderId: string, user: unknown): Promise<Record<string, unknown>>;
  markCodRefused(
    orderId: string,
    body: { reason?: string },
    user: unknown,
  ): Promise<Record<string, unknown>>;
};

function build(scenario: Scenario = {}) {
  const sellerOrders = scenario.sellerOrders ?? PROCESSING;
  const order = {
    id: 'order-1',
    status: scenario.orderStatus ?? OrderStatus.PAID,
    createdAt: scenario.createdAt ?? AFTER_CUTOVER,
    sellerOrders,
    paymentIntent: {
      id: 'pi-1',
      provider: scenario.provider ?? 'stripe',
      status: scenario.paymentStatus ?? PaymentStatus.SUCCEEDED,
    },
  };
  // Counts the seller orders a status filter matches, as the database would.
  const matching = (where: { status?: unknown }) =>
    sellerOrders.filter((sellerOrder) => {
      const status = where.status;
      if (typeof status === 'string') return sellerOrder.status === status;
      return (status as { in: SellerOrderStatus[] }).in.includes(
        sellerOrder.status,
      );
    }).length;
  const cancelled = { ...order, status: OrderStatus.CANCELLED };
  const tx = {
    order: {
      updateMany: jest.fn().mockResolvedValue({ count: scenario.moved ?? 1 }),
      findUniqueOrThrow: jest.fn().mockResolvedValue(cancelled),
      update: jest.fn().mockResolvedValue(cancelled),
    },
    sellerOrder: {
      updateMany: jest.fn(({ where }: { where: { status?: unknown } }) =>
        Promise.resolve({ count: matching(where) }),
      ),
    },
    orderItem: { findMany: jest.fn().mockResolvedValue(scenario.items ?? []) },
    salvageOsOrderJob: {
      findMany: jest.fn(
        ({
          where,
        }: {
          where: { sellerOrderId: { in: string[] }; status: string };
        }) =>
          Promise.resolve(
            (scenario.salvageOsJobs ?? []).filter(
              (job) =>
                where.sellerOrderId.in.includes(job.sellerOrderId) &&
                job.status === where.status,
            ),
          ),
      ),
    },
    inventory: {
      findFirst: jest.fn(({ where }: { where: { offerId: string } }) =>
        Promise.resolve((scenario.stockRows?.[where.offerId] ?? [])[0] ?? null),
      ),
      update: jest.fn().mockResolvedValue({}),
    },
    paymentIntent: { update: jest.fn().mockResolvedValue({}) },
    paymentAttempt: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
  };
  const prisma = {
    order: { findUniqueOrThrow: jest.fn().mockResolvedValue(order) },
    $transaction: jest.fn((callback: (client: typeof tx) => Promise<unknown>) =>
      callback(tx),
    ),
  };
  const queue = { add: jest.fn().mockResolvedValue({}) };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const notifyOrderUpdated = jest.fn().mockResolvedValue(undefined);
  const logger = new Logger('test');
  const refundPayment = jest.fn().mockResolvedValue(undefined);
  const controller = Object.create(
    OperationsController.prototype,
  ) as unknown as Record<string, unknown>;
  Object.assign(controller, {
    prisma,
    ingestionQueue: queue,
    audit,
    orderNotifications: { notifyOrderUpdated },
    logger,
    refundPayment,
    requireOpenCodOrder: jest.fn().mockResolvedValue(order),
  });
  const api = controller as unknown as Api;
  return {
    cancel: () => api.cancelOrder('order-1', ADMIN),
    refuse: () => api.markCodRefused('order-1', {}, ADMIN),
    tx,
    prisma,
    queue,
    audit,
    notifyOrderUpdated,
    logger,
    refundPayment,
  };
}

describe('OperationsController cancel and refusal restock', () => {
  it('puts the units of every item back on a card-paid order and queues the rebuild of their parts', async () => {
    const { cancel, tx, queue, refundPayment } = build({
      items: [item('o-1', 2, 'p-1'), item('o-2', 1, 'p-2')],
      stockRows: { 'o-1': [stock('inv-1')], 'o-2': [stock('inv-2')] },
    });

    const result = await cancel();

    expect(refundPayment).toHaveBeenCalledTimes(1);
    expect(tx.inventory.update).toHaveBeenCalledWith({
      where: { id: 'inv-1' },
      data: { quantity: { increment: 2 } },
    });
    expect(tx.inventory.update).toHaveBeenCalledWith({
      where: { id: 'inv-2' },
      data: { quantity: { increment: 1 } },
    });
    expect(queue.add).toHaveBeenCalledWith(
      BROWSE_REFRESH_PARTS_JOB,
      { partIds: ['p-1', 'p-2'] },
      BROWSE_REFRESH_JOB_OPTIONS,
    );
    expect(result).toMatchObject({
      refunded: true,
      status: OrderStatus.CANCELLED,
    });
  });

  it('reads only the items of seller orders that have not shipped', async () => {
    const { cancel, tx } = build({
      items: [item('o-1', 2, 'p-1')],
      stockRows: { 'o-1': [stock('inv-1')] },
    });

    await cancel();

    expect(tx.orderItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          sellerOrder: {
            parentOrderId: 'order-1',
            status: {
              notIn: [SellerOrderStatus.SHIPPED, SellerOrderStatus.DELIVERED],
            },
          },
        },
      }),
    );
  });

  it('leaves the units of a seller order SalvageOS accepted to SalvageOS, and restocks the rest', async () => {
    const { cancel, tx, queue } = build({
      sellerOrders: [
        { id: 'so-1', status: SellerOrderStatus.PROCESSING },
        { id: 'so-2', status: SellerOrderStatus.PROCESSING },
      ],
      items: [item('o-1', 2, 'p-1', 'so-1'), item('o-2', 1, 'p-2', 'so-2')],
      salvageOsJobs: [{ sellerOrderId: 'so-1', status: 'SENT' }],
      stockRows: { 'o-1': [stock('inv-1')], 'o-2': [stock('inv-2')] },
    });

    await cancel();

    expect(tx.salvageOsOrderJob.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { sellerOrderId: { in: ['so-1', 'so-2'] }, status: 'SENT' },
      }),
    );
    expect(tx.inventory.update).toHaveBeenCalledTimes(1);
    expect(tx.inventory.update).toHaveBeenCalledWith({
      where: { id: 'inv-2' },
      data: { quantity: { increment: 1 } },
    });
    expect(queue.add).toHaveBeenCalledWith(
      BROWSE_REFRESH_PARTS_JOB,
      { partIds: ['p-2'] },
      BROWSE_REFRESH_JOB_OPTIONS,
    );
  });

  it('restocks an accepted order when Omni Core is the target, which releases nothing', async () => {
    const before = process.env.SALVAGEOS_ORDERS_TARGET;
    process.env.SALVAGEOS_ORDERS_TARGET = 'omnicore';
    try {
      const { cancel, tx } = build({
        items: [item('o-1', 2, 'p-1')],
        salvageOsJobs: [{ sellerOrderId: 'so-1', status: 'SENT' }],
        stockRows: { 'o-1': [stock('inv-1')] },
      });

      await cancel();

      expect(tx.inventory.update).toHaveBeenCalledWith({
        where: { id: 'inv-1' },
        data: { quantity: { increment: 2 } },
      });
    } finally {
      if (before === undefined) delete process.env.SALVAGEOS_ORDERS_TARGET;
      else process.env.SALVAGEOS_ORDERS_TARGET = before;
    }
  });

  it('restocks the units of a SalvageOS offer whose order SalvageOS never accepted', async () => {
    const { cancel, tx, queue } = build({
      items: [item('o-1', 2, 'p-1')],
      salvageOsJobs: [{ sellerOrderId: 'so-1', status: 'EXCEPTION' }],
      stockRows: { 'o-1': [stock('inv-1', 'FEED')] },
    });

    await cancel();

    expect(tx.inventory.update).toHaveBeenCalledWith({
      where: { id: 'inv-1' },
      data: { quantity: { increment: 2 } },
    });
    expect(queue.add).toHaveBeenCalledWith(
      BROWSE_REFRESH_PARTS_JOB,
      { partIds: ['p-1'] },
      BROWSE_REFRESH_JOB_OPTIONS,
    );
  });

  it('restocks a SalvageOS-owned stock row when SalvageOS never accepted the order', async () => {
    const { cancel, tx } = build({
      items: [item('o-1', 2, 'p-1')],
      stockRows: { 'o-1': [stock('inv-1', 'SALVAGEOS')] },
    });

    await cancel();

    expect(tx.inventory.update).toHaveBeenCalledWith({
      where: { id: 'inv-1' },
      data: { quantity: { increment: 2 } },
    });
  });

  it('leaves an accepted order alone whatever its stock row says', async () => {
    const { cancel, tx, queue } = build({
      items: [item('o-1', 2, 'p-1')],
      salvageOsJobs: [{ sellerOrderId: 'so-1', status: 'SENT' }],
      stockRows: { 'o-1': [stock('inv-1', 'SALVAGEOS')] },
    });

    await cancel();

    expect(tx.inventory.update).not.toHaveBeenCalled();
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('queues each part once when two offers of the order belong to it', async () => {
    const { cancel, tx, queue } = build({
      items: [item('o-1', 1, 'p-1'), item('o-4', 3, 'p-1')],
      stockRows: { 'o-1': [stock('inv-1')], 'o-4': [stock('inv-4')] },
    });

    await cancel();

    expect(tx.inventory.update).toHaveBeenCalledTimes(2);
    expect(queue.add).toHaveBeenCalledTimes(1);
    expect(queue.add).toHaveBeenCalledWith(
      BROWSE_REFRESH_PARTS_JOB,
      { partIds: ['p-1'] },
      BROWSE_REFRESH_JOB_OPTIONS,
    );
  });

  it('still puts the units back when every seller order was cancelled before the admin cancelled the order', async () => {
    // Settlement took the stock of every item, so the cancel releases all of them, even
    // when no seller order is still processing.
    const { cancel, tx } = build({
      sellerOrders: [{ id: 'so-1', status: SellerOrderStatus.CANCELLED }],
      items: [item('o-1', 2, 'p-1')],
      stockRows: { 'o-1': [stock('inv-1')] },
    });

    await cancel();

    expect(tx.inventory.update).toHaveBeenCalledWith({
      where: { id: 'inv-1' },
      data: { quantity: { increment: 2 } },
    });
  });

  it('restocks nothing when the payment never succeeded', async () => {
    const { cancel, tx, queue, refundPayment } = build({
      paymentStatus: PaymentStatus.PENDING,
      sellerOrders: [
        { id: 'so-1', status: SellerOrderStatus.AWAITING_PAYMENT },
      ],
      items: [item('o-1', 2, 'p-1')],
      stockRows: { 'o-1': [stock('inv-1')] },
    });

    await cancel();

    expect(refundPayment).not.toHaveBeenCalled();
    expect(tx.inventory.update).not.toHaveBeenCalled();
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('restocks nothing in a cancel that another cancel of the same order has already completed', async () => {
    // The read saw the order open, but the guarded update finds it already cancelled.
    const { cancel, tx, queue } = build({
      moved: 0,
      items: [item('o-1', 2, 'p-1')],
      stockRows: { 'o-1': [stock('inv-1')] },
    });

    await cancel();

    expect(tx.order.updateMany).toHaveBeenCalledWith({
      where: { id: 'order-1', status: { not: OrderStatus.CANCELLED } },
      data: { status: OrderStatus.CANCELLED },
    });
    expect(tx.inventory.update).not.toHaveBeenCalled();
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('refunds an order created before card payments took their stock, does not restock it, and logs why', async () => {
    const { cancel, tx, queue, logger, refundPayment } = build({
      createdAt: BEFORE_CUTOVER,
      items: [item('o-1', 2, 'p-1')],
      stockRows: { 'o-1': [stock('inv-1')] },
    });
    const warn = jest.spyOn(logger, 'warn');

    await cancel();

    expect(refundPayment).toHaveBeenCalledTimes(1);
    expect(tx.inventory.update).not.toHaveBeenCalled();
    expect(queue.add).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('created before card payments took their stock'),
    );
  });

  it('restocks an order created exactly at the cutover', async () => {
    const { cancel, tx } = build({
      createdAt: CARD_STOCK_TAKEN_FROM,
      items: [item('o-1', 2, 'p-1')],
      stockRows: { 'o-1': [stock('inv-1')] },
    });

    await cancel();

    expect(tx.inventory.update).toHaveBeenCalledWith({
      where: { id: 'inv-1' },
      data: { quantity: { increment: 2 } },
    });
  });

  it('restocks without refunding again when an earlier attempt already refunded the payment', async () => {
    // An earlier cancel refunded the payment, then its transaction failed. The retry must
    // still put the units back, and must not ask the provider to refund a second time.
    const { cancel, tx, queue, refundPayment } = build({
      paymentStatus: PaymentStatus.REFUNDED,
      items: [item('o-1', 2, 'p-1')],
      stockRows: { 'o-1': [stock('inv-1')] },
    });

    await cancel();

    expect(refundPayment).not.toHaveBeenCalled();
    expect(tx.inventory.update).toHaveBeenCalledWith({
      where: { id: 'inv-1' },
      data: { quantity: { increment: 2 } },
    });
    expect(queue.add).toHaveBeenCalledWith(
      BROWSE_REFRESH_PARTS_JOB,
      { partIds: ['p-1'] },
      BROWSE_REFRESH_JOB_OPTIONS,
    );
  });

  it('logs a failed browse queue after the cancel, and the cancel still stands', async () => {
    const { cancel, queue, logger } = build({
      items: [item('o-1', 2, 'p-1')],
      stockRows: { 'o-1': [stock('inv-1')] },
    });
    queue.add.mockRejectedValueOnce(new Error('redis down'));
    const error = jest
      .spyOn(logger, 'error')
      .mockImplementation(() => undefined);

    const result = await cancel();

    expect(result).toMatchObject({
      refunded: true,
      status: OrderStatus.CANCELLED,
    });
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('order cancellation'),
    );
  });

  it('skips an item whose offer has no stock row, with a warning, and restocks the rest', async () => {
    const { cancel, tx, queue, logger } = build({
      items: [item('o-1', 2, 'p-1'), item('o-2', 1, 'p-2')],
      stockRows: { 'o-2': [stock('inv-2')] },
    });
    const warn = jest.spyOn(logger, 'warn');

    const result = await cancel();

    expect(result).toMatchObject({ refunded: true });
    expect(tx.inventory.update).toHaveBeenCalledTimes(1);
    expect(tx.inventory.update).toHaveBeenCalledWith({
      where: { id: 'inv-2' },
      data: { quantity: { increment: 1 } },
    });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('No inventory row to restock offer o-1'),
    );
    expect(queue.add).toHaveBeenCalledWith(
      BROWSE_REFRESH_PARTS_JOB,
      { partIds: ['p-2'] },
      BROWSE_REFRESH_JOB_OPTIONS,
    );
  });

  it('moves the processing and awaiting seller orders to CANCELLED inside the transaction', async () => {
    const { cancel, tx } = build({ items: [] });

    await cancel();

    expect(tx.sellerOrder.updateMany).toHaveBeenCalledWith({
      where: {
        parentOrderId: 'order-1',
        status: SellerOrderStatus.PROCESSING,
      },
      data: { status: SellerOrderStatus.CANCELLED },
    });
    expect(tx.sellerOrder.updateMany).toHaveBeenCalledWith({
      where: {
        parentOrderId: 'order-1',
        status: SellerOrderStatus.AWAITING_PAYMENT,
      },
      data: { status: SellerOrderStatus.CANCELLED },
    });
  });

  it('records the refund in the audit trail and tells the buyer the payment was refunded', async () => {
    const { cancel, audit, notifyOrderUpdated } = build({ items: [] });

    await cancel();

    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'ORDER_CANCELLED',
        metadata: { refunded: true },
      }),
    );
    expect(notifyOrderUpdated).toHaveBeenCalledWith(
      'order-1',
      expect.objectContaining({
        status: OrderStatus.CANCELLED,
        reason: 'Payment refunded',
      }),
    );
  });

  it('refuses an order a seller has shipped, before refunding or restocking anything', async () => {
    const { cancel, prisma, tx, refundPayment } = build({
      sellerOrders: [{ id: 'so-1', status: SellerOrderStatus.SHIPPED }],
      items: [item('o-1', 2, 'p-1')],
      stockRows: { 'o-1': [stock('inv-1')] },
    });

    await expect(cancel()).rejects.toBeInstanceOf(BadRequestException);
    expect(refundPayment).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.inventory.update).not.toHaveBeenCalled();
  });

  it('refuses an order a seller has delivered, before refunding or restocking anything', async () => {
    const { cancel, prisma, refundPayment } = build({
      sellerOrders: [{ id: 'so-1', status: SellerOrderStatus.DELIVERED }],
      items: [item('o-1', 2, 'p-1')],
      stockRows: { 'o-1': [stock('inv-1')] },
    });

    await expect(cancel()).rejects.toBeInstanceOf(BadRequestException);
    expect(refundPayment).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('refuses an order that has already been refunded, before anything else', async () => {
    const { cancel, prisma, refundPayment } = build({
      orderStatus: OrderStatus.REFUNDED,
    });

    await expect(cancel()).rejects.toBeInstanceOf(BadRequestException);
    expect(refundPayment).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('returns an order that is already cancelled, without a refund or a restock', async () => {
    const { cancel, prisma, refundPayment } = build({
      orderStatus: OrderStatus.CANCELLED,
    });

    const result = await cancel();

    expect(result).toMatchObject({ status: OrderStatus.CANCELLED });
    expect(refundPayment).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('restocks a cash-on-delivery cancellation and marks its payment failed as cancelled', async () => {
    const { cancel, tx, queue, refundPayment } = build({
      provider: 'cod',
      paymentStatus: PaymentStatus.PENDING,
      items: [item('o-1', 2, 'p-1')],
      stockRows: { 'o-1': [stock('inv-1')] },
    });

    await cancel();

    expect(refundPayment).not.toHaveBeenCalled();
    expect(tx.inventory.update).toHaveBeenCalledWith({
      where: { id: 'inv-1' },
      data: { quantity: { increment: 2 } },
    });
    expect(tx.paymentIntent.update).toHaveBeenCalledWith({
      where: { id: 'pi-1' },
      data: { status: PaymentStatus.FAILED },
    });
    expect(tx.paymentAttempt.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ failureCode: 'cod_cancelled' }),
      }),
    );
    expect(queue.add).toHaveBeenCalledWith(
      BROWSE_REFRESH_PARTS_JOB,
      { partIds: ['p-1'] },
      BROWSE_REFRESH_JOB_OPTIONS,
    );
  });

  it('restocks a cash-on-delivery refusal and queues the rebuild, marking the payment failed as refused', async () => {
    const { refuse, tx, queue } = build({
      provider: 'cod',
      paymentStatus: PaymentStatus.PENDING,
      items: [item('o-1', 2, 'p-1')],
      stockRows: { 'o-1': [stock('inv-1')] },
    });

    await refuse();

    expect(tx.inventory.update).toHaveBeenCalledWith({
      where: { id: 'inv-1' },
      data: { quantity: { increment: 2 } },
    });
    expect(tx.paymentAttempt.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ failureCode: 'cod_refused' }),
      }),
    );
    expect(queue.add).toHaveBeenCalledWith(
      BROWSE_REFRESH_PARTS_JOB,
      { partIds: ['p-1'] },
      BROWSE_REFRESH_JOB_OPTIONS,
    );
  });
});
