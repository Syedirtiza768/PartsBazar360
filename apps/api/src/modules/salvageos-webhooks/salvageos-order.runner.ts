import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { SalvageOsClient } from './salvageos.client';
import {
  SalvageOsOrderSender,
  readSalvageOsOrderConfig,
  type SalvageOsOrderConfig,
} from './salvageos-order.sender';

const TICK_MS = Number(process.env.SALVAGEOS_ORDERS_TICK_MS || 15_000);

/**
 * Sends paid orders to SalvageOS on an interval, in the worker process only.
 * Off unless SALVAGEOS_ORDERS_ENABLED=true and SALVAGEOS_API_URL,
 * SALVAGEOS_API_KEY, SALVAGEOS_SELLER_IDS and SALVAGEOS_ORDERS_SINCE are set.
 */
@Injectable()
export class SalvageOsOrderRunner implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SalvageOsOrderRunner.name);
  private timer?: NodeJS.Timeout;
  private running = false;
  private config: SalvageOsOrderConfig | null = null;

  constructor(
    private readonly sender: SalvageOsOrderSender,
    private readonly client: SalvageOsClient,
  ) {}

  onModuleInit(): void {
    if (
      process.env.SALVAGEOS_ORDERS_ENABLED !== 'true' ||
      process.env.RUN_INGESTION_WORKER !== '1'
    ) {
      return;
    }
    this.config = readSalvageOsOrderConfig();
    if (!this.config || !this.client.configured) {
      this.logger.warn(
        'SALVAGEOS_ORDERS_ENABLED is true but SALVAGEOS_API_URL, SALVAGEOS_API_KEY, ' +
          'SALVAGEOS_SELLER_IDS or SALVAGEOS_ORDERS_SINCE is missing; not sending orders',
      );
      return;
    }
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    this.timer.unref?.();
    this.logger.log(
      `SalvageOS order runner started for ${this.config.sellerIds.length} seller(s), ` +
        `orders since ${this.config.since.toISOString()}`,
    );
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick(): Promise<void> {
    if (this.running || !this.config) return;
    this.running = true;
    try {
      const queued = await this.sender.enqueueEligible(this.config);
      const sent = await this.sender.sendDue();
      const flagged = await this.sender.markCancellations(this.config);
      const cancels = await this.sender.sendCancellations();
      const activity = [
        queued,
        sent.sent,
        sent.retrying,
        sent.exceptions,
        sent.skipped,
        flagged,
        cancels.cancelled,
        cancels.refused,
        cancels.failed,
        cancels.retrying,
      ].some((n) => n > 0);
      if (activity) {
        this.logger.log(
          `SalvageOS orders: queued=${queued} sent=${sent.sent} retrying=${sent.retrying} ` +
            `exceptions=${sent.exceptions} skipped=${sent.skipped} | cancels: flagged=${flagged} ` +
            `done=${cancels.cancelled} refused=${cancels.refused} failed=${cancels.failed} ` +
            `retrying=${cancels.retrying}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `SalvageOS order tick failed: ${(error as Error)?.message}`,
      );
    } finally {
      this.running = false;
    }
  }
}
