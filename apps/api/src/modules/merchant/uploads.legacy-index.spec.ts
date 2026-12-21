import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { errors } from '@opensearch-project/opensearch';
import * as ts from 'typescript';
import {
  IMPORT_INDEX_DEADLINE_MS,
  IMPORT_INDEX_REQUEST_OPTIONS,
  IndexBreaker,
} from '../search/import-index-breaker';
import { MerchantUploadsService } from './uploads.service';

/**
 * Every import row writes its part to the legacy browse index through writeLegacyIndex (PB-D-19).
 * The write has a deadline, is bounded by the import request options, and is counted on the run's
 * breaker. An index outage is logged and counted, never thrown: the row is already saved. A document
 * the index rejects, or one that cannot be built, is logged per part and does not open the breaker.
 * Each run reports what the index did not get.
 */

const OPTS = {
  defaultPartSource: 'AFTERMARKET',
  defaultQualityTier: 'NEW',
  fileName: 'stock.csv',
  fileChecksum: 'abc',
  commitMode: 'IMMEDIATE',
};

/** The client's own timeout error: the index did not answer in time. */
const outage = () =>
  Promise.reject(new errors.TimeoutError('Request timed out', {} as any));

function build() {
  const search = { indexPart: jest.fn().mockResolvedValue(undefined) };
  const logger = { error: jest.fn(), warn: jest.fn(), log: jest.fn() };
  const prisma = {
    seller: {
      findUnique: jest.fn().mockResolvedValue({
        id: 's1',
        name: 'Seller',
        onboardingStatus: 'ACTIVE',
        warehouses: [{ id: 'w1' }],
      }),
    },
    sellerUploadJob: { update: jest.fn().mockResolvedValue({}) },
  };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const service = Object.create(
    MerchantUploadsService.prototype,
  ) as MerchantUploadsService;
  Object.assign(service, { prisma, search, logger, audit });
  return { service, search, logger, prisma };
}

const rowsNumbered = (numbers: number[]) =>
  numbers.map((rowNumber) => ({ rowNumber, raw: { sku: `A${rowNumber}` } }));

/**
 * A processRow stand-in that writes each row's part through the run's breaker, as processRow does.
 * Its arguments are (jobId, sellerId, sellerName, sellerStatus, warehouseId, row, defaults).
 */
function writingRows(service: MerchantUploadsService) {
  return jest.fn(async (...args: any[]) => {
    const row = args[5];
    const defaults = args[6];
    await service['writeLegacyIndex'](
      { id: `p${row.rowNumber}` },
      defaults.indexBreaker,
    );
    return { status: 'IMPORTED' };
  });
}

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  // A rejection is always handled by the test that makes it.
  promise.catch(() => undefined);
  return { promise, resolve, reject };
}

