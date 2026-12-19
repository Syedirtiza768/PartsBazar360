import { Module } from '@nestjs/common';
import { SalvageOsWebhookController } from './salvageos-webhook.controller';
import { SalvageOsWebhookService } from './salvageos-webhook.service';

@Module({
  controllers: [SalvageOsWebhookController],
  providers: [SalvageOsWebhookService],
})
export class SalvageOsWebhookModule {}
