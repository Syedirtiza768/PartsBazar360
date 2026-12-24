import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BadRequestException, ConflictException } from '@nestjs/common';
import * as ts from 'typescript';
import { MerchantUploadsService } from './uploads.service';

/**
 * processUpload runs the rows in the background unless the caller sets awaitCompletion. The web
 * upload stays fire-and-forget: its response returns at once, and a background failure is logged,
 * not thrown. The seeds set awaitCompletion: the rows finish first, the caller reads the final job,
 * and a failure is recorded on the job and reaches the seed's report.
 */

const FILE = Buffer.from('sku\nA1\nA2\n');
const SHEET = {
  sheetName: 'Sheet1',
  template: 'GENERIC',
  headers: ['sku'],
  rows: [
    { rowNumber: 2, raw: { sku: 'A1' } },
    { rowNumber: 3, raw: { sku: 'A2' } },
  ],
  suggestedDefaults: {},
};
const OPTS = { defaultPartSource: 'AFTERMARKET', defaultQualityTier: 'NEW' };

function deferred() {
  let resolve!: () => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  // Rejections are always handled here; each test decides what it expects.
  promise.catch(() => undefined);
  return { promise, resolve, reject };
}

/** Lets resolved mocks and pending handlers run. */
const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

type Overrides = {
  /** Replaces the background row run; the real run is used when this is unset. */
  background?: jest.Mock;
  /** Per-row result; the real background run calls it once per row. */
  processRow?: jest.Mock;
};

function build(overrides: Overrides = {}) {
  const finalJob = {
    id: 'job1',
    status: 'COMPLETED',
    report: { rowsImported: 2 },
    rows: [],
  };
  const prisma = {
    seller: {
      findUnique: jest.fn().mockResolvedValue({
        id: 's1',
        name: 'Seller',
        warehouses: [{ id: 'w1' }],
      }),
    },
    warehouse: { create: jest.fn().mockResolvedValue({ id: 'w2' }) },
    reviewTask: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
    sellerUploadJob: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 'job1', status: 'PROCESSING' }),
      findUnique: jest.fn().mockResolvedValue(finalJob),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    // Runs the callback against the same mocks; a throw from the callback is the rollback case.
    $transaction: jest.fn(async (fn: (tx: unknown) => unknown) => fn(prisma)),
  };
  const logger = { error: jest.fn(), warn: jest.fn(), log: jest.fn() };
  const processRow =
    overrides.processRow ?? jest.fn().mockResolvedValue({ status: 'IMPORTED' });
  const service = Object.create(
    MerchantUploadsService.prototype,
  ) as MerchantUploadsService;
  Object.assign(service, {
    prisma,
    logger,
    spreadsheetParser: { parse: jest.fn().mockResolvedValue([SHEET]) },
    processRow,
  });
  if (overrides.background) {
    Object.assign(service, {
      processUploadRowsBackground: overrides.background,
    });
  }
  return { service, prisma, logger, finalJob, processRow };
}

const AWAITED = { ...OPTS, awaitCompletion: true };

