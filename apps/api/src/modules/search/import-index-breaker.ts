import { performance } from 'node:perf_hooks';

/**
 * Bounds the legacy search index writes made during an import (PB-D-19).
 *
 * Each write has a deadline of IMPORT_INDEX_DEADLINE_MS on our side (withDeadline). The client's own
 * request timeout is set to the same value, but it does not cover a response body that stalls after
 * its headers, so the deadline is what bounds the call. The breaker belongs to one run. Only an index
 * outage counts toward opening it: a timeout, a lost connection, a missed deadline, or a request-
 * timeout, throttling or server-error status. After `failuresToOpen` outages in a row, the rest of the
 * run skips the index, except one probe write per `probeIntervalMs` that checks whether the index is
 * answering again. A probe that is an outage re-arms the interval. A document the index rejects, or a
 * bug while building one, is counted and logged but says nothing about the index: it never opens the
 * breaker and never delays a probe. A skipped or failed write never fails the import; the run reports
 * its counts, and reindex-legacy rebuilds the parts it did not write.
 */

/**
 * The longest one legacy index write may take, measured on our side. The client's request timeout is
 * set to the same value, and retries are off, because a missed write is rebuilt by reindex-legacy. A
 * timed-out write may still have landed on the index, and the rebuild covers that too.
 */
export const IMPORT_INDEX_DEADLINE_MS = 10_000;

export const IMPORT_INDEX_REQUEST_OPTIONS: {
  requestTimeout: number;
  maxRetries: number;
} = { requestTimeout: IMPORT_INDEX_DEADLINE_MS, maxRetries: 0 };

/** The error name withDeadline gives a write that has not settled in time. */
const DEADLINE_ERROR_NAME = 'IndexDeadlineExceeded';

/** Errors that mean the index did not answer in time, or could not be reached. */
const OUTAGE_ERROR_NAMES = new Set([
  'TimeoutError',
  'ConnectionError',
  'NoLivingConnectionsError',
  DEADLINE_ERROR_NAME,
]);

/**
 * Resolves or rejects with `work`, but rejects with a deadline error if `work` has not settled after
 * `deadlineMs`. The request keeps running, and its outcome is ignored once the deadline has won. The
 * timer is cleared when `work` settles, so no deadline fires later.
 */
export function withDeadline<T>(work: Promise<T>, deadlineMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      const error = new Error(
        `The legacy index did not answer within ${deadlineMs} ms`,
      );
      error.name = DEADLINE_ERROR_NAME;
      reject(error);
    }, deadlineMs);
  });
  return Promise.race([work, deadline]).finally(() => clearTimeout(timer));
}

/**
 * True when a failed write says the index is not answering. That is a client timeout or a lost
 * connection, a missed deadline, or a response with a request-timeout (408), throttling (429) or
 * server-error (5xx) status. Any other response is an answer from the index: a rejected document, a
 * 403 (for example a write block or a missing permission), or a 404. A document the client cannot
 * serialise, and a bug while building the document, are not outages either. Matched by name and duck
 * typing, so an error from another module realm still counts.
 */
export function isIndexOutage(error: unknown): boolean {
  const { name, meta } = (error ?? {}) as {
    name?: unknown;
    meta?: { statusCode?: unknown };
  };
  if (typeof name !== 'string') return false;
  if (OUTAGE_ERROR_NAMES.has(name)) return true;
  if (name !== 'ResponseError') return false;
  const status = meta?.statusCode;
  return (
    status === 408 ||
    status === 429 ||
    (typeof status === 'number' && status >= 500)
  );
}

export type IndexOutcome = 'indexed' | 'failed' | 'skipped';

export class IndexBreaker {
  readonly counts = { indexed: 0, failed: 0, skipped: 0 };
  private consecutiveOutages = 0;
  private open = false;
  private nextProbeAt = 0;

  constructor(
    private readonly failuresToOpen = 5,
    private readonly probeIntervalMs = 60_000,
    // A monotonic clock: a wall-clock correction must not stretch or cut short the probe window.
    private readonly now: () => number = () => performance.now(),
  ) {}

  /**
   * Runs one index write unless the breaker is open. Never throws: a failure is counted and
   * passed to `onFailure`, so the caller decides what to log.
   */
  async run(
    write: () => Promise<unknown>,
    onFailure?: (error: unknown) => void,
  ): Promise<IndexOutcome> {
    if (this.open && this.now() < this.nextProbeAt) {
      this.counts.skipped += 1;
      return 'skipped';
    }
    try {
      await write();
      this.open = false;
      this.consecutiveOutages = 0;
      this.counts.indexed += 1;
      return 'indexed';
    } catch (error) {
      this.counts.failed += 1;
      if (isIndexOutage(error)) {
        this.consecutiveOutages += 1;
        if (this.open || this.consecutiveOutages >= this.failuresToOpen) {
          this.open = true;
          this.nextProbeAt = this.now() + this.probeIntervalMs;
        }
      }
      // Any other failure says nothing about the index, so the breaker and its probe timer stay as
      // they are. While open, the next write is then probed at once, and at most one request is lost.
      onFailure?.(error);
      return 'failed';
    }
  }

  /** True while writes are being skipped. */
  get isOpen(): boolean {
    return this.open;
  }
}
