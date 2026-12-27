import {
  BadRequestException,
  Controller,
  Post,
  Param,
  Body,
  Logger,
  Get,
  Patch,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  IsBoolean,
  IsEnum,
  IsNumber,
  IsOptional,
  Max,
  Min,
  IsString,
  IsUrl,
  MaxLength,
} from 'class-validator';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import Redis from 'ioredis';
import {
  OrderStatus,
  PaymentStatus,
  Prisma,
  SellerOrderStatus,
} from '@prisma/client';
import { readOrderTarget } from '../salvageos-webhooks/salvageos-order.sender';
import { PrismaService } from '../../prisma.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { OrderNotificationService } from '../order/order-notification.service';
import { OrderStatusService } from '../order/order-status.service';
import { SellerOrderFulfillmentService } from '../order/seller-order-fulfillment.service';
import { StripeService } from '../checkout/stripe.service';
import { PaymentSettingsService } from '../checkout/payment-settings.service';
import { TamaraService, type TamaraCurrency } from '../checkout/tamara.service';
import { AuditService } from '../audit/audit.service';
import { queueBrowseRefreshAfterCommit } from '../search/browse-refresh-queue.util';
import { orderTakesStockAtPayment } from './card-stock-cutover.util';
import {
  REALTRACK_MARKETPLACE_SELLERS,
  resolveRealTrackSyncTarget,
} from '../seed/marketplace-sellers.config';
import { PhotoHidingService } from '../search/photo-hiding.service';

class UpdateSellerOrderFulfillmentDto {
  @IsOptional()
  @IsEnum(SellerOrderStatus)
  status?: SellerOrderStatus;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  trackingNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  carrier?: string;

  @IsOptional()
  @IsUrl(
    { protocols: ['http', 'https'], require_protocol: true },
    { message: 'Tracking URL must be a valid HTTP or HTTPS URL' },
  )
  @MaxLength(2048)
  trackingUrl?: string;
}

class UpdatePhotoHidingDto {
  @IsBoolean()
  enabled!: boolean;
}

class UpdateCashOnDeliveryDto {
  @IsBoolean()
  enabled!: boolean;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(100000)
  maxOrderAed?: number;
}

