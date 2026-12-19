import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { SellerOrderStatus } from '@prisma/client';
import { PrismaService } from '../../prisma.service';
import { AuditService } from '../audit/audit.service';
import { OrderNotificationService } from './order-notification.service';
import { OrderStatusService } from './order-status.service';

export type SellerOrderFulfillmentChange = {
  status?: SellerOrderStatus;
  /** undefined = leave as is; empty string or null = clear. */
  trackingNumber?: string | null;
  carrier?: string | null;
  trackingUrl?: string | null;
};

export type FulfillmentActor = { type: string; id?: string };

/**
 * The one place a seller order's delivery status and tracking change.
 * Used by the admin fulfilment screen and by the SalvageOS event processor,
 * so both follow the same transition rules, audit trail and buyer notices.
 */
@Injectable()
export class SellerOrderFulfillmentService {
  private readonly logger = new Logger(SellerOrderFulfillmentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly orderStatus: OrderStatusService,
    private readonly orderNotifications: OrderNotificationService,
    private readonly audit: AuditService,
  ) {}

  async update(
    sellerOrderId: string,
    change: SellerOrderFulfillmentChange,
    actor: FulfillmentActor,
  ) {
    const current = await this.prisma.sellerOrder.findUniqueOrThrow({
      where: { id: sellerOrderId },
      select: {
        status: true,
        trackingNumber: true,
        carrier: true,
        trackingUrl: true,
      },
    });

    if (change.status) {
      this.orderStatus.assertSellerOrderTransition(
        current.status,
        change.status,
      );
    }

    const trackingNumber = normalise(change.trackingNumber);
    const carrier = normalise(change.carrier);
    const trackingUrl = normalise(change.trackingUrl);
    const statusChanged =
      change.status !== undefined && current.status !== change.status;
    const shipmentChanged =
      (trackingNumber !== undefined &&
        trackingNumber !== current.trackingNumber) ||
      (carrier !== undefined && carrier !== current.carrier) ||
      (trackingUrl !== undefined && trackingUrl !== current.trackingUrl);

    const updated = await this.prisma.sellerOrder.updateMany({
      where: {
        id: sellerOrderId,
        ...(change.status ? { status: current.status } : {}),
      },
      data: {
        status: change.status,
        trackingNumber,
        carrier,
        trackingUrl,
      },
    });
    if (updated.count !== 1) {
      throw new ConflictException(
        'This seller order changed while you were editing it. Refresh and try again.',
      );
    }

    const sellerOrder = await this.prisma.sellerOrder.findUniqueOrThrow({
      where: { id: sellerOrderId },
      include: {
        seller: true,
        parentOrder: {
          include: { customer: { select: { email: true } } },
        },
        items: {
          include: { sellerOffer: { include: { canonicalPart: true } } },
        },
      },
    });

    if (statusChanged) {
      await this.audit.record({
        action: 'SELLER_ORDER_STATUS_CHANGED',
        entityType: 'SellerOrder',
        entityId: sellerOrderId,
        actorType: actor.type,
        actorId: actor.id,
        originalValue: { status: current.status },
        normalizedValue: { status: change.status },
        metadata: {
          trackingNumber: change.trackingNumber,
          carrier: change.carrier,
          trackingUrl: change.trackingUrl,
        },
      });
    }

    if (statusChanged || shipmentChanged) {
      void this.orderNotifications
        .notifyOrderUpdated(sellerOrder.parentOrderId, {
          type: 'SELLER_ORDER_UPDATED',
          previousStatus: current.status,
          status: sellerOrder.status,
          sellerOrderId,
          trackingNumber: sellerOrder.trackingNumber,
          trackingUrl: sellerOrder.trackingUrl,
          carrier: sellerOrder.carrier,
        })
        .catch((err) =>
          this.logger.error(`Seller order notification failed: ${err}`),
        );
    }

    return sellerOrder;
  }
}

function normalise(
  value: string | null | undefined,
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  return value.trim() || null;
}
