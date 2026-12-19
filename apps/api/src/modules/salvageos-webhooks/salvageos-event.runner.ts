import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { SalvageOsEventProcessor } from './salvageos-event.processor';

const TICK_MS = Number(process.env.SALVAGEOS_EVENTS_TICK_MS || 10_000);
const RECOVER_EVERY_TICKS = 30;

/**
 * Applies stored SalvageOS events on an interval, in the worker process only
 * (same convention as the search outbox runner), and only while
 * SALVAGEOS_WEBHOOKS_ENABLED=true.
 */
@Injectable()
export class SalvageOsEventRunner implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SalvageOsEventRunner.name);
  private timer?: NodeJS.Timeout;
  private ticks = 0;
  private running = false;

  constructor(private readonly processor: SalvageOsEventProcessor) {}

  private get enabled(): boolean {
    return (
      process.env.SALVAGEOS_WEBHOOKS_ENABLED === 'true' &&
      process.env.RUN_INGESTION_WORKER === '1'
    );
  }

  onModuleInit(): void {
    if (!this.enabled) return;
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    this.timer.unref?.();
    this.logger.log(`SalvageOS event runner started (every ${TICK_MS}ms)`);
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      if (this.ticks++ % RECOVER_EVERY_TICKS === 0) {
        await this.processor.recoverStuck();
      }
      const result = await this.processor.processPending();
      if (result.processed || result.failed) {
        this.logger.log(
          `SalvageOS events: processed=${result.processed} failed=${result.failed}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `SalvageOS event tick failed: ${(error as Error)?.message}`,
      );
    } finally {
      this.running = false;
    }
  }
}
