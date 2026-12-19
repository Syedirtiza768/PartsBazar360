import { Module } from '@nestjs/common';
import { OrderModule } from '../order/order.module';
import { SalvageOsEventProcessor } from './salvageos-event.processor';
import { SalvageOsEventRunner } from './salvageos-event.runner';
import { SalvageOsClient } from './salvageos.client';
import { SalvageOsOrderSender } from './salvageos-order.sender';
import { SalvageOsOrderRunner } from './salvageos-order.runner';
import { SalvageOsWebhookController } from './salvageos-webhook.controller';
import { SalvageOsWebhookService } from './salvageos-webhook.service';

@Module({
  imports: [OrderModule],
  controllers: [SalvageOsWebhookController],
  providers: [
    SalvageOsWebhookService,
    SalvageOsEventProcessor,
    SalvageOsEventRunner,
    SalvageOsClient,
    SalvageOsOrderSender,
    SalvageOsOrderRunner,
  ],
})
export class SalvageOsWebhookModule {}
