import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { CheckoutService } from './checkout.service';
import { CheckoutController } from './checkout.controller';
import { ShippingService } from './shipping.service';
import { StripeService } from './stripe.service';
import { TamaraService } from './tamara.service';
import { PaymentSettingsService } from './payment-settings.service';
import { CartModule } from '../cart/cart.module';
import { InventoryModule } from '../inventory/inventory.module';
import { OrderModule } from '../order/order.module';
import { AuthModule } from '../auth/auth.module';
import { CheckoutIdentityService } from './checkout-identity.service';
import { SmsModule } from '../sms/sms.module';

@Module({
  imports: [
    CartModule,
    InventoryModule,
    OrderModule,
    AuthModule,
    SmsModule,
    BullModule.registerQueue({ name: 'ingestion' }),
  ],
  providers: [
    CheckoutService,
    CheckoutIdentityService,
    ShippingService,
    StripeService,
    TamaraService,
    PaymentSettingsService,
  ],
  controllers: [CheckoutController],
  exports: [
    ShippingService,
    StripeService,
    TamaraService,
    PaymentSettingsService,
  ],
})
export class CheckoutModule {}
