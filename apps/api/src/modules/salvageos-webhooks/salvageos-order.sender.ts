import { Injectable, Logger } from '@nestjs/common';
import { OrderStatus, SellerOrderStatus } from '@prisma/client';
import { PrismaService } from '../../prisma.service';
import { SalvageOsClient, type SalvageOsResponse } from './salvageos.client';
import { buildSalvageOsOrderPayload } from './salvageos-order.payload';

/** After this many failed attempts a job stops retrying and needs a person. */
export const MAX_ATTEMPTS = 12;
/** How long a claimed job is hidden from other runners while it is sent. */
const LEASE_MS = 2 * 60_000;

export type SalvageOsOrderConfig = {
  sellerIds: string[];
  /** Only seller orders created at or after this time are sent. */
  since: Date;
};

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
  status: 'PENDING' | 'SENT' | 'EXCEPTION';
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

  const delayMs =
    status === 429 && response.retryAfterSeconds
      ? response.retryAfterSeconds * 1000
      : Math.min(60 * 60_000, 60_000 * 2 ** Math.max(0, attempts - 1));
  return {
    status: 'PENDING',
    lastHttpStatus: status || null,
    lastError: detail,
    nextAttemptAt: new Date(now.getTime() + delayMs),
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
 * Sends paid seller orders of the configured sellers to SalvageOS.
 * Nothing is sent for COD orders (not paid) or for orders created before
 * SALVAGEOS_ORDERS_SINCE, so switching this on never backfills history.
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
        parentOrder: { status: OrderStatus.PAID },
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
  async sendDue(
    limit = 20,
  ): Promise<{ sent: number; retrying: number; exceptions: number }> {
    const now = new Date();
    const jobs = await this.prisma.salvageOsOrderJob.findMany({
      where: { status: 'PENDING', nextAttemptAt: { lte: now } },
      orderBy: { nextAttemptAt: 'asc' },
      take: limit,
    });

    const totals = { sent: 0, retrying: 0, exceptions: 0 };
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
      else if (update.status === 'EXCEPTION') {
        totals.exceptions++;
        this.logger.warn(
          `SalvageOS order ${job.sellerOrderId} needs attention: ${update.lastError}`,
        );
      } else totals.retrying++;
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
    if (sellerOrder.status !== SellerOrderStatus.PROCESSING) {
      return {
        status: 'EXCEPTION',
        lastHttpStatus: null,
        lastError: `Not sent: the seller order is ${sellerOrder.status}`,
      };
    }

    const built = buildSalvageOsOrderPayload(sellerOrder);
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
