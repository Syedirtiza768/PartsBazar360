import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { PartAlertsService } from './part-alerts.service';

const TICK_MS = Number(process.env.PART_ALERTS_TICK_MS || 5 * 60 * 1000);

/**
 * Checks buyers' part alerts on an interval, in the worker process only.
 *
 * Off unless PART_ALERTS_ENABLED=true: with it off, buyers can still set and
 * remove alerts and nothing is sent. Turn it on once the email sender (and the
 * SMS provider, for accounts with no email) is working in that environment.
 */
@Injectable()
export class PartAlertsRunner implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PartAlertsRunner.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(private readonly alerts: PartAlertsService) {}

  onModuleInit(): void {
    if (
      process.env.PART_ALERTS_ENABLED !== 'true' ||
      process.env.RUN_INGESTION_WORKER !== '1'
    ) {
      return;
    }
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    this.timer.unref?.();
    this.logger.log('Part alert runner started');
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const result = await this.alerts.checkDue();
      if (result.notified || result.failed) {
        this.logger.log(
          `Part alerts: ${result.checked} checked, ${result.notified} notified, ` +
            `${result.finished} finished, ${result.failed} failed`,
        );
      }
    } catch (error) {
      this.logger.error(`Part alert tick failed: ${(error as Error)?.message || error}`);
    } finally {
      this.running = false;
    }
  }
}
