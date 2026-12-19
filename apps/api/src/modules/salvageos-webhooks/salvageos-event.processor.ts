import { Injectable, Logger } from '@nestjs/common';
import { SellerOrderStatus } from '@prisma/client';
import { PrismaService } from '../../prisma.service';
import { SellerOrderFulfillmentService } from '../order/seller-order-fulfillment.service';
import {
  SalvageOsInventoryService,
  readSalvageOsSellerIds,
} from './salvageos-inventory.service';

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
  | { result: 'applied'; steps: SellerOrderStatus[]; note?: string }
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
 * `inventory.updated` events set stock through SalvageOsInventoryService, and
 * are only picked up while SALVAGEOS_SELLER_IDS is set.
 */
@Injectable()
export class SalvageOsEventProcessor {
  private readonly logger = new Logger(SalvageOsEventProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly fulfillment: SellerOrderFulfillmentService,
    private readonly inventory: SalvageOsInventoryService,
  ) {}

  /** Processes up to `limit` received order events, oldest first. */
  async processPending(
    limit = 50,
  ): Promise<{ processed: number; failed: number }> {
    const events = await this.prisma.salvageOsWebhookEvent.findMany({
      where: {
        status: 'RECEIVED',
        OR: [
          { eventType: { startsWith: 'order.' } },
          ...(readSalvageOsSellerIds().length > 0
            ? [{ eventType: 'inventory.updated' }]
            : []),
        ],
      },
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
        outcome =
          event.eventType === 'inventory.updated'
            ? await this.applyInventory(event.payload, event.receivedAt)
            : await this.apply(event.eventType, readData(event.payload));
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
              : outcome.result === 'applied' && outcome.note
                ? outcome.note.slice(0, 1000)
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

  /**
   * Applies an inventory.updated event. Fails only when no SKU matched an
   * offer, which most likely means the SKU mapping is wrong; otherwise unknown
   * SKUs are noted on the event.
   */
  async applyInventory(
    payload: unknown,
    receivedAt: Date,
  ): Promise<EventOutcome> {
    const envelope =
      payload && typeof payload === 'object'
        ? (payload as { createdAt?: unknown; data?: { items?: unknown } })
        : {};
    const created =
      typeof envelope.createdAt === 'string'
        ? new Date(envelope.createdAt)
        : null;
    const eventAt =
      created && !Number.isNaN(created.getTime()) ? created : receivedAt;

    const result = await this.inventory.apply(
      envelope.data?.items,
      eventAt,
      readSalvageOsSellerIds(),
    );

    if (result.skus === 0) {
      return {
        result: 'failed',
        error: `No valid items in the event (${result.invalid} invalid)`,
      };
    }
    if (result.offersUpdated === 0 && result.offersStale === 0) {
      return {
        result: 'failed',
        error: `None of the ${result.skus} SKUs matched an offer of a SalvageOS seller: ${result.unmatched.slice(0, 20).join(', ')}`,
      };
    }
    const notes: string[] = [];
    if (result.unmatched.length > 0) {
      notes.push(
        `${result.unmatched.length} unknown SKU(s): ${result.unmatched.slice(0, 20).join(', ')}`,
      );
    }
    if (result.offersStale > 0) {
      notes.push(`${result.offersStale} offer(s) already had a newer count`);
    }
    if (result.invalid > 0) notes.push(`${result.invalid} invalid item(s)`);
    return {
      result: 'applied',
      steps: [],
      note: notes.length > 0 ? notes.join('; ') : undefined,
    };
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
