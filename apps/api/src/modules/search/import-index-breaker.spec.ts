import { performance } from 'node:perf_hooks';
import { errors } from '@opensearch-project/opensearch';
import {
  IMPORT_INDEX_DEADLINE_MS,
  IMPORT_INDEX_REQUEST_OPTIONS,
  IndexBreaker,
  isIndexOutage,
  withDeadline,
} from './import-index-breaker';

/** A clock the test moves by hand. */
function clock() {
  let t = 0;
  return {
    now: () => t,
    advance: (ms: number) => {
      t += ms;
    },
  };
}

const ok = () => Promise.resolve();

/** The client's own timeout error: the index did not answer in time. */
const outage = () =>
  Promise.reject(new errors.TimeoutError('Request timed out', {} as any));

/** The index answered, and rejected this document. */
const rejected = () =>
  Promise.reject(
    new errors.ResponseError({
      statusCode: 400,
      body: { error: { type: 'mapper_parsing_exception' } },
      headers: {},
    } as any),
  );

/** A bug while building the document, before any request is made. */
const bug = () =>
  Promise.reject(
    new TypeError('(part.compatibility || []).map is not a function'),
  );

describe('isIndexOutage', () => {
  it('is true for a timeout, a lost connection, a missed deadline, and a request-timeout, throttling or server-error status', () => {
    expect(
      isIndexOutage(new errors.TimeoutError('Request timed out', {} as any)),
    ).toBe(true);
    expect(
      isIndexOutage(new errors.ConnectionError('socket hang up', {} as any)),
    ).toBe(true);
    expect(
      isIndexOutage(
        new errors.NoLivingConnectionsError('no living connections', {} as any),
      ),
    ).toBe(true);
    expect(
      isIndexOutage(Object.assign(new Error('late'), { name: 'IndexDeadlineExceeded' })),
    ).toBe(true);
    for (const statusCode of [408, 429, 500, 503]) {
      expect(
        isIndexOutage(
          new errors.ResponseError({ statusCode, body: {}, headers: {} } as any),
        ),
      ).toBe(true);
    }
  });

  it('is false for a document the index rejects, a 403 or 404 answer, a document that cannot be serialised, and a bug', () => {
    for (const statusCode of [400, 403, 404, 409]) {
      expect(
        isIndexOutage(
          new errors.ResponseError({ statusCode, body: {}, headers: {} } as any),
        ),
      ).toBe(false);
    }
    expect(
      isIndexOutage(
        new errors.SerializationError('Cannot serialise the document', {} as any),
      ),
    ).toBe(false);
    expect(isIndexOutage(new TypeError('x is not a function'))).toBe(false);
    expect(isIndexOutage('timed out')).toBe(false);
    expect(isIndexOutage(undefined)).toBe(false);
  });
});

