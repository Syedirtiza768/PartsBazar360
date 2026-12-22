import { Injectable, Logger } from '@nestjs/common';
import {
  OrderStatus,
  PaymentStatus,
  SellerOrderStatus,
  type Prisma,
} from '@prisma/client';
import { PrismaService } from '../../prisma.service';
import { SalvageOsClient, type SalvageOsResponse } from './salvageos.client';
import {
  buildSalvageOsOrderPayload,
  type OrderTarget,
} from './salvageos-order.payload';

/** After this many failed attempts a job stops retrying and needs a person. */
export const MAX_ATTEMPTS = 12;
/** How long a claimed job is hidden from other runners while it is sent. */
const LEASE_MS = 2 * 60_000;

export type SalvageOsOrderConfig = {
  sellerIds: string[];
  /** Only seller orders created at or after this time are sent. */
  since: Date;
};

/** SALVAGEOS_ORDERS_TARGET: `omnicore`, or `salvageos` for anything else. */
export function readOrderTarget(
  env: NodeJS.ProcessEnv = process.env,
): OrderTarget {
  return env.SALVAGEOS_ORDERS_TARGET?.trim().toLowerCase() === 'omnicore'
    ? 'omnicore'
    : 'salvageos';
}

/**
 * A confirmed cash-on-delivery order is still PENDING_PAYMENT, but its stock
 * is taken and its seller orders are PROCESSING.
 */
const COD_CONFIRMED = {
  status: OrderStatus.PENDING_PAYMENT,
  paymentIntent: { provider: 'cod', status: PaymentStatus.PENDING },
} satisfies Prisma.OrderWhereInput;