@Controller('operations')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class OperationsController {
  private readonly logger = new Logger(OperationsController.name);
  private readonly redis: Redis;

  constructor(
    @InjectQueue('ingestion') private readonly ingestionQueue: Queue,
    private readonly prisma: PrismaService,
    private readonly orderNotifications: OrderNotificationService,
    private readonly orderStatus: OrderStatusService,
    private readonly stripeService: StripeService,
    private readonly tamaraService: TamaraService,
    private readonly audit: AuditService,
    private readonly paymentSettings: PaymentSettingsService,
    private readonly sellerOrderFulfillment: SellerOrderFulfillmentService,
    private readonly photoHiding: PhotoHidingService,
  ) {
    this.redis = new Redis({
      host: process.env.REDIS_HOST || 'localhost',
      port: Number(process.env.REDIS_PORT || 6379),
      maxRetriesPerRequest: null,
    });
  }

  @Get('dashboard')
  @Roles('ADMIN', 'FULFILLMENT_OPERATOR', 'SUPPORT_AGENT')
  async getDashboard() {
    const [
      openTickets,
      uploadJobs,
      pendingSellerOrders,
      recentOrders,
      recentUploads,
      recentTickets,
    ] = await Promise.all([
      this.prisma.supportTicket.count({
        where: { status: { in: ['OPEN', 'IN_PROGRESS'] } },
      }),
      this.prisma.sellerUploadJob.count({
        where: { status: { in: ['PROCESSING', 'NEEDS_REVIEW'] } },
      }),
      this.prisma.sellerOrder.count({
        where: { status: 'PROCESSING' },
      }),
      this.prisma.order.findMany({
        take: 8,
        orderBy: { createdAt: 'desc' },
        include: {
          sellerOrders: { include: { seller: true, items: true } },
          paymentIntent: true,
        },
      }),
      this.prisma.sellerUploadJob.findMany({
        take: 8,
        orderBy: { createdAt: 'desc' },
        include: { seller: true },
      }),
      this.prisma.supportTicket.findMany({
        take: 8,
        orderBy: { createdAt: 'desc' },
        include: { order: true, sellerOrder: { include: { seller: true } } },
      }),
    ]);

    return {
      metrics: {
        openTickets,
        uploadJobs,
        pendingSellerOrders,
        recentOrderCount: recentOrders.length,
      },
      recentOrders,
      recentUploads,
      recentTickets,
    };
  }

  /** Hides listings without a usable photo; off until an admin turns it on. */
  @Get('settings/photo-hiding')
  getPhotoHidingSettings() {
    return this.photoHiding.getSettings();
  }

  @Put('settings/photo-hiding')
  async updatePhotoHidingSettings(
    @Body() body: UpdatePhotoHidingDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const before = await this.photoHiding.getSettings();
    const after = await this.photoHiding.setEnabled(body.enabled, user.userId);
    await this.audit.record({
      action: 'PHOTO_HIDING_UPDATED',
      entityType: 'AppSetting',
      entityId: 'catalog.hide_unusable_photos',
      actorType: user.role,
      actorId: user.userId,
      originalValue: { enabled: before.enabled },
      normalizedValue: {
        enabled: after.enabled,
        unusableCount: after.unusableCount,
      },
    });
    return after;
  }

  /** Cash on delivery switch for UAE checkout; off until an admin turns it on. */
  @Get('settings/cash-on-delivery')
  getCashOnDeliverySettings() {
    return this.paymentSettings.getCodSettings();
  }

  @Put('settings/cash-on-delivery')
  async updateCashOnDeliverySettings(
    @Body() body: UpdateCashOnDeliveryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const before = await this.paymentSettings.getCodSettings();
    const after = await this.paymentSettings.setCodSettings(
      { enabled: body.enabled, maxOrderAed: body.maxOrderAed },
      user.userId,
    );
    await this.audit.record({
      action: 'COD_SETTINGS_UPDATED',
      entityType: 'AppSetting',
      entityId: 'checkout.cod',
      actorType: user.role,
      actorId: user.userId,
      originalValue: {
        enabled: before.enabled,
        maxOrderAed: before.maxOrderAed,
      },
      normalizedValue: {
        enabled: after.enabled,
        maxOrderAed: after.maxOrderAed,
      },
    });
    return after;
  }

  @Get('orders')
  @Roles('ADMIN', 'FULFILLMENT_OPERATOR')
  async listMarketplaceOrders(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('status') status?: OrderStatus,
    @Query('buyerEmail') buyerEmail?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const pageNum = Math.max(1, page ? parseInt(page, 10) || 1 : 1);
    const take = Math.min(
      Math.max(1, limit ? parseInt(limit, 10) || 25 : 25),
      100,
    );
    const skip = (pageNum - 1) * take;

    const where: Prisma.OrderWhereInput = {};
    if (status) {
      if (!Object.values(OrderStatus).includes(status)) {
        throw new BadRequestException(`Unknown status: ${status}`);
      }
      where.status = status;
    }
    if (from || to) {
      where.createdAt = {
        ...(from ? { gte: new Date(from) } : {}),
        ...(to ? { lte: new Date(to) } : {}),
      };
    }
    if (buyerEmail) {
      const [buyers, customers] = await Promise.all([
        this.prisma.user.findMany({
          where: { email: { contains: buyerEmail, mode: 'insensitive' } },
          select: { id: true },
        }),
        this.prisma.customer.findMany({
          where: { email: { contains: buyerEmail, mode: 'insensitive' } },
          select: { id: true },
        }),
      ]);
      where.OR = [
        { buyerId: { in: buyers.map((b) => b.id) } },
        { customerId: { in: customers.map((c) => c.id) } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
        include: {
          sellerOrders: {
            include: {
              seller: true,
              items: {
                include: { sellerOffer: { include: { canonicalPart: true } } },
              },
              supportTickets: true,
            },
          },
          paymentIntent: true,
          supportTickets: true,
        },
      }),
      this.prisma.order.count({ where }),
    ]);

    return { items, total, page: pageNum, limit: take };
  }

  @Get('orders/:orderId')
  @Roles('ADMIN', 'FULFILLMENT_OPERATOR')
  async getOrderDetail(@Param('orderId') orderId: string) {
    const order = await this.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: {
        sellerOrders: {
          include: {
            seller: true,
            items: {
              include: { sellerOffer: { include: { canonicalPart: true } } },
            },
            supportTickets: true,
          },
        },
        paymentIntent: true,
        supportTickets: true,
        customer: {
          select: { id: true, name: true, email: true, phoneNormalized: true },
        },
      },
    });

    const accountBuyer = order.buyerId
      ? await this.prisma.user.findUnique({
          where: { id: order.buyerId },
          select: { id: true, name: true, email: true, phone: true },
        })
      : null;

    const buyer =
      accountBuyer ||
      (order.customer
        ? {
            id: order.customer.id,
            name: order.customer.name,
            email: order.customer.email,
            phone: order.customer.phoneNormalized,
          }
        : order.verifiedPhone
          ? {
              id: `guest:${order.id}`,
              name: null,
              email: null,
              phone: order.verifiedPhone,
            }
          : null);

    return { ...order, buyer };
  }

  @Post('orders/:orderId/cancel')
  async cancelOrder(
    @Param('orderId') orderId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const order = await this.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { sellerOrders: true, paymentIntent: true },
    });

    if (order.status === OrderStatus.CANCELLED) return order;
    if (order.status === OrderStatus.REFUNDED) {
      throw new BadRequestException('This order has already been refunded');
    }

    const shippedStatuses: SellerOrderStatus[] = [
      SellerOrderStatus.SHIPPED,
      SellerOrderStatus.DELIVERED,
    ];
    const alreadyShipped = order.sellerOrders.some((so) =>
      shippedStatuses.includes(so.status),
    );
    if (alreadyShipped) {
      throw new BadRequestException(
        'Cannot cancel an order once any seller has shipped — use refund instead',
      );
    }

    let refunded = false;
    if (order.paymentIntent?.status === PaymentStatus.SUCCEEDED) {
      await this.refundPayment(
        order.paymentIntent,
        `Order ${orderId} cancelled by admin`,
      );
      refunded = true;
    }

    // A confirmed cash on delivery order already took its stock; give it
    // back and close the unpaid payment record.
    const openCodPayment =
      order.paymentIntent?.provider === 'cod' &&
      order.paymentIntent.status === PaymentStatus.PENDING
        ? order.paymentIntent
        : null;
    // A payment that settled took the stock of every item. A refund that an earlier
    // attempt already made leaves the payment REFUNDED while the stock is still out, so
    // REFUNDED counts as settled too. Only orders created after card payments began taking
    // stock had their units taken (see card-stock-cutover.util.ts).
    const paymentSettled =
      order.paymentIntent?.status === PaymentStatus.SUCCEEDED ||
      order.paymentIntent?.status === PaymentStatus.REFUNDED;
    const stockTakenAtPayment = orderTakesStockAtPayment(order.createdAt);
    let restockedParts: string[] = [];
    const updatedOrder = await this.prisma.$transaction(async (tx) => {
      // Only the transaction that moves the order to CANCELLED may restock a card-paid
      // order: a concurrent second cancel finds it already cancelled and restocks nothing.
      // A cash-on-delivery cancel is gated by the seller orders it moves instead.
      const moved = await tx.order.updateMany({
        where: { id: orderId, status: { not: OrderStatus.CANCELLED } },
        data: { status: OrderStatus.CANCELLED },
      });
      const cancelled = await tx.order.findUniqueOrThrow({
        where: { id: orderId },
      });
      const confirmedSellerOrders = await tx.sellerOrder.updateMany({
        where: {
          parentOrderId: orderId,
          status: SellerOrderStatus.PROCESSING,
        },
        data: { status: SellerOrderStatus.CANCELLED },
      });
      await tx.sellerOrder.updateMany({
        where: {
          parentOrderId: orderId,
          status: SellerOrderStatus.AWAITING_PAYMENT,
        },
        data: { status: SellerOrderStatus.CANCELLED },
      });
      if (openCodPayment) {
        if (confirmedSellerOrders.count > 0) {
          restockedParts = await this.restockOrder(tx, orderId);
        }
        await this.closeCodPayment(tx, openCodPayment.id, 'cod_cancelled');
      } else if (paymentSettled && moved.count === 1) {
        if (stockTakenAtPayment) {
          // Every item of every seller order was taken at settlement, so the units go back,
          // except those of a seller order SalvageOS accepted: SalvageOS releases them when
          // it is sent the cancellation. Omni Core releases nothing, so with it as the
          // target every unit goes back here.
          restockedParts = await this.restockOrder(tx, orderId, {
            skipSalvageOsAccepted: readOrderTarget() === 'salvageos',
          });
        } else {
          this.logger.warn(
            `Order ${orderId} was created before card payments took their stock, so its units are not restocked`,
          );
        }
      }
      return cancelled;
    });
    await queueBrowseRefreshAfterCommit(
      this.ingestionQueue,
      restockedParts,
      this.logger,
      'order cancellation',
    );

    await this.audit.record({
      action: 'ORDER_CANCELLED',
      entityType: 'Order',
      entityId: orderId,
      actorType: user.role,
      actorId: user.userId,
      originalValue: { status: order.status },
      normalizedValue: { status: OrderStatus.CANCELLED },
      metadata: { refunded },
    });

    void this.orderNotifications
      .notifyOrderUpdated(orderId, {
        type: 'ORDER_STATUS_CHANGED',
        previousStatus: order.status,
        status: OrderStatus.CANCELLED,
        reason: refunded ? 'Payment refunded' : undefined,
      })
      .catch((err) =>
        this.logger.error(`Order cancellation notification failed: ${err}`),
      );

    return { ...updatedOrder, refunded };
  }

  /** The courier handed over the cash: the COD payment is complete and the parcel delivered. */
  @Post('orders/:orderId/cod/collected')
  @Roles('ADMIN', 'FULFILLMENT_OPERATOR')
  async markCodCollected(
    @Param('orderId') orderId: string,
    @Body() body: { note?: string },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const order = await this.requireOpenCodOrder(orderId, true);
    const payment = order.paymentIntent!;
    if (payment.status === PaymentStatus.SUCCEEDED) return order;

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.paymentIntent.update({
        where: { id: payment.id },
        data: { status: PaymentStatus.SUCCEEDED },
      });
      await tx.paymentAttempt.updateMany({
        where: { paymentIntentId: payment.id, status: PaymentStatus.PENDING },
        data: { status: PaymentStatus.SUCCEEDED },
      });
      await tx.sellerOrder.updateMany({
        where: {
          parentOrderId: orderId,
          status: {
            in: [SellerOrderStatus.PROCESSING, SellerOrderStatus.SHIPPED],
          },
        },
        data: { status: SellerOrderStatus.DELIVERED },
      });
      return tx.order.update({
        where: { id: orderId },
        data: { status: OrderStatus.PAID },
        include: { paymentIntent: true, sellerOrders: true },
      });
    });

    await this.audit.record({
      action: 'COD_PAYMENT_COLLECTED',
      entityType: 'Order',
      entityId: orderId,
      actorType: user.role,
      actorId: user.userId,
      originalValue: { status: order.status },
      normalizedValue: { status: OrderStatus.PAID },
      metadata: { amount: order.totalAmount, note: body?.note },
    });
    void this.orderNotifications
      .notifyOrderUpdated(orderId, {
        type: 'ORDER_STATUS_CHANGED',
        previousStatus: order.status,
        status: OrderStatus.PAID,
        reason: 'Cash collected on delivery',
      })
      .catch((err) =>
        this.logger.error(`COD collection notification failed: ${err}`),
      );
    return updated;
  }

  /** The buyer refused the parcel or could not be reached: return the stock and cancel. */
  @Post('orders/:orderId/cod/refused')
  @Roles('ADMIN', 'FULFILLMENT_OPERATOR')
  async markCodRefused(
    @Param('orderId') orderId: string,
    @Body() body: { reason?: string },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const order = await this.requireOpenCodOrder(orderId, false);
    const payment = order.paymentIntent!;
    const reason = body?.reason?.trim().slice(0, 500) || 'Refused on delivery';

    let restockedParts: string[] = [];
    const updated = await this.prisma.$transaction(async (tx) => {
      const sellerOrders = await tx.sellerOrder.updateMany({
        where: {
          parentOrderId: orderId,
          status: {
            in: [SellerOrderStatus.PROCESSING, SellerOrderStatus.SHIPPED],
          },
        },
        data: { status: SellerOrderStatus.CANCELLED },
      });
      if (sellerOrders.count > 0) {
        restockedParts = await this.restockOrder(tx, orderId);
      }
      await this.closeCodPayment(tx, payment.id, 'cod_refused');
      return tx.order.update({
        where: { id: orderId },
        data: { status: OrderStatus.CANCELLED },
        include: { paymentIntent: true, sellerOrders: true },
      });
    });
    await queueBrowseRefreshAfterCommit(
      this.ingestionQueue,
      restockedParts,
      this.logger,
      'cash on delivery refusal',
    );

    await this.audit.record({
      action: 'COD_ORDER_REFUSED',
      entityType: 'Order',
      entityId: orderId,
      actorType: user.role,
      actorId: user.userId,
      originalValue: { status: order.status },
      normalizedValue: { status: OrderStatus.CANCELLED },
      metadata: { reason },
    });
    void this.orderNotifications
      .notifyOrderUpdated(orderId, {
        type: 'ORDER_STATUS_CHANGED',
        previousStatus: order.status,
        status: OrderStatus.CANCELLED,
        reason,
      })
      .catch((err) =>
        this.logger.error(`COD refusal notification failed: ${err}`),
      );
    return updated;
  }

  private async requireOpenCodOrder(orderId: string, allowCollected: boolean) {
    const order = await this.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { paymentIntent: true, sellerOrders: true },
    });
    const payment = order.paymentIntent;
    if (payment?.provider !== 'cod') {
      throw new BadRequestException('This is not a cash on delivery order');
    }
    if (allowCollected && payment.status === PaymentStatus.SUCCEEDED) {
      return order;
    }
    if (
      order.status !== OrderStatus.PENDING_PAYMENT ||
      payment.status !== PaymentStatus.PENDING
    ) {
      throw new BadRequestException(
        `This cash on delivery order is already ${order.status.toLowerCase().replace(/_/g, ' ')}`,
      );
    }
    if (
      order.sellerOrders.some(
        (sellerOrder) =>
          sellerOrder.status === SellerOrderStatus.AWAITING_PAYMENT,
      )
    ) {
      throw new BadRequestException(
        'This cash on delivery order was never confirmed at checkout',
      );
    }
    return order;
  }

  /**
   * Puts the ordered quantities back on each offer's most recently used stock row, and
   * returns the parts whose stock went back, so their browse documents are rebuilt.
   *
   * The items of a seller order that has shipped are never put back: that stock has left
   * the warehouse. With `skipSalvageOsAccepted`, the items of a seller order that SalvageOS
   * accepted (its job is SENT) are left out too: SalvageOS holds those units and releases
   * them when it is sent the cancellation. An order SalvageOS never accepted holds nothing
   * there, so its units come back here.
   */
  private async restockOrder(
    tx: Prisma.TransactionClient,
    orderId: string,
    options: { skipSalvageOsAccepted?: boolean } = {},
  ): Promise<string[]> {
    const items = await tx.orderItem.findMany({
      where: {
        sellerOrder: {
          parentOrderId: orderId,
          status: {
            notIn: [SellerOrderStatus.SHIPPED, SellerOrderStatus.DELIVERED],
          },
        },
      },
      select: {
        sellerOrderId: true,
        sellerOfferId: true,
        quantity: true,
        sellerOffer: { select: { canonicalPartId: true } },
      },
    });
    const acceptedBySalvageOs = new Set<string>();
    if (options.skipSalvageOsAccepted && items.length > 0) {
      const jobs = await tx.salvageOsOrderJob.findMany({
        where: {
          sellerOrderId: {
            in: [...new Set(items.map((item) => item.sellerOrderId))],
          },
          status: 'SENT',
        },
        select: { sellerOrderId: true },
      });
      for (const job of jobs) acceptedBySalvageOs.add(job.sellerOrderId);
    }
    const restockedParts = new Set<string>();
    for (const item of items) {
      if (acceptedBySalvageOs.has(item.sellerOrderId)) {
        this.logger.log(
          `Order ${orderId}: offer ${item.sellerOfferId} was accepted by SalvageOS, not restocked here`,
        );
        continue;
      }
      const row = await tx.inventory.findFirst({
        where: { offerId: item.sellerOfferId },
        orderBy: { updatedAt: 'desc' },
      });
      if (!row) {
        this.logger.warn(
          `No inventory row to restock offer ${item.sellerOfferId} for order ${orderId}`,
        );
        continue;
      }
      await tx.inventory.update({
        where: { id: row.id },
        data: { quantity: { increment: item.quantity } },
      });
      restockedParts.add(item.sellerOffer.canonicalPartId);
    }
    return [...restockedParts];
  }

  private async closeCodPayment(
    tx: Prisma.TransactionClient,
    paymentIntentId: string,
    failureCode: 'cod_refused' | 'cod_cancelled',
  ) {
    await tx.paymentIntent.update({
      where: { id: paymentIntentId },
      data: { status: PaymentStatus.FAILED },
    });
    await tx.paymentAttempt.updateMany({
      where: { paymentIntentId, status: PaymentStatus.PENDING },
      data: { status: PaymentStatus.FAILED, failureCode },
    });
  }

  @Post('orders/:orderId/refund')
  async refundOrder(
    @Param('orderId') orderId: string,
    @Body() body: { reason?: string },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const order = await this.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { paymentIntent: true },
    });

    if (!order.paymentIntent) {
      throw new BadRequestException('This order has no payment to refund');
    }
    if (order.paymentIntent.status !== PaymentStatus.SUCCEEDED) {
      throw new BadRequestException(
        `Only a succeeded payment can be refunded (current: ${order.paymentIntent.status})`,
      );
    }

    await this.refundPayment(
      order.paymentIntent,
      body.reason || `Order ${orderId} refunded by admin`,
    );

    const updated = await this.prisma.order.update({
      where: { id: orderId },
      data: { status: OrderStatus.REFUNDED },
      include: { paymentIntent: true },
    });

    await this.audit.record({
      action: 'ORDER_REFUNDED',
      entityType: 'Order',
      entityId: orderId,
      actorType: user.role,
      actorId: user.userId,
      originalValue: { status: order.status },
      normalizedValue: { status: OrderStatus.REFUNDED },
      metadata: { reason: body.reason },
    });

    void this.orderNotifications
      .notifyOrderUpdated(orderId, {
        type: 'ORDER_STATUS_CHANGED',
        previousStatus: order.status,
        status: OrderStatus.REFUNDED,
        reason: body.reason,
      })
      .catch((err) =>
        this.logger.error(`Order refund notification failed: ${err}`),
      );

    return updated;
  }

  /** Routes a refund to the right payment provider and marks the PaymentIntent REFUNDED once it succeeds. */
  private async refundPayment(
    payment: {
      id: string;
      provider: string;
      externalId: string | null;
      amount: number;
      currency: string;
    },
    reasonNote: string,
  ): Promise<void> {
    if (!payment.externalId) {
      throw new BadRequestException(
        'Payment has no provider reference to refund',
      );
    }
    if (payment.provider === 'stripe') {
      await this.stripeService.refundPayment(payment.externalId, reasonNote);
    } else if (payment.provider === 'tamara') {
      await this.tamaraService.refundOrder({
        orderId: payment.externalId,
        amount: payment.amount,
        currency: payment.currency as TamaraCurrency,
        comment: reasonNote,
      });
    } else {
      throw new BadRequestException(
        `Unsupported payment provider for refund: ${payment.provider}`,
      );
    }
    await this.prisma.paymentIntent.update({
      where: { id: payment.id },
      data: { status: PaymentStatus.REFUNDED },
    });
  }

  @Patch('seller-orders/:sellerOrderId/fulfillment')
  @Roles('ADMIN', 'FULFILLMENT_OPERATOR')
  async updateSellerOrderFulfillment(
    @Param('sellerOrderId') sellerOrderId: string,
    @Body() body: UpdateSellerOrderFulfillmentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (
      body.status === undefined &&
      body.trackingNumber === undefined &&
      body.carrier === undefined &&
      body.trackingUrl === undefined
    ) {
      throw new BadRequestException(
        'Provide a delivery status or shipment details',
      );
    }

    return this.sellerOrderFulfillment.update(
      sellerOrderId,
      {
        status: body.status,
        trackingNumber: body.trackingNumber,
        carrier: body.carrier,
        trackingUrl: body.trackingUrl,
      },
      { type: user.role, id: user.userId },
    );
  }

  @Get('stores')
  async getStores() {
    return {
      stores: REALTRACK_MARKETPLACE_SELLERS.map((s) => ({
        slug: s.key,
        id: s.storeId,
        name: s.name,
        storeSlug: s.storeSlug,
      })),
    };
  }

  @Post('sync/realtrack/:storeSlug')
  async triggerRealTrackSync(
    @Param('storeSlug') storeSlug: string,
    @Body('page') page?: number,
  ) {
    this.logger.log(`Triggering manual sync for store: ${storeSlug}`);
    const target = resolveRealTrackSyncTarget({ storeSlug });

    const job = await this.ingestionQueue.add('sync-store', {
      storeId: target.storeId,
      storeSlug: target.storeSlug || target.key,
      page: page || 1,
    });

    return {
      message: `Sync job queued for ${target.name} only`,
      jobId: job.id,
      storeSlug: target.key,
      storeId: target.storeId,
      seller: target.name,
    };
  }

  @Post('sync/marketplace/:marketplaceId')
  async triggerMarketplaceSync(
    @Param('marketplaceId') marketplaceId: string,
    @Body('page') page?: number,
  ) {
    this.logger.log(`Triggering marketplace sync for: ${marketplaceId}`);

    const job = await this.ingestionQueue.add('sync-marketplace', {
      marketplaceId,
      page: page || 1,
    });

    return {
      message: 'Marketplace sync job queued successfully',
      jobId: job.id,
      marketplaceId,
    };
  }

  @Post('sync/all-us')
  async triggerAllUSSync() {
    this.logger.log(
      'Triggering marketplace RealTrack sync (Salvage + Blackline only)',
    );

    // Check if a sync is already running
    const activeRunId = await this.redis.get('sync:activeRunId');
    if (activeRunId) {
      return {
        message: 'Sync already in progress',
        syncRunId: activeRunId,
        monitorUrl: `/operations/sync/progress/${activeRunId}`,
      };
    }

    const job = await this.ingestionQueue.add('sync-marketplace-realtrack', {});

    return {
      message:
        'Marketplace RealTrack sync queued for Salvage Auto Parts and Blackline Auto Parts only',
      jobId: job.id,
      stores: REALTRACK_MARKETPLACE_SELLERS.map((s) => ({
        name: s.name,
        storeId: s.storeId,
      })),
      monitor:
        'GET /operations/sync/progress/:syncRunId (runId appears in worker logs)',
    };
  }

  @Get('sync/progress/:syncRunId')
  async getSyncProgress(@Param('syncRunId') syncRunId: string) {
    const stores = REALTRACK_MARKETPLACE_SELLERS;
    const progress: Record<string, any> = {};

    for (const store of stores) {
      const key = `sync:progress:${syncRunId}:${store.storeId}`;
      const data = await this.redis.hgetall(key);
      const lastPage = await this.redis.get(`${key}:lastPage`);
      progress[store.name] = {
        ...data,
        lastCompletedPage: lastPage ? Number(lastPage) : null,
      };
    }

    const activeRunId = await this.redis.get('sync:activeRunId');
    return {
      syncRunId,
      isActive: activeRunId === syncRunId,
      stores: progress,
    };
  }

  @Get('sync/active')
  async getActiveSync() {
    const activeRunId = await this.redis.get('sync:activeRunId');
    if (!activeRunId) {
      return { active: false, message: 'No sync running' };
    }
    // Return progress for active run
    return this.getSyncProgress(activeRunId);
  }
}
