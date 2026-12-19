import { Injectable, Logger } from '@nestjs/common';
import { SellerOrderStatus } from '@prisma/client';
import { PrismaService } from '../../prisma.service';
import { SellerOrderFulfillmentService } from '../order/seller-order-fulfillment.service';

const ACTOR = { type: 'SYSTEM', id: 'salvageos' };

/** SalvageOS order event → the SellerOrder status it means. */
const EVENT_STATUS: Record<string, SellerOrderStatus> = {
  'order.allocated': SellerOrderStatus.PROCESSING,
  'order.picking': SellerOrderStatus.PROCESSING,
  'order.packed': SellerOrderStatus.PROCESSING,
  'order.shipped': SellerOrderStatus.SHIPPED,
  'order.delivered': SellerOrderStatus.DELIVERED,
  'order.cancelled': SellerOrderStatus.CANCELLED,
};

/** Forward path. CANCELLED is handled separately. */
const PATH: SellerOrderStatus[] = [
  SellerOrderStatus.AWAITING_PAYMENT,
  SellerOrderStatus.PROCESSING,
  SellerOrderStatus.SHIPPED,
  SellerOrderStatus.DELIVERED,
];

export type EventOutcome =
  | { result: 'applied'; steps: SellerOrderStatus[] }
  | { result: 'unchanged' }
  | { result: 'stale' }
  | { result: 'failed'; error: string };

type OrderEventData = {
  orderId?: unknown;
  carrier?: unknown;
  trackingNumber?: unknown;
};

/**
 * Applies stored SalvageOS order events to seller orders. SalvageOS's
 * `orderId` is our SellerOrder id. Events can arrive late or out of order:
 * - a later status than ours is applied, stepping through any skipped status;
 * - an earlier status is stale and ignored, except that `order.shipped` still
 *   fills in missing tracking;
 * - a cancel after shipping, or any change to a cancelled order, fails for
 *   operations to review.
 * `inventory.updated` events are left untouched until SKU mapping exists.
 */
@Injectable()
export class SalvageOsEventProcessor {
  private readonly logger = new Logger(SalvageOsEventProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly fulfillment: SellerOrderFulfillmentService,
  ) {}

  /** Processes up to `limit` received order events, oldest first. */
  async processPending(
    limit = 50,
  ): Promise<{ processed: number; failed: number }> {
    const events = await this.prisma.salvageOsWebhookEvent.findMany({
      where: { status: 'RECEIVED', eventType: { startsWith: 'order.' } },
      orderBy: { receivedAt: 'asc' },
      take: limit,
    });

    let processed = 0;
    let failed = 0;
    for (const event of events) {
      // Claim the row so a second runner cannot apply it twice.
      const claim = await this.prisma.salvageOsWebhookEvent.updateMany({
        where: { id: event.id, status: 'RECEIVED' },
        data: { status: 'PROCESSING', claimedAt: new Date() },
      });
      if (claim.count !== 1) continue;

      let outcome: EventOutcome;
      try {
        outcome = await this.apply(event.eventType, readData(event.payload));
      } catch (error) {
        outcome = {
          result: 'failed',
          error: (error as Error)?.message ?? String(error),
        };
      }

      const error = outcome.result === 'failed' ? outcome.error : null;
      await this.prisma.salvageOsWebhookEvent.update({
        where: { id: event.id },
        data: {
          status: error ? 'FAILED' : 'PROCESSED',
          processedAt: new Date(),
          lastError: error
            ? error.slice(0, 1000)
            : outcome.result === 'stale'
              ? 'Ignored: older than the order status'
              : null,
        },
      });
      if (error) {
        failed++;
        this.logger.warn(
          `SalvageOS event ${event.eventId} (${event.eventType}) failed: ${error}`,
        );
      } else {
        processed++;
      }
    }
    return { processed, failed };
  }

  /** Returns events stuck in PROCESSING (a crashed runner) to RECEIVED. */
  async recoverStuck(olderThanMs = 10 * 60_000): Promise<number> {
    const result = await this.prisma.salvageOsWebhookEvent.updateMany({
      where: {
        status: 'PROCESSING',
        claimedAt: { lt: new Date(Date.now() - olderThanMs) },
      },
      data: { status: 'RECEIVED' },
    });
    return result.count;
  }

  async apply(eventType: string, data: OrderEventData): Promise<EventOutcome> {
    const target = EVENT_STATUS[eventType];
    if (!target)
      return { result: 'failed', error: `Unknown event type ${eventType}` };

    const sellerOrderId = typeof data.orderId === 'string' ? data.orderId : '';
    if (!sellerOrderId)
      return { result: 'failed', error: 'Event has no orderId' };

    const current = await this.prisma.sellerOrder.findUnique({
      where: { id: sellerOrderId },
      select: { status: true, trackingNumber: true, carrier: true },
    });
    if (!current) {
      return {
        result: 'failed',
        error: `Unknown seller order ${sellerOrderId}`,
      };
    }

    const tracking =
      target === SellerOrderStatus.SHIPPED
        ? {
            carrier: stringOrUndefined(data.carrier),
            trackingNumber: stringOrUndefined(data.trackingNumber),
          }
        : {};

    // Cancellation.
    if (target === SellerOrderStatus.CANCELLED) {
      if (current.status === SellerOrderStatus.CANCELLED)
        return { result: 'unchanged' };
      if (
        current.status === SellerOrderStatus.SHIPPED ||
        current.status === SellerOrderStatus.DELIVERED
      ) {
        return {
          result: 'failed',
          error: `SalvageOS cancelled an order that is already ${current.status}`,
        };
      }
      await this.fulfillment.update(sellerOrderId, { status: target }, ACTOR);
      return { result: 'applied', steps: [target] };
    }

    if (current.status === SellerOrderStatus.CANCELLED) {
      return {
        result: 'failed',
        error: `SalvageOS sent ${eventType} for a cancelled order`,
      };
    }

    const from = PATH.indexOf(current.status);
    const to = PATH.indexOf(target);

    if (to <= from) {
      // Same or older status. A late order.shipped may still carry tracking.
      if (
        target === SellerOrderStatus.SHIPPED &&
        ((tracking.trackingNumber && !current.trackingNumber) ||
          (tracking.carrier && !current.carrier))
      ) {
        await this.fulfillment.update(
          sellerOrderId,
          {
            trackingNumber: current.trackingNumber
              ? undefined
              : tracking.trackingNumber,
            carrier: current.carrier ? undefined : tracking.carrier,
          },
          ACTOR,
        );
        return { result: 'applied', steps: [] };
      }
      return to === from ? { result: 'unchanged' } : { result: 'stale' };
    }

    // Newer status: step through each one so the transition rules hold.
    const steps = PATH.slice(from + 1, to + 1);
    for (const step of steps) {
      await this.fulfillment.update(
        sellerOrderId,
        step === SellerOrderStatus.SHIPPED
          ? { status: step, ...tracking }
          : { status: step },
        ACTOR,
      );
    }
    return { result: 'applied', steps };
  }
}

function readData(payload: unknown): OrderEventData {
  if (payload && typeof payload === 'object' && 'data' in payload) {
    const data = (payload as { data?: unknown }).data;
    if (data && typeof data === 'object') return data;
  }
  return {};
}

function stringOrUndefined(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}