/** Reads SALVAGEOS_SELLER_IDS and SALVAGEOS_ORDERS_SINCE; null when incomplete. */
export function readSalvageOsOrderConfig(
  env: NodeJS.ProcessEnv = process.env,
): SalvageOsOrderConfig | null {
  const sellerIds = (env.SALVAGEOS_SELLER_IDS || '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
  const since = new Date(env.SALVAGEOS_ORDERS_SINCE || '');
  if (sellerIds.length === 0 || Number.isNaN(since.getTime())) return null;
  return { sellerIds, since };
}

type JobUpdate = {
  status: 'PENDING' | 'SENT' | 'EXCEPTION' | 'SKIPPED';
  lastHttpStatus: number | null;
  lastError: string | null;
  nextAttemptAt?: Date;
  salvageOsOrderId?: string | null;
  sentAt?: Date;
};

/** What to do with a job after SalvageOS answered (or did not). */
export function decideJobUpdate(
  response: SalvageOsResponse,
  attempts: number,
  now: Date,
): JobUpdate {
  const status = response.status;
  const body = response.body as {
    message?: unknown;
    errors?: unknown;
    data?: { internalId?: unknown };
  } | null;

  if (status === 200 || status === 201) {
    const internalId = body?.data?.internalId;
    return {
      status: 'SENT',
      lastHttpStatus: status,
      lastError: null,
      salvageOsOrderId:
        typeof internalId === 'string' || typeof internalId === 'number'
          ? String(internalId)
          : null,
      sentAt: now,
    };
  }

  const detail = describe(response);

  // The order itself is wrong (unknown SKU, out of stock, invalid payload):
  // retrying the same payload cannot help.
  if (status >= 400 && status < 500 && status !== 401 && status !== 429) {
    return { status: 'EXCEPTION', lastHttpStatus: status, lastError: detail };
  }

  if (attempts >= MAX_ATTEMPTS) {
    return {
      status: 'EXCEPTION',
      lastHttpStatus: status || null,
      lastError: `Gave up after ${attempts} attempts. Last error: ${detail}`,
    };
  }

  const delayMs = retryDelayMs(response, attempts);
  return {
    status: 'PENDING',
    lastHttpStatus: status || null,
    lastError: detail,
    nextAttemptAt: new Date(now.getTime() + delayMs),
  };
}

/** 429 waits Retry-After; anything else waits 1, 2, 4… minutes, capped at an hour. */
function retryDelayMs(response: SalvageOsResponse, attempts: number): number {
  return response.status === 429 && response.retryAfterSeconds
    ? response.retryAfterSeconds * 1000
    : Math.min(60 * 60_000, 60_000 * 2 ** Math.max(0, attempts - 1));
}

type CancelUpdate = {
  cancelStatus: 'PENDING' | 'DONE' | 'REFUSED' | 'FAILED';
  cancelError: string | null;
  cancelNextAttemptAt?: Date;
  cancelledAt?: Date;
};

/** What to do after asking SalvageOS to cancel an order. */
export function decideCancelUpdate(
  response: SalvageOsResponse,
  attempts: number,
  now: Date,
): CancelUpdate {
  const status = response.status;
  if (status === 200) {
    return { cancelStatus: 'DONE', cancelError: null, cancelledAt: now };
  }
  const detail = describe(response);
  if (status === 409) {
    return {
      cancelStatus: 'REFUSED',
      cancelError: `SalvageOS has already shipped it; arrange a return. ${detail}`,
    };
  }
  if (status >= 400 && status < 500 && status !== 401 && status !== 429) {
    return { cancelStatus: 'FAILED', cancelError: detail };
  }
  if (attempts >= MAX_ATTEMPTS) {
    return {
      cancelStatus: 'FAILED',
      cancelError: `Gave up after ${attempts} attempts. Last error: ${detail}`,
    };
  }
  return {
    cancelStatus: 'PENDING',
    cancelError: detail,
    cancelNextAttemptAt: new Date(
      now.getTime() + retryDelayMs(response, attempts),
    ),
  };
}

function describe(response: SalvageOsResponse): string {
  if (response.status === 0) {
    return `No response: ${response.networkError ?? 'unknown error'}`;
  }
  const body = response.body as { message?: unknown; errors?: unknown } | null;
  const parts = [`HTTP ${response.status}`];
  if (body && typeof body === 'object') {
    if (typeof body.message === 'string') parts.push(body.message);
    if (body.errors !== undefined) parts.push(JSON.stringify(body.errors));
  } else if (typeof response.body === 'string' && response.body) {
    parts.push(response.body);
  }
  return parts.join(': ').slice(0, 1000);
}

/**
 * Sends seller orders of the configured sellers to SalvageOS or Omni Core
 * (SALVAGEOS_ORDERS_TARGET). SalvageOS gets paid orders only; Omni Core also
 * gets confirmed COD orders. Orders created before SALVAGEOS_ORDERS_SINCE are
 * never sent, so switching this on does not backfill history.
 */
@Injectable()
export class SalvageOsOrderSender {
  private readonly logger = new Logger(SalvageOsOrderSender.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly client: SalvageOsClient,
  ) {}

  /** Creates a PENDING job for each eligible seller order that has none. */
  async enqueueEligible(config: SalvageOsOrderConfig): Promise<number> {
    const candidates = await this.prisma.sellerOrder.findMany({
      where: {
        sellerId: { in: config.sellerIds },
        status: SellerOrderStatus.PROCESSING,
        createdAt: { gte: config.since },
        parentOrder:
          readOrderTarget() === 'omnicore'
            ? { OR: [{ status: OrderStatus.PAID }, COD_CONFIRMED] }
            : { status: OrderStatus.PAID },
      },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
      take: 200,
    });
    if (candidates.length === 0) return 0;

    const existing = await this.prisma.salvageOsOrderJob.findMany({
      where: { sellerOrderId: { in: candidates.map((c) => c.id) } },
      select: { sellerOrderId: true },
    });
    const known = new Set(existing.map((job) => job.sellerOrderId));
    const missing = candidates.filter((c) => !known.has(c.id));
    if (missing.length === 0) return 0;

    const created = await this.prisma.salvageOsOrderJob.createMany({
      data: missing.map((c) => ({ sellerOrderId: c.id })),
      skipDuplicates: true,
    });
    return created.count;
  }

  /** Sends jobs whose next attempt is due. */
  async sendDue(limit = 20): Promise<{
    sent: number;
    retrying: number;
    exceptions: number;
    skipped: number;
  }> {
    const now = new Date();
    const jobs = await this.prisma.salvageOsOrderJob.findMany({
      where: { status: 'PENDING', nextAttemptAt: { lte: now } },
      orderBy: { nextAttemptAt: 'asc' },
      take: limit,
    });

    const totals = { sent: 0, retrying: 0, exceptions: 0, skipped: 0 };
    for (const job of jobs) {
      const attempt = job.attempts + 1;
      // Claim: bump attempts and hide the job briefly from other runners.
      const claim = await this.prisma.salvageOsOrderJob.updateMany({
        where: { id: job.id, status: 'PENDING', attempts: job.attempts },
        data: {
          attempts: attempt,
          nextAttemptAt: new Date(now.getTime() + LEASE_MS),
        },
      });
      if (claim.count !== 1) continue;

      const update = await this.sendOne(job.sellerOrderId, attempt);
      await this.prisma.salvageOsOrderJob.update({
        where: { id: job.id },
        data: update,
      });

      if (update.status === 'SENT') totals.sent++;
      else if (update.status === 'SKIPPED') totals.skipped++;
      else if (update.status === 'EXCEPTION') {
        totals.exceptions++;
        this.logger.warn(
          `SalvageOS order ${job.sellerOrderId} needs attention: ${update.lastError}`,
        );
      } else totals.retrying++;
    }
    return totals;
  }

  /**
   * Flags sent orders for cancellation in SalvageOS when they were cancelled
   * here, or when their order was cancelled or refunded before shipping.
   * Looks only at seller orders changed in the last 30 days.
   */
  async markCancellations(config: SalvageOsOrderConfig): Promise<number> {
    const now = new Date();
    const cancelled = await this.prisma.sellerOrder.findMany({
      where: {
        sellerId: { in: config.sellerIds },
        createdAt: { gte: config.since },
        updatedAt: { gte: new Date(now.getTime() - 30 * 24 * 60 * 60_000) },
        OR: [
          { status: SellerOrderStatus.CANCELLED },
          {
            status: {
              in: [
                SellerOrderStatus.AWAITING_PAYMENT,
                SellerOrderStatus.PROCESSING,
              ],
            },
            parentOrder: {
              status: { in: [OrderStatus.CANCELLED, OrderStatus.REFUNDED] },
            },
          },
        ],
      },
      select: { id: true },
      take: 500,
    });
    if (cancelled.length === 0) return 0;
    const result = await this.prisma.salvageOsOrderJob.updateMany({
      where: {
        sellerOrderId: { in: cancelled.map((c) => c.id) },
        status: 'SENT',
        cancelStatus: null,
      },
      data: { cancelStatus: 'PENDING', cancelNextAttemptAt: now },
    });
    return result.count;
  }

  /** Sends due cancellations to SalvageOS. */
  async sendCancellations(limit = 20): Promise<{
    cancelled: number;
    refused: number;
    failed: number;
    retrying: number;
  }> {
    const now = new Date();
    const jobs = await this.prisma.salvageOsOrderJob.findMany({
      where: { cancelStatus: 'PENDING', cancelNextAttemptAt: { lte: now } },
      orderBy: { cancelNextAttemptAt: 'asc' },
      take: limit,
    });
    const totals = { cancelled: 0, refused: 0, failed: 0, retrying: 0 };
    for (const job of jobs) {
      const attempt = job.cancelAttempts + 1;
      const claim = await this.prisma.salvageOsOrderJob.updateMany({
        where: {
          id: job.id,
          cancelStatus: 'PENDING',
          cancelAttempts: job.cancelAttempts,
        },
        data: {
          cancelAttempts: attempt,
          cancelNextAttemptAt: new Date(now.getTime() + LEASE_MS),
        },
      });
      if (claim.count !== 1) continue;

      const response = await this.client.cancelOrder(job.sellerOrderId);
      const update = decideCancelUpdate(response, attempt, new Date());
      await this.prisma.salvageOsOrderJob.update({
        where: { id: job.id },
        data: update,
      });
      if (update.cancelStatus === 'DONE') totals.cancelled++;
      else if (update.cancelStatus === 'PENDING') totals.retrying++;
      else {
        if (update.cancelStatus === 'REFUSED') totals.refused++;
        else totals.failed++;
        this.logger.warn(
          `SalvageOS cancel for ${job.sellerOrderId} needs attention: ${update.cancelError}`,
        );
      }
    }
    return totals;
  }

  private async sendOne(
    sellerOrderId: string,
    attempt: number,
  ): Promise<JobUpdate> {
    const sellerOrder = await this.prisma.sellerOrder.findUnique({
      where: { id: sellerOrderId },
      include: {
        parentOrder: { include: { paymentIntent: true } },
        items: {
          include: {
            sellerOffer: {
              select: {
                id: true,
                sellerSku: true,
                canonicalPart: { select: { title: true } },
              },
            },
          },
        },
      },
    });
    if (!sellerOrder) {
      return {
        status: 'EXCEPTION',
        lastHttpStatus: null,
        lastError: 'Seller order no longer exists',
      };
    }
    const target = readOrderTarget();
    const { parentOrder } = sellerOrder;
    const codConfirmed =
      target === 'omnicore' &&
      parentOrder.status === COD_CONFIRMED.status &&
      parentOrder.paymentIntent?.provider === 'cod' &&
      parentOrder.paymentIntent.status === PaymentStatus.PENDING;
    if (
      sellerOrder.status !== SellerOrderStatus.PROCESSING ||
      (parentOrder.status !== OrderStatus.PAID && !codConfirmed)
    ) {
      return {
        status: 'SKIPPED',
        lastHttpStatus: null,
        lastError: `Not sent: the seller order is ${sellerOrder.status} and the order is ${sellerOrder.parentOrder.status}`,
      };
    }

    const built = buildSalvageOsOrderPayload(sellerOrder, target);
    if (!built.ok) {
      return {
        status: 'EXCEPTION',
        lastHttpStatus: null,
        lastError: built.errors.join('; ').slice(0, 1000),
      };
    }

    const response = await this.client.createOrder(built.payload);
    return decideJobUpdate(response, attempt, new Date());
  }
}