describe('writeLegacyIndex', () => {
  it('writes the part it is given through indexPart, with the import request options, and records the write on the run', async () => {
    const { service, search } = build();
    const breaker = new IndexBreaker();
    const part = { id: 'p1', offers: [{ id: 'o1' }] };

    await service['writeLegacyIndex'](part, breaker);

    expect(search.indexPart).toHaveBeenCalledWith(part, {
      throwOnError: true,
      requestOptions: IMPORT_INDEX_REQUEST_OPTIONS,
    });
    expect(search.indexPart.mock.calls[0][0]).toBe(part);
    expect(breaker.counts).toEqual({ indexed: 1, failed: 0, skipped: 0 });
  });

  it('a failed write is logged with its part and its stack, counted, and does not throw', async () => {
    const { service, search, logger } = build();
    search.indexPart.mockImplementation(outage);
    const breaker = new IndexBreaker();

    await expect(
      service['writeLegacyIndex']({ id: 'p1' }, breaker),
    ).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalledWith(
      'Failed to index part p1 into the legacy index',
      // The stack, not only the message: a stack has frames after its first line.
      expect.stringMatching(/Request timed out\n\s+at /),
    );
    expect(breaker.counts).toEqual({ indexed: 0, failed: 1, skipped: 0 });
  });

  it('a write that never settles is counted as an outage once the deadline passes', async () => {
    jest.useFakeTimers();
    try {
      const { service, search } = build();
      search.indexPart.mockReturnValue(new Promise(() => undefined));
      const breaker = new IndexBreaker();

      const done = service['writeLegacyIndex']({ id: 'p1' }, breaker);
      jest.advanceTimersByTime(IMPORT_INDEX_DEADLINE_MS);
      await done;

      expect(breaker.counts).toEqual({ indexed: 0, failed: 1, skipped: 0 });
    } finally {
      jest.useRealTimers();
    }
  });

  it('the call resolves only after its write has settled and been counted', async () => {
    const { service, search } = build();
    const write = deferred();
    search.indexPart.mockReturnValue(write.promise);
    const breaker = new IndexBreaker();
    let resolved = false;

    const done = service['writeLegacyIndex']({ id: 'p1' }, breaker).then(
      () => {
        resolved = true;
      },
    );
    await new Promise((resolve) => setImmediate(resolve));
    expect(resolved).toBe(false);

    write.reject(new errors.TimeoutError('Request timed out', {} as any));
    await done;
    expect(resolved).toBe(true);
    expect(breaker.counts.failed).toBe(1);
  });

  it('once the breaker opens, the run stops calling the index and counts the skips', async () => {
    const { service, search } = build();
    search.indexPart.mockImplementation(outage);
    const breaker = new IndexBreaker();
    for (let i = 0; i < 5; i++) {
      await service['writeLegacyIndex']({ id: `p${i}` }, breaker);
    }
    search.indexPart.mockClear();

    await service['writeLegacyIndex']({ id: 'p9' }, breaker);

    expect(search.indexPart).not.toHaveBeenCalled();
    expect(breaker.counts).toEqual({ indexed: 0, failed: 5, skipped: 1 });
  });
});