describe('withDeadline', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('resolves with the write when it settles before the deadline', async () => {
    await expect(withDeadline(Promise.resolve('done'), 1_000)).resolves.toBe(
      'done',
    );
  });

  it('lets a write through that settles before the deadline, even after time has passed', async () => {
    jest.useFakeTimers();
    const work = new Promise<string>((resolve) =>
      setTimeout(() => resolve('done'), 500),
    );
    const pending = withDeadline(work, 1_000);

    jest.advanceTimersByTime(500);

    await expect(pending).resolves.toBe('done');
  });

  it('rejects with an outage when the write has not settled by the deadline', async () => {
    jest.useFakeTimers();
    const pending = withDeadline(new Promise(() => undefined), 1_000);

    jest.advanceTimersByTime(1_000);

    const error = await pending.catch((e) => e);
    expect(error).toMatchObject({ name: 'IndexDeadlineExceeded' });
    expect(isIndexOutage(error)).toBe(true);
  });

  it('clears its timer once the write settles, so no deadline fires later', async () => {
    jest.useFakeTimers();

    await withDeadline(Promise.resolve('done'), 1_000);

    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('IndexBreaker', () => {
  it('reports a successful write as indexed', async () => {
    const breaker = new IndexBreaker(5, 60_000, clock().now);

    expect(await breaker.run(ok)).toBe('indexed');
    expect(breaker.counts).toEqual({ indexed: 1, failed: 0, skipped: 0 });
  });

  it('stays closed below the threshold, and a success resets the streak', async () => {
    const breaker = new IndexBreaker(5, 60_000, clock().now);

    for (let i = 0; i < 4; i++) expect(await breaker.run(outage)).toBe('failed');
    expect(await breaker.run(ok)).toBe('indexed');
    for (let i = 0; i < 4; i++) expect(await breaker.run(outage)).toBe('failed');

    expect(breaker.isOpen).toBe(false);
    expect(breaker.counts).toEqual({ indexed: 1, failed: 8, skipped: 0 });
  });

  it('opens after five outages in a row, then skips without calling the write', async () => {
    const breaker = new IndexBreaker(5, 60_000, clock().now);
    for (let i = 0; i < 5; i++) await breaker.run(outage);

    expect(breaker.isOpen).toBe(true);
    const write = jest.fn(ok);
    expect(await breaker.run(write)).toBe('skipped');
    expect(write).not.toHaveBeenCalled();
    expect(breaker.counts.skipped).toBe(1);
  });

  it('probes once per interval, and closes when the probe succeeds', async () => {
    const c = clock();
    const breaker = new IndexBreaker(5, 60_000, c.now);
    for (let i = 0; i < 5; i++) await breaker.run(outage);

    c.advance(59_999);
    expect(await breaker.run(ok)).toBe('skipped');
    c.advance(1);
    expect(await breaker.run(ok)).toBe('indexed');

    expect(breaker.isOpen).toBe(false);
    expect(await breaker.run(ok)).toBe('indexed');
  });

  it('a failed probe that is an outage keeps the breaker open for another interval', async () => {
    const c = clock();
    const breaker = new IndexBreaker(5, 60_000, c.now);
    for (let i = 0; i < 5; i++) await breaker.run(outage);

    c.advance(60_000);
    expect(await breaker.run(outage)).toBe('failed');
    expect(breaker.isOpen).toBe(true);

    c.advance(59_999);
    expect(await breaker.run(ok)).toBe('skipped');
  });

  it('a probe that takes time sets the next window from when it failed, not from when it started', async () => {
    const c = clock();
    const breaker = new IndexBreaker(5, 60_000, c.now);
    for (let i = 0; i < 5; i++) await breaker.run(outage);

    c.advance(60_000);
    // The probe takes 10 seconds, then fails as an outage: the next window starts at the failure.
    const slowProbe = () => {
      c.advance(10_000);
      return Promise.reject(
        new errors.TimeoutError('Request timed out', {} as any),
      );
    };
    expect(await breaker.run(slowProbe)).toBe('failed');

    c.advance(59_999);
    expect(await breaker.run(ok)).toBe('skipped');
    c.advance(1);
    expect(await breaker.run(ok)).toBe('indexed');
  });

  it('a probe that fails for another reason leaves the breaker open, and the next write is probed at once', async () => {
    const c = clock();
    const breaker = new IndexBreaker(5, 60_000, c.now);
    for (let i = 0; i < 5; i++) await breaker.run(outage);

    c.advance(60_000);
    expect(await breaker.run(bug)).toBe('failed');
    expect(breaker.isOpen).toBe(true);

    // No time has passed, and the probe said nothing about the index, so the next write is probed.
    expect(await breaker.run(ok)).toBe('indexed');
    expect(breaker.isOpen).toBe(false);
  });

  it('a rejected document or a bug never opens the breaker, however many there are', async () => {
    const breaker = new IndexBreaker(5, 60_000, clock().now);
    for (let i = 0; i < 20; i++) {
      expect(await breaker.run(i % 2 ? rejected : bug)).toBe('failed');
    }

    expect(breaker.isOpen).toBe(false);
    expect(await breaker.run(ok)).toBe('indexed');
    expect(breaker.counts).toEqual({ indexed: 1, failed: 20, skipped: 0 });
  });

  it('a document failure between outages leaves the outage streak as it was', async () => {
    const breaker = new IndexBreaker(5, 60_000, clock().now);
    for (let i = 0; i < 4; i++) await breaker.run(outage);

    await breaker.run(bug);
    expect(breaker.isOpen).toBe(false);

    await breaker.run(outage);
    expect(breaker.isOpen).toBe(true);
  });

  it('passes each failure to onFailure with its error; successes and skips are not reported', async () => {
    const onFailure = jest.fn();
    const breaker = new IndexBreaker(1, 60_000, clock().now);
    const error = new errors.TimeoutError('Request timed out', {} as any);

    await breaker.run(ok, onFailure);
    expect(onFailure).not.toHaveBeenCalled();

    await breaker.run(() => Promise.reject(error), onFailure);
    expect(onFailure).toHaveBeenCalledTimes(1);
    expect(onFailure).toHaveBeenCalledWith(error);

    // The breaker is open now: this write is skipped, which is not a failure.
    expect(await breaker.run(ok, onFailure)).toBe('skipped');
    expect(onFailure).toHaveBeenCalledTimes(1);
  });

  it('passes a failure that is not an outage to onFailure, so the caller can log it', async () => {
    const onFailure = jest.fn();
    const breaker = new IndexBreaker(5, 60_000, clock().now);
    const error = new TypeError(
      '(part.compatibility || []).map is not a function',
    );

    expect(await breaker.run(() => Promise.reject(error), onFailure)).toBe(
      'failed',
    );
    expect(onFailure).toHaveBeenCalledWith(error);
  });

  it('the import defaults open after five outages and probe once a minute, on a monotonic clock', async () => {
    let t = 1_000_000;
    const now = jest.spyOn(performance, 'now').mockImplementation(() => t);
    try {
      const breaker = new IndexBreaker();
      for (let i = 0; i < 5; i++) await breaker.run(outage);
      expect(breaker.isOpen).toBe(true);

      t += 59_999;
      expect(await breaker.run(ok)).toBe('skipped');
      t += 1;
      expect(await breaker.run(ok)).toBe('indexed');
    } finally {
      now.mockRestore();
    }
  });

  it('bounds an import write to 10 seconds per request, with no retries, and the same deadline on our side', () => {
    expect(IMPORT_INDEX_REQUEST_OPTIONS).toEqual({
      requestTimeout: 10_000,
      maxRetries: 0,
    });
    expect(IMPORT_INDEX_DEADLINE_MS).toBe(IMPORT_INDEX_REQUEST_OPTIONS.requestTimeout);
  });
});