describe('processUpload: web path (no awaitCompletion)', () => {
  it('returns without waiting for the rows; a failed background run is logged, not thrown, and the job is not marked FAILED', async () => {
    const rows = deferred();
    const background = jest.fn().mockReturnValue(rows.promise);
    const { service, prisma, logger } = build({ background });

    const outcome = await Promise.race([
      service.processUpload('s1', 'stock.csv', FILE, {}).then(() => 'returned'),
      tick().then(() => 'still waiting'),
    ]);
    expect(outcome).toBe('returned');
    expect(background).toHaveBeenCalledTimes(1);

    rows.reject(new Error('row 2 failed'));
    await tick();
    expect(logger.error).toHaveBeenCalledWith(
      'Background upload processing failed for job1: row 2 failed',
    );
    expect(prisma.sellerUploadJob.updateMany).not.toHaveBeenCalled();
    // The web response carries the rows.
    expect(
      prisma.sellerUploadJob.findUnique.mock.calls[0][0].include,
    ).toBeDefined();
  });

  it('returns an existing staged preview of the same file as it is', async () => {
    const { service, prisma, processRow } = build();
    const staged = { id: 'job0', status: 'PREVIEW_READY', rows: [] };
    prisma.sellerUploadJob.findFirst.mockResolvedValue(staged);

    await expect(
      service.processUpload('s1', 'stock.csv', FILE, {}),
    ).resolves.toBe(staged);
    expect(prisma.sellerUploadJob.create).not.toHaveBeenCalled();
    expect(processRow).not.toHaveBeenCalled();
  });

  it.each(['FAILED', 'PROCESSING', 'STAGING', 'MAPPING'])(
    'web path: an earlier %s job of the same file is returned as it is; it is not replaced, and no second job is created (PB-D-18)',
    async (status) => {
      const { service, prisma, processRow } = build();
      const existing = { id: 'job0', status, rows: [] };
      prisma.sellerUploadJob.findFirst.mockResolvedValue(existing);

      await expect(
        service.processUpload('s1', 'stock.csv', FILE, {}),
      ).resolves.toBe(existing);
      expect(prisma.sellerUploadJob.deleteMany).not.toHaveBeenCalled();
      expect(prisma.reviewTask.deleteMany).not.toHaveBeenCalled();
      expect(prisma.sellerUploadJob.create).not.toHaveBeenCalled();
      expect(processRow).not.toHaveBeenCalled();
    },
  );
});

const savedMultiplier = process.env.VENDOR_PRICE_MULTIPLIER;
beforeEach(() => {
  process.env.VENDOR_PRICE_MULTIPLIER = '1.5'; // a test value
});
afterAll(() => {
  if (savedMultiplier === undefined) delete process.env.VENDOR_PRICE_MULTIPLIER;
  else process.env.VENDOR_PRICE_MULTIPLIER = savedMultiplier;
});

describe('processUpload: price multiplier', () => {
  it('refuses the file before any read or write when the multiplier is not set', async () => {
    delete process.env.VENDOR_PRICE_MULTIPLIER;
    const findUnique = jest.fn();
    const service = Object.create(
      MerchantUploadsService.prototype,
    ) as MerchantUploadsService;
    Object.assign(service, { prisma: { seller: { findUnique } } });
    await expect(
      service.processUpload('s1', 'parts.csv', Buffer.from('x'), {}),
    ).rejects.toThrow(/VENDOR_PRICE_MULTIPLIER/);
    expect(findUnique).not.toHaveBeenCalled();
  });
});

