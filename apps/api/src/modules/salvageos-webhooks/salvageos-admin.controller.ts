import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { PrismaService } from '../../prisma.service';
import { AuditService } from '../audit/audit.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';

/** Order jobs that need a person: held, given up, or a cancel that failed. */
const ATTENTION_WHERE = {
  OR: [
    { status: 'EXCEPTION' },
    { cancelStatus: { in: ['REFUSED', 'FAILED'] } },
  ],
};

/**
 * Staff view of the SalvageOS integration: what is switched on, orders that
 * need attention, failed webhook events, and retry actions.
 */
@Controller('operations/salvageos')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN', 'FULFILLMENT_OPERATOR')
export class SalvageOsAdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get('summary')
  async summary() {
    const [jobs, cancels, events] = await Promise.all([
      this.prisma.salvageOsOrderJob.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      this.prisma.salvageOsOrderJob.groupBy({
        by: ['cancelStatus'],
        where: { cancelStatus: { not: null } },
        _count: { _all: true },
      }),
      this.prisma.salvageOsWebhookEvent.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
    ]);
    const counts = (
      rows: Array<{ _count: { _all: number } } & Record<string, unknown>>,
      key: string,
    ) =>
      Object.fromEntries(
        rows.map((row) => [String(row[key]), row._count._all]),
      );

    return {
      // Which switches are on. Secrets and keys are never returned.
      switches: {
        webhooksEnabled: process.env.SALVAGEOS_WEBHOOKS_ENABLED === 'true',
        webhookSecretSet: Boolean(process.env.SALVAGEOS_WEBHOOK_SECRET?.trim()),
        ordersEnabled: process.env.SALVAGEOS_ORDERS_ENABLED === 'true',
        apiConfigured: Boolean(
          process.env.SALVAGEOS_API_URL?.trim() &&
          process.env.SALVAGEOS_API_KEY?.trim(),
        ),
        sellerCount: (process.env.SALVAGEOS_SELLER_IDS || '')
          .split(',')
          .filter((id) => id.trim()).length,
        ordersSince: process.env.SALVAGEOS_ORDERS_SINCE || null,
      },
      orderJobs: counts(jobs, 'status'),
      cancellations: counts(cancels, 'cancelStatus'),
      webhookEvents: counts(events, 'status'),
    };
  }

  /** `view=attention` (default) or `view=all`, newest first. */
  @Get('order-jobs')
  async orderJobs(@Query('view') view?: string) {
    const jobs = await this.prisma.salvageOsOrderJob.findMany({
      where: view === 'all' ? {} : ATTENTION_WHERE,
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });
    const sellerOrders = await this.prisma.sellerOrder.findMany({
      where: { id: { in: jobs.map((job) => job.sellerOrderId) } },
      select: {
        id: true,
        status: true,
        parentOrderId: true,
        seller: { select: { name: true } },
        parentOrder: { select: { orderNumber: true, status: true } },
      },
    });
    const byId = new Map(sellerOrders.map((so) => [so.id, so]));

    return jobs.map((job) => {
      const so = byId.get(job.sellerOrderId);
      return {
        id: job.id,
        sellerOrderId: job.sellerOrderId,
        orderId: so?.parentOrderId ?? null,
        orderNumber: so?.parentOrder.orderNumber ?? null,
        orderStatus: so?.parentOrder.status ?? null,
        sellerOrderStatus: so?.status ?? null,
        sellerName: so?.seller.name ?? null,
        status: job.status,
        attempts: job.attempts,
        lastError: job.lastError,
        lastHttpStatus: job.lastHttpStatus,
        salvageOsOrderId: job.salvageOsOrderId,
        nextAttemptAt: job.nextAttemptAt,
        sentAt: job.sentAt,
        cancelStatus: job.cancelStatus,
        cancelError: job.cancelError,
        cancelledAt: job.cancelledAt,
        updatedAt: job.updatedAt,
      };
    });
  }

  /** Sends a held order again, or retries a failed cancel. */
  @Post('order-jobs/:id/retry')
  async retryOrderJob(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const job = await this.prisma.salvageOsOrderJob.findUnique({
      where: { id },
    });
    if (!job) throw new NotFoundException('SalvageOS order job not found');

    let action: string;
    let result: { count: number };
    if (job.status === 'EXCEPTION') {
      action = 'SALVAGEOS_ORDER_RETRY';
      result = await this.prisma.salvageOsOrderJob.updateMany({
        where: { id, status: 'EXCEPTION' },
        data: { status: 'PENDING', attempts: 0, nextAttemptAt: new Date() },
      });
    } else if (job.cancelStatus === 'FAILED') {
      action = 'SALVAGEOS_CANCEL_RETRY';
      result = await this.prisma.salvageOsOrderJob.updateMany({
        where: { id, cancelStatus: 'FAILED' },
        data: {
          cancelStatus: 'PENDING',
          cancelAttempts: 0,
          cancelNextAttemptAt: new Date(),
        },
      });
    } else if (job.cancelStatus === 'REFUSED') {
      throw new BadRequestException(
        'SalvageOS has already shipped this order. Arrange a return instead of retrying.',
      );
    } else {
      throw new BadRequestException('This job does not need a retry.');
    }
    if (result.count !== 1) {
      throw new BadRequestException('This job changed. Refresh and try again.');
    }

    await this.audit.record({
      action,
      entityType: 'SellerOrder',
      entityId: job.sellerOrderId,
      actorType: user.role,
      actorId: user.userId,
      originalValue: {
        status: job.status,
        cancelStatus: job.cancelStatus,
        lastError: job.lastError,
        cancelError: job.cancelError,
      },
    });
    return { retried: true };
  }

  /** `status=FAILED` (default) or any stored event status. */
  @Get('events')
  async events(@Query('status') status?: string) {
    const rows = await this.prisma.salvageOsWebhookEvent.findMany({
      where: { status: status || 'FAILED' },
      orderBy: { receivedAt: 'desc' },
      take: 100,
    });
    return rows.map((row) => {
      const payload = row.payload as { data?: { orderId?: unknown } } | null;
      const orderId = payload?.data?.orderId;
      return {
        id: row.id,
        eventId: row.eventId,
        eventType: row.eventType,
        status: row.status,
        sellerOrderId: typeof orderId === 'string' ? orderId : null,
        lastError: row.lastError,
        receivedAt: row.receivedAt,
        processedAt: row.processedAt,
      };
    });
  }

  /** Applies a failed event again (for example after fixing the order). */
  @Post('events/:id/retry')
  async retryEvent(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const result = await this.prisma.salvageOsWebhookEvent.updateMany({
      where: { id, status: 'FAILED' },
      data: { status: 'RECEIVED', claimedAt: null, processedAt: null },
    });
    if (result.count !== 1) {
      throw new BadRequestException('Only a failed event can be retried.');
    }
    await this.audit.record({
      action: 'SALVAGEOS_EVENT_RETRY',
      entityType: 'SalvageOsWebhookEvent',
      entityId: id,
      actorType: user.role,
      actorId: user.userId,
    });
    return { retried: true };
  }
}