describe('upload runs report what the legacy index did not get', () => {
  it('a background run with the index down records the counts on the job and logs one warning', async () => {
    const { service, search, logger, prisma } = build();
    search.indexPart.mockImplementation(outage);
    Object.assign(service, { processRow: writingRows(service) });

    await service['processUploadRowsBackground'](
      'job1',
      's1',
      rowsNumbered([2, 3, 4, 5, 6, 7]) as any,
      [],
      OPTS as any,
    );

    const data = prisma.sellerUploadJob.update.mock.calls[0][0].data;
    expect(data.report.indexWrites).toEqual({
      indexed: 0,
      failed: 5,
      skipped: 1,
    });
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn.mock.calls[0][0]).toContain(
      '5 legacy index write(s) failed and 1 skipped',
    );
    // The command with a word after it: REASON=SELLER_UPLOADS would still contain the shorter text.
    expect(logger.warn.mock.calls[0][0]).toContain(
      'reindex-legacy REASON=SELLER_UPLOAD rebuilds',
    );
  });

  it('document failures and bugs never open the breaker, so the rows after them still write', async () => {
    const { service, search, prisma } = build();
    let calls = 0;
    search.indexPart.mockImplementation(async () => {
      calls++;
      // The first ten parts fail to build (a bug while building the document); the rest write.
      if (calls <= 10) {
        throw new TypeError(
          '(part.compatibility || []).map is not a function',
        );
      }
    });
    Object.assign(service, { processRow: writingRows(service) });

    await service['processUploadRowsBackground'](
      'job1',
      's1',
      rowsNumbered([...Array(12)].map((_, i) => i + 2)) as any,
      [],
      OPTS as any,
    );

    const data = prisma.sellerUploadJob.update.mock.calls[0][0].data;
    expect(data.report.indexWrites).toEqual({
      indexed: 2,
      failed: 10,
      skipped: 0,
    });
  });

  it('every row of one run shares one breaker, and the next run starts closed', async () => {
    const { service, search, prisma } = build();
    search.indexPart.mockImplementation(outage);
    const breakers = new Set<unknown>();
    Object.assign(service, {
      processRow: jest.fn(async (...args: any[]) => {
        breakers.add(args[6].indexBreaker);
        await service['writeLegacyIndex'](
          { id: `p${args[5].rowNumber}` },
          args[6].indexBreaker,
        );
        return { status: 'IMPORTED' };
      }),
    });

    await service['processUploadRowsBackground'](
      'job1',
      's1',
      rowsNumbered([2, 3, 4, 5, 6, 7]) as any,
      [],
      OPTS as any,
    );
    expect(breakers.size).toBe(1);

    // The index is back: the next run starts with a closed breaker and writes every row.
    search.indexPart.mockReset().mockResolvedValue(undefined);
    breakers.clear();
    await service['processUploadRowsBackground'](
      'job2',
      's1',
      rowsNumbered([2, 3]) as any,
      [],
      OPTS as any,
    );

    expect(breakers.size).toBe(1);
    const second = prisma.sellerUploadJob.update.mock.calls[1][0].data;
    expect(second.report.indexWrites).toEqual({
      indexed: 2,
      failed: 0,
      skipped: 0,
    });
  });

  it('a run in which every write succeeds logs no warning', async () => {
    const { service, logger } = build();
    Object.assign(service, { processRow: writingRows(service) });

    await service['processUploadRowsBackground'](
      'job1',
      's1',
      rowsNumbered([2, 3]) as any,
      [],
      OPTS as any,
    );

    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('two failed writes with nothing skipped still log the warning', async () => {
    const { service, search, logger } = build();
    search.indexPart.mockImplementation(outage);
    Object.assign(service, { processRow: writingRows(service) });

    await service['processUploadRowsBackground'](
      'job1',
      's1',
      rowsNumbered([2, 3]) as any,
      [],
      OPTS as any,
    );

    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn.mock.calls[0][0]).toContain(
      '2 legacy index write(s) failed and 0 skipped',
    );
  });

  it('a committed staged job records the same counts and logs the same warning', async () => {
    const { service, search, prisma, logger } = build();
    search.indexPart.mockImplementation(outage);
    Object.assign(service, { processRow: writingRows(service) });
    const job = {
      id: 'job1',
      sellerId: 's1',
      sourceSheet: null,
      defaultPartSource: 'AFTERMARKET',
      defaultQualityTier: 'NEW',
      defaultBrand: null,
      defaultCurrency: null,
      defaultWeightUnit: null,
      defaultDimensionUnit: null,
      fileName: 'stock.csv',
      fileChecksum: 'abc',
      report: null,
      rows: [2, 3].map((rowNumber) => ({
        id: `r${rowNumber}`,
        rowNumber,
        status: 'STAGED',
        stagedPayload: {},
        rawData: { sku: `A${rowNumber}` },
        canonicalPartId: null,
      })),
    };

    await service['commitJobBackground']('job1', job);

    const data = prisma.sellerUploadJob.update.mock.calls[0][0].data;
    expect(data.report.indexWrites).toEqual({
      indexed: 0,
      failed: 2,
      skipped: 0,
    });
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn.mock.calls[0][0]).toContain(
      '2 legacy index write(s) failed and 0 skipped',
    );
  });
});

const UPLOADS_SERVICE = join(__dirname, 'uploads.service.ts');