describe('processUpload: awaitCompletion (seeds)', () => {
  it('returns the final job only after the rows finish, and the final read carries no rows', async () => {
    const rows = deferred();
    const background = jest.fn().mockReturnValue(rows.promise);
    const { service, prisma, finalJob } = build({ background });
    let settled = false;
    const run = service
      .processUpload('s1', 'stock.csv', FILE, AWAITED)
      .then((job) => {
        settled = true;
        return job;
      });

    await tick();
    expect(settled).toBe(false);

    rows.resolve();
    await expect(run).resolves.toBe(finalJob);
    expect(background).toHaveBeenCalledTimes(1);
    expect(
      prisma.sellerUploadJob.findUnique.mock.calls[0][0].include,
    ).toBeUndefined();
  });

  it('a run that throws midway rejects, and the job is marked FAILED with the counts reached, before the rejection reaches the caller', async () => {
    const processRow = jest
      .fn()
      .mockResolvedValueOnce({ status: 'IMPORTED' })
      .mockRejectedValueOnce(new Error('row 3 failed'));
    const { service, prisma } = build({ processRow });
    let failedWriteDone = false;
    prisma.sellerUploadJob.updateMany.mockImplementation(
      () =>
        new Promise((resolve) =>
          setImmediate(() => {
            failedWriteDone = true;
            resolve({ count: 1 });
          }),
        ),
    );

    await expect(
      service.processUpload('s1', 'stock.csv', FILE, AWAITED),
    ).rejects.toThrow('row 3 failed');
    expect(failedWriteDone).toBe(true);
    expect(prisma.sellerUploadJob.updateMany).toHaveBeenCalledWith({
      where: { id: 'job1', status: 'PROCESSING' },
      data: expect.objectContaining({
        status: 'FAILED',
        processedRows: 1,
        insertedRows: 1,
        report: expect.objectContaining({
          failed: true,
          rowsProcessed: 1,
          rowsSkipped: 0,
        }),
      }),
    });
  });

  it('if the FAILED write also fails, that is logged, and the caller still gets the run error', async () => {
    const processRow = jest
      .fn()
      .mockRejectedValueOnce(new Error('row 2 failed'));
    const { service, prisma, logger } = build({ processRow });
    prisma.sellerUploadJob.updateMany.mockRejectedValue(
      new Error('db unavailable'),
    );

    await expect(
      service.processUpload('s1', 'stock.csv', FILE, AWAITED),
    ).rejects.toThrow('row 2 failed');
    expect(logger.error).toHaveBeenCalledWith(
      'Could not mark upload job1 FAILED: db unavailable',
    );
  });

  it('rows skipped for zero stock are counted in report.rowsSkipped, and still in insertedRows as before (PB-D-22)', async () => {
    const processRow = jest.fn().mockResolvedValue({ status: 'SKIPPED' });
    const { service, prisma } = build({ processRow });

    await service.processUpload('s1', 'stock.csv', FILE, AWAITED);
    expect(prisma.sellerUploadJob.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'job1' },
        data: expect.objectContaining({
          status: 'COMPLETED',
          insertedRows: 2,
          report: expect.objectContaining({ rowsImported: 2, rowsSkipped: 2 }),
        }),
      }),
    );
  });

  it('a file already imported is returned as it is, and its rows are not run again', async () => {
    const { service, prisma, processRow } = build();
    const existing = { id: 'job0', status: 'COMPLETED', rows: [] };
    prisma.sellerUploadJob.findFirst.mockResolvedValue(existing);

    await expect(
      service.processUpload('s1', 'stock.csv', FILE, AWAITED),
    ).resolves.toBe(existing);
    expect(processRow).not.toHaveBeenCalled();
    expect(prisma.sellerUploadJob.create).not.toHaveBeenCalled();
  });

  it('a file that imported with review rows (NEEDS_REVIEW) is returned as it is, and its rows are not run again', async () => {
    const { service, prisma, processRow } = build();
    const existing = { id: 'job0', status: 'NEEDS_REVIEW', rows: [] };
    prisma.sellerUploadJob.findFirst.mockResolvedValue(existing);

    await expect(
      service.processUpload('s1', 'stock.csv', FILE, AWAITED),
    ).resolves.toBe(existing);
    expect(processRow).not.toHaveBeenCalled();
    expect(prisma.sellerUploadJob.deleteMany).not.toHaveBeenCalled();
  });

  it.each(['FAILED', 'PROCESSING'])(
    'an earlier %s job of the same file is replaced: its open review tasks and the job go first, then the file is imported again',
    async (status) => {
      const { service, prisma, processRow } = build();
      prisma.sellerUploadJob.findFirst.mockResolvedValue({
        id: 'job0',
        status,
        rows: [],
      });

      const job = await service.processUpload('s1', 'stock.csv', FILE, AWAITED);

      expect(prisma.reviewTask.deleteMany).toHaveBeenCalledWith({
        where: { uploadJobId: 'job0', status: 'OPEN' },
      });
      expect(prisma.sellerUploadJob.deleteMany).toHaveBeenCalledWith({
        where: { id: 'job0', status: { in: ['FAILED', 'PROCESSING'] } },
      });
      const order = (m: jest.Mock) => m.mock.invocationCallOrder[0];
      expect(order(prisma.reviewTask.deleteMany)).toBeLessThan(
        order(prisma.sellerUploadJob.deleteMany),
      );
      expect(order(prisma.sellerUploadJob.deleteMany)).toBeLessThan(
        order(prisma.sellerUploadJob.create),
      );
      expect(processRow).toHaveBeenCalledTimes(2);
      expect(job).toMatchObject({ id: 'job1' });
    },
  );

  it('an earlier job that changed since it was read is not replaced: nothing is removed and nothing is created', async () => {
    const { service, prisma, processRow } = build();
    prisma.sellerUploadJob.findFirst.mockResolvedValue({
      id: 'job0',
      status: 'PROCESSING',
      rows: [],
    });
    prisma.sellerUploadJob.deleteMany.mockResolvedValue({ count: 0 });

    await expect(
      service.processUpload('s1', 'stock.csv', FILE, AWAITED),
    ).rejects.toThrow(/changed while it was being replaced/);
    expect(prisma.sellerUploadJob.create).not.toHaveBeenCalled();
    expect(processRow).not.toHaveBeenCalled();
  });

  it.each(['PREVIEW_READY', 'STAGING'])(
    'a %s upload of the same file is refused, not reported as imported, and nothing is removed',
    async (status) => {
      const { service, prisma, processRow } = build();
      prisma.sellerUploadJob.findFirst.mockResolvedValue({
        id: 'job0',
        status,
        rows: [],
      });

      await expect(
        service.processUpload('s1', 'stock.csv', FILE, AWAITED),
      ).rejects.toThrow(ConflictException);
      await expect(
        service.processUpload('s1', 'stock.csv', FILE, AWAITED),
      ).rejects.toThrow(new RegExp(`job0 in status ${status}`));
      expect(prisma.reviewTask.deleteMany).not.toHaveBeenCalled();
      expect(prisma.sellerUploadJob.deleteMany).not.toHaveBeenCalled();
      expect(prisma.sellerUploadJob.create).not.toHaveBeenCalled();
      expect(processRow).not.toHaveBeenCalled();
    },
  );

  it('applies to IMMEDIATE uploads only', async () => {
    const { service, prisma } = build();

    await expect(
      service.processUpload('s1', 'stock.csv', FILE, {
        ...AWAITED,
        commitMode: 'STAGED',
      }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.sellerUploadJob.create).not.toHaveBeenCalled();
  });

  it('a failure while creating the default warehouse leaves no upload job behind', async () => {
    const { service, prisma } = build();
    prisma.seller.findUnique.mockResolvedValue({
      id: 's1',
      name: 'Seller',
      warehouses: [],
    });
    prisma.warehouse.create.mockRejectedValue(new Error('db unavailable'));

    await expect(
      service.processUpload('s1', 'stock.csv', FILE, AWAITED),
    ).rejects.toThrow('db unavailable');
    expect(prisma.sellerUploadJob.create).not.toHaveBeenCalled();
  });

  it('a file whose every row is invalid ends FAILED; a file with one invalid row does not', async () => {
    const allInvalid = build({
      processRow: jest.fn().mockResolvedValue({ status: 'INVALID' }),
    });
    await allInvalid.service.processUpload('s1', 'stock.csv', FILE, AWAITED);
    expect(allInvalid.prisma.sellerUploadJob.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'FAILED' }),
      }),
    );

    const oneInvalid = build({
      processRow: jest
        .fn()
        .mockResolvedValueOnce({ status: 'INVALID' })
        .mockResolvedValueOnce({ status: 'IMPORTED' }),
    });
    await oneInvalid.service.processUpload('s1', 'stock.csv', FILE, AWAITED);
    expect(oneInvalid.prisma.sellerUploadJob.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'COMPLETED' }),
      }),
    );
  });
});

