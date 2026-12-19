import { Module } from '@nestjs/common';
import { OrderService } from './order.service';
import { OrderStatusService } from './order-status.service';
import { OrderNotificationService } from './order-notification.service';
import { SellerOrderFulfillmentService } from './seller-order-fulfillment.service';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [AuditModule],
  providers: [
    OrderService,
    OrderStatusService,
    OrderNotificationService,
    SellerOrderFulfillmentService,
  ],
  exports: [
    OrderService,
    OrderStatusService,
    OrderNotificationService,
    SellerOrderFulfillmentService,
  ],
})
export class OrderModule {}