function parseService(): ts.SourceFile {
  return ts.createSourceFile(
    UPLOADS_SERVICE,
    readFileSync(UPLOADS_SERVICE, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
}

/** The body of one method of the service. */
function methodBody(source: ts.SourceFile, name: string): ts.Block {
  let found: ts.Block | undefined;
  const visit = (node: ts.Node): void => {
    if (
      ts.isMethodDeclaration(node) &&
      node.name.getText(source) === name &&
      node.body
    ) {
      found = node.body;
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  if (!found) throw new Error(`method ${name} not found`);
  return found;
}

/** The initializer of the first variable declaration named `name` inside `scope`, if any. */
function declaredInitializer(
  scope: ts.Node,
  source: ts.SourceFile,
  name: string,
): ts.Expression | undefined {
  let found: ts.Expression | undefined;
  const visit = (node: ts.Node): void => {
    if (
      ts.isVariableDeclaration(node) &&
      node.name.getText(source) === name &&
      node.initializer &&
      found === undefined
    ) {
      found = node.initializer;
    }
    ts.forEachChild(node, visit);
  };
  visit(scope);
  return found;
}

/** The source text of one property's initializer, when the expression is an object literal. */
function propertyText(
  object: ts.Expression | undefined,
  source: ts.SourceFile,
  name: string,
): string | undefined {
  if (!object || !ts.isObjectLiteralExpression(object)) return undefined;
  const property = object.properties.find(
    (p): p is ts.PropertyAssignment =>
      ts.isPropertyAssignment(p) && p.name.getText(source) === name,
  );
  return property?.initializer.getText(source);
}

/** Every call inside `scope` whose callee text satisfies `matches`. */
function callsWhere(
  scope: ts.Node,
  source: ts.SourceFile,
  matches: (callee: string) => boolean,
): ts.CallExpression[] {
  const calls: ts.CallExpression[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && matches(node.expression.getText(source))) {
      calls.push(node);
    }
    ts.forEachChild(node, visit);
  };
  visit(scope);
  return calls;
}

describe('processRow and writeLegacyIndex keep the legacy write awaited, bounded, and complete', () => {
  const source = parseService();
  const processRow = methodBody(source, 'processRow');
  const writeLegacy = methodBody(source, 'writeLegacyIndex');

  it('processRow never reaches indexPart itself, in any spelling', () => {
    expect(
      callsWhere(processRow, source, (callee) => callee.includes('indexPart')),
    ).toHaveLength(0);
  });

  it('processRow awaits writeLegacyIndex, with the part it built and the run breaker', () => {
    const calls = callsWhere(
      processRow,
      source,
      (callee) => callee === 'this.writeLegacyIndex',
    );
    expect(calls).toHaveLength(1);
    expect(ts.isAwaitExpression(calls[0].parent)).toBe(true);
    expect(calls[0].arguments[0].getText(source)).toBe('legacyPart');
    expect(calls[0].arguments[1].getText(source)).toBe('defaults.indexBreaker');
  });

  it('the part written carries every offer of the part, loaded from the database', () => {
    const legacyPart = declaredInitializer(processRow, source, 'legacyPart');
    expect(propertyText(legacyPart, source, 'offers')).toBe(
      'await this.legacyBrowse.loadBrowseOffers(canonicalPart.id)',
    );
  });

  it('writeLegacyIndex writes the part it was given, with throwOnError and the import request options', () => {
    const calls = callsWhere(writeLegacy, source, (callee) =>
      callee.includes('indexPart'),
    );
    expect(calls).toHaveLength(1);
    expect(calls[0].arguments[0].getText(source)).toBe('part');
    const options = calls[0].arguments[1].getText(source).replace(/\s+/g, ' ');
    expect(options).toContain('throwOnError: true');
    expect(options).toContain('requestOptions: IMPORT_INDEX_REQUEST_OPTIONS');
  });

  it('writeLegacyIndex bounds the indexPart call with the import deadline', () => {
    const calls = callsWhere(writeLegacy, source, (callee) => callee === 'withDeadline');
    expect(calls).toHaveLength(1);
    expect(calls[0].arguments[0].getText(source)).toMatch(
      /^this\.search\.indexPart\(/,
    );
    expect(calls[0].arguments[1].getText(source)).toBe('IMPORT_INDEX_DEADLINE_MS');
  });

  it('writeLegacyIndex awaits the breaker, so the call resolves only once the write is counted', () => {
    const calls = callsWhere(
      writeLegacy,
      source,
      (callee) => callee === 'breaker.run',
    );
    expect(calls).toHaveLength(1);
    expect(ts.isAwaitExpression(calls[0].parent)).toBe(true);
  });
});
