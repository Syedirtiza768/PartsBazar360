import { Module } from '@nestjs/common';
import { OrderModule } from '../order/order.module';
import { SalvageOsEventProcessor } from './salvageos-event.processor';
import { SalvageOsEventRunner } from './salvageos-event.runner';
import { SalvageOsWebhookController } from './salvageos-webhook.controller';
import { SalvageOsWebhookService } from './salvageos-webhook.service';

@Module({
  imports: [OrderModule],
  controllers: [SalvageOsWebhookController],
  providers: [
    SalvageOsWebhookService,
    SalvageOsEventProcessor,
    SalvageOsEventRunner,
  ],
})
export class SalvageOsWebhookModule {}
