import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { IngestionProcessor } from './ingestion.processor';
import { MvlFitmentService } from './mvl-fitment.service';
import { IntegrationModule } from '../integration/integration.module';
import { SearchModule } from '../search/search.module';
import { PricingModule } from '../pricing/pricing.module';
import { ingestionWorkerMode } from './ingestion-worker-mode';

/**
 * The HTTP API container sets RUN_INGESTION_WORKER=0 so request latency is not
 * competed with sync jobs; a dedicated `worker` compose service runs the
 * processor instead. A reconcile CLI keeps the processor without a consumer
 * (see ingestion-worker-mode.ts).
 */
const { registersProcessor } = ingestionWorkerMode();

@Module({
  imports: [
    IntegrationModule,
    SearchModule,
    PricingModule,
    BullModule.registerQueue({
      name: 'ingestion',
    }),
  ],
  providers: [
    MvlFitmentService,
    ...(registersProcessor ? [IngestionProcessor] : []),
  ],
  exports: [
    MvlFitmentService,
    ...(registersProcessor ? [IngestionProcessor] : []),
  ],
})
export class IngestionModule {}
