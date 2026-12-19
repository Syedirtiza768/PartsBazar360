import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { OrderModule } from '../order/order.module';
import { SearchModule } from '../search/search.module';
import { SalvageOsInventoryService } from './salvageos-inventory.service';
import { SalvageOsAdminController } from './salvageos-admin.controller';
import { SalvageOsEventProcessor } from './salvageos-event.processor';
import { SalvageOsEventRunner } from './salvageos-event.runner';
import { SalvageOsClient } from './salvageos.client';
import { SalvageOsOrderSender } from './salvageos-order.sender';
import { SalvageOsOrderRunner } from './salvageos-order.runner';
import { SalvageOsWebhookController } from './salvageos-webhook.controller';
import { SalvageOsWebhookService } from './salvageos-webhook.service';

@Module({
  imports: [OrderModule, AuthModule, AuditModule, SearchModule],
  controllers: [SalvageOsWebhookController, SalvageOsAdminController],
  providers: [
    SalvageOsWebhookService,
    SalvageOsEventProcessor,
    SalvageOsInventoryService,
    SalvageOsEventRunner,
    SalvageOsClient,
    SalvageOsOrderSender,
    SalvageOsOrderRunner,
  ],
})
export class SalvageOsWebhookModule {}
