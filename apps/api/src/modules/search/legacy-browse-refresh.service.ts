import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { PrismaService } from '../../prisma.service';
import { OpenSearchService } from './opensearch.service';
import {
  queueBrowseRefreshParts,
  queueBrowseRefreshSeller,
} from './browse-refresh-queue.util';

export {
  BROWSE_REFRESH_PARTS_JOB,
  BROWSE_REFRESH_SELLER_JOB,
} from './browse-refresh-queue.util';

const SELLER_BATCH_SIZE = 200;

/**
 * What the legacy browse document reads from a part besides its own columns: its
 * part numbers and its fitment rows. The writer keeps only the verified rows, and it
 * needs the evidence fields to decide which those are. Every rebuild of a document
 * must load these, or vehicle search loses the part.
 */
export const LEGACY_BROWSE_PART_INCLUDE = {
  partNumbers: true,
  fitments: {
    select: {
      vehicleConfigId: true,
      evidenceLevel: true,
      confidence: true,
      source: true,
    },
  },
};

/**
 * What the browse document reads from each offer besides its own columns: its seller
 * and its stock rows. An offer's stock is the sum of its rows, as the cart counts it.
 * The writer needs both to decide whether an offer may be shown.
 */
export const LEGACY_BROWSE_OFFER_INCLUDE = {
  seller: true,
  inventory: { select: { quantity: true } },
};

/**
 * Rebuilds the legacy browse document (`canonical_parts`, which `/search/parts`
 * reads) for parts, from their database state.
 *
 * The document is built from every offer the part has, so each seller's offer is
 * kept in its own right. The writer then keeps only offers that are ACTIVE, sold by
 * an ACTIVE seller, and in stock. An ended offer, an offer from a suspended seller,
 * or an offer that has sold out therefore leaves browse as soon as its part is
 * rebuilt. A part with no offer left to show loses its document.
 */
@Injectable()
export class LegacyBrowseRefreshService {
  private readonly logger = new Logger(LegacyBrowseRefreshService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly opensearch: OpenSearchService,
    @InjectQueue('ingestion') private readonly queue: Queue,
  ) {}

  /**
   * Queues a rebuild of these parts on the `ingestion` queue, in jobs of 500 parts.
   * A queued job survives a restart and retries while OpenSearch is down, which an
   * inline rebuild does not. Returns the number of distinct parts queued.
   */
  async enqueueParts(partIds: string[]): Promise<number> {
    return queueBrowseRefreshParts(this.queue, partIds);
  }

  /** Queues a rebuild of every part this seller has an offer on. */
  async enqueueSeller(sellerId: string): Promise<void> {
    await queueBrowseRefreshSeller(this.queue, sellerId);
  }

  /** A part's offers with their sellers and stock rows, for the browse document. Prices are numbers. */
  async loadBrowseOffers(partId: string) {
    const offers = await this.prisma.sellerOffer.findMany({
      where: { canonicalPartId: partId },
      include: LEGACY_BROWSE_OFFER_INCLUDE,
    });
    return offers.map((offer) => ({
      ...offer,
      price: offer.price == null ? null : Number(offer.price),
    }));
  }

  /**
   * Rebuilds the browse document of each part from the database. Every part is
   * attempted. If any failed, the call throws once at the end so the job is
   * retried. Parts that were written before the failure are written again.
   */
  async refreshParts(
    partIds: string[],
  ): Promise<{ indexed: number; removed: number }> {
    let indexed = 0;
    let removed = 0;
    const failed: string[] = [];
    for (const partId of [...new Set(partIds)]) {
      try {
        const part = await this.prisma.canonicalPart.findUnique({
          where: { id: partId },
          include: LEGACY_BROWSE_PART_INCLUDE,
        });
        if (part) {
          await this.opensearch.indexPart(
            { ...part, offers: await this.loadBrowseOffers(partId) },
            { throwOnError: true },
          );
          indexed++;
        } else {
          await this.opensearch.removePart(partId, { throwOnError: true });
          removed++;
        }
      } catch (error) {
        failed.push(partId);
        this.logger.warn(
          `Browse refresh failed for part ${partId}: ${(error as Error).message}`,
        );
      }
    }
    if (failed.length > 0) {
      throw new Error(
        `Browse refresh failed for ${failed.length} part(s); first: ${failed[0]}`,
      );
    }
    return { indexed, removed };
  }

  /**
   * For operator scripts: rebuilds each part on its own, keeps going past a failure,
   * and returns the failed part ids so the script can name them in its report. Unlike
   * `refreshParts`, it does not throw, because the operator reads the report.
   */
  async refreshEach(
    partIds: string[],
  ): Promise<{ indexed: number; removed: number; failed: string[] }> {
    let indexed = 0;
    let removed = 0;
    const failed: string[] = [];
    for (const partId of [...new Set(partIds)]) {
      try {
        const result = await this.refreshParts([partId]);
        indexed += result.indexed;
        removed += result.removed;
      } catch {
        failed.push(partId);
      }
    }
    return { indexed, removed, failed };
  }

  /** Rebuilds the browse document of every part this seller has an offer on, in batches. */
  async refreshSeller(sellerId: string): Promise<{ parts: number }> {
    let cursor: string | undefined;
    let parts = 0;
    for (;;) {
      const batch = await this.prisma.canonicalPart.findMany({
        where: { offers: { some: { sellerId } } },
        select: { id: true },
        orderBy: { id: 'asc' },
        take: SELLER_BATCH_SIZE,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      if (batch.length === 0) break;
      await this.refreshParts(batch.map((part) => part.id));
      parts += batch.length;
      cursor = batch[batch.length - 1].id;
    }
    this.logger.log(`Browse refresh for seller ${sellerId}: ${parts} part(s)`);
    return { parts };
  }
}
