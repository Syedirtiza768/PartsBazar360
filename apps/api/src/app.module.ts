import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma.module';
import { IntegrationModule } from './modules/integration/integration.module';
import { IngestionModule } from './modules/ingestion/ingestion.module';
import { OperationsModule } from './modules/operations/operations.module';
import { VehicleModule } from './modules/vehicle/vehicle.module';
import { GarageModule } from './modules/garage/garage.module';
import { AlertsModule } from './modules/alerts/alerts.module';
import { TradeModule } from './modules/trade/trade.module';
import { SearchModule } from './modules/search/search.module';
import { CartModule } from './modules/cart/cart.module';
import { OrderModule } from './modules/order/order.module';
import { CheckoutModule } from './modules/checkout/checkout.module';
import { MerchantModule } from './modules/merchant/merchant.module';
import { CatalogImportModule } from './modules/catalog-import/catalog-import.module';
import { AuthModule } from './modules/auth/auth.module';
import { ListingPipelineModule } from './modules/listing-pipeline/listing-pipeline.module';
import { EnrichmentModule } from './modules/enrichment/enrichment.module';
import { EmailModule } from './modules/email/email.module';
import { SeoModule } from './modules/seo/seo.module';
import { SmsModule } from './modules/sms/sms.module';
import { RealtrackBridgeModule } from './modules/realtrack-bridge/realtrack-bridge.module';
import { ContentModule } from './modules/content/content.module';
import { DiscountCouponModule } from './modules/discount-coupon/discount-coupon.module';
import { PaymentLinkModule } from './modules/payment-links/payment-link.module';
import { RealtrackPublishModule } from './modules/realtrack-publish/realtrack-publish.module';
import { AdvertisingModule } from './modules/advertising/advertising.module';
import { AdminListingsModule } from './modules/admin-listings/admin-listings.module';
import { SalvageOsWebhookModule } from './modules/salvageos-webhooks/salvageos-webhook.module';

@Module({
  imports: [
    PrismaModule,
    BullModule.forRoot({
      connection: {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379'),
      },
    }),
    EmailModule,
    SmsModule,
    IntegrationModule,
    IngestionModule,
    OperationsModule,
    VehicleModule,
    GarageModule,
    AlertsModule,
    TradeModule,
    SearchModule,
    CartModule,
    OrderModule,
    CheckoutModule,
    MerchantModule,
    CatalogImportModule,
    AuthModule,
    ListingPipelineModule,
    EnrichmentModule,
    SeoModule,
    RealtrackBridgeModule,
    ContentModule,
    DiscountCouponModule,
    PaymentLinkModule,
    RealtrackPublishModule,
    AdminListingsModule,
    SalvageOsWebhookModule,
    AdvertisingModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