/**
 * Source checks on the call sites. A regex on the text would accept a comment, so these parse the
 * files and look at the call expressions.
 */
function callsTo(file: string, name: string): ts.CallExpression[] {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  const calls: ts.CallExpression[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const matches =
        (ts.isPropertyAccessExpression(callee) && callee.name.text === name) ||
        (ts.isIdentifier(callee) && callee.text === name);
      if (matches) calls.push(node);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return calls;
}

/** True when the file has `if (name) ... throw ...` somewhere. */
function throwsWhen(file: string, name: string): boolean {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  let found = false;
  const containsThrow = (node: ts.Node): boolean => {
    if (ts.isThrowStatement(node)) return true;
    return ts.forEachChild(node, containsThrow) === true;
  };
  const visit = (node: ts.Node): void => {
    if (
      ts.isIfStatement(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === name &&
      containsThrow(node.thenStatement)
    ) {
      found = true;
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** The options argument (the fourth) when it is an object literal. */
function optionsOf(
  call: ts.CallExpression,
): ts.ObjectLiteralExpression | undefined {
  const options = call.arguments[3];
  return options && ts.isObjectLiteralExpression(options) ? options : undefined;
}

function propertyNamed(
  object: ts.ObjectLiteralExpression,
  name: string,
): ts.PropertyAssignment | undefined {
  return object.properties.find(
    (p): p is ts.PropertyAssignment =>
      ts.isPropertyAssignment(p) && p.name.getText() === name,
  );
}

const SEED_FILES = [
  'seed-marketplace.cli.ts',
  'seed-realtrack-dynatrade.cli.ts',
];
const seedPath = (file: string) => join(__dirname, '..', '..', file);

describe('processUpload call sites', () => {
  it.each(SEED_FILES)(
    '%s: every processUpload call is awaited and passes awaitCompletion: true',
    (file) => {
      const calls = callsTo(seedPath(file), 'processUpload');
      expect(calls.length).toBeGreaterThan(0);
      for (const call of calls) {
        expect(ts.isAwaitExpression(call.parent)).toBe(true);
        const options = optionsOf(call);
        const flag = options && propertyNamed(options, 'awaitCompletion');
        expect(flag && flag.initializer.kind).toBe(ts.SyntaxKind.TrueKeyword);
      }
    },
  );

  it.each(SEED_FILES)(
    '%s: a FAILED upload job is thrown into the seed error record',
    (file) => {
      const path = seedPath(file);
      const checks = callsTo(path, 'uploadFailure');
      expect(checks.length).toBeGreaterThan(0);
      for (const check of checks) {
        // The result must be bound to a name that an if statement throws on.
        expect(ts.isVariableDeclaration(check.parent)).toBe(true);
        const name = (check.parent as ts.VariableDeclaration).name.getText();
        expect(throwsWhen(path, name)).toBe(true);
      }
    },
  );

  it('uploads.controller.ts: the web upload does not pass awaitCompletion', () => {
    const calls = callsTo(
      join(__dirname, 'uploads.controller.ts'),
      'processUpload',
    );
    expect(calls).toHaveLength(1);
    const options = optionsOf(calls[0]);
    expect(options).toBeDefined();
    expect(options && propertyNamed(options, 'awaitCompletion')).toBeFalsy();
  });

  it('seed-realtrack-dynatrade: the activation before its import keeps the default job-status sweep', () => {
    const file = seedPath('seed-realtrack-dynatrade.cli.ts');
    const upload = callsTo(file, 'processUpload')[0];
    const before = callsTo(file, 'activateSuperiorInStockOffers').filter(
      (call) => call.getStart() < upload.getStart(),
    );
    expect(before).toHaveLength(1);
    expect(before[0].arguments).toHaveLength(1);
  });

  it('seed-realtrack-dynatrade: the activation after its import leaves job statuses alone', () => {
    const file = seedPath('seed-realtrack-dynatrade.cli.ts');
    const upload = callsTo(file, 'processUpload')[0];
    const after = callsTo(file, 'activateSuperiorInStockOffers').filter(
      (call) => call.getStart() > upload.getStart(),
    );
    expect(after).toHaveLength(1);
    const options = after[0].arguments[1];
    expect(options && ts.isObjectLiteralExpression(options)).toBe(true);
    const flag =
      options &&
      ts.isObjectLiteralExpression(options) &&
      propertyNamed(options, 'sweepJobStatus');
    expect(flag && flag.initializer.kind).toBe(ts.SyntaxKind.FalseKeyword);
  });
});
