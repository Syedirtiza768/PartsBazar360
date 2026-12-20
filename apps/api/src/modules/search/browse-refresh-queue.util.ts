import { Logger } from '@nestjs/common';
import { JobsOptions, Queue } from 'bullmq';

/**
 * Job names on the `ingestion` queue. The worker runs them, so a browse document
 * is rebuilt even when OpenSearch was down at the moment of the change.
 *
 * These helpers take the queue as an argument and import nothing else from the
 * search module. That lets a module that cannot import SearchModule (CheckoutModule
 * is imported by it) queue rebuilds too.
 */
export const BROWSE_REFRESH_PARTS_JOB = 'browse-refresh-parts';
export const BROWSE_REFRESH_SELLER_JOB = 'browse-refresh-seller';

/** Parts per queued job. */
export const BROWSE_REFRESH_PARTS_PER_JOB = 500;

/** Retries a rebuild job when OpenSearch is down, and keeps no finished jobs. */
export const BROWSE_REFRESH_JOB_OPTIONS: JobsOptions = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 5000 },
  removeOnComplete: true,
};

/**
 * Queues a rebuild of these parts, in jobs of 500 parts. A queued job survives a
 * restart and retries while OpenSearch is down, which an inline rebuild does not.
 * Returns the number of distinct parts queued.
 */
export async function queueBrowseRefreshParts(
  queue: Queue,
  partIds: string[],
): Promise<number> {
  const unique = [...new Set(partIds)];
  for (let i = 0; i < unique.length; i += BROWSE_REFRESH_PARTS_PER_JOB) {
    await queue.add(
      BROWSE_REFRESH_PARTS_JOB,
      { partIds: unique.slice(i, i + BROWSE_REFRESH_PARTS_PER_JOB) },
      BROWSE_REFRESH_JOB_OPTIONS,
    );
  }
  return unique.length;
}

/** Queues a rebuild of every part this seller has an offer on. */
export async function queueBrowseRefreshSeller(
  queue: Queue,
  sellerId: string,
): Promise<void> {
  await queue.add(
    BROWSE_REFRESH_SELLER_JOB,
    { sellerId },
    BROWSE_REFRESH_JOB_OPTIONS,
  );
}

/**
 * For a write that has already committed, such as a checkout or a restock. The
 * stock has changed, so the rebuild must be queued, but a failure to queue it is
 * logged and not thrown: the commit has happened and must not be reported as failed.
 * The browse document then stays stale until that part is next rebuilt.
 */
export async function queueBrowseRefreshAfterCommit(
  queue: Queue,
  partIds: string[],
  logger: Logger,
  reason: string,
): Promise<void> {
  if (partIds.length === 0) return;
  try {
    await queueBrowseRefreshParts(queue, partIds);
  } catch (error) {
    logger.error(
      `Browse refresh not queued after ${reason} for ${partIds.length} part(s): ${(error as Error).message}`,
    );
  }
}
