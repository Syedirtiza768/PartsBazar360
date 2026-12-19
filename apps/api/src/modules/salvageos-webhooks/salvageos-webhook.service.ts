import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma.service';

export type SalvageOsStoreResult = 'stored' | 'duplicate';

/** Stores verified SalvageOS events. Business processing is a separate step. */
@Injectable()
export class SalvageOsWebhookService {
  private readonly logger = new Logger(SalvageOsWebhookService.name);

  constructor(private readonly prisma: PrismaService) {}

  async store(input: {
    eventId: string;
    eventType: string;
    payload: Prisma.InputJsonValue;
  }): Promise<SalvageOsStoreResult> {
    try {
      await this.prisma.salvageOsWebhookEvent.create({
        data: {
          eventId: input.eventId,
          eventType: input.eventType,
          payload: input.payload,
        },
      });
      return 'stored';
    } catch (error) {
      if ((error as { code?: string })?.code === 'P2002') {
        this.logger.log(`Duplicate SalvageOS event ${input.eventId} ignored`);
        return 'duplicate';
      }
      throw error;
    }
  }
}
