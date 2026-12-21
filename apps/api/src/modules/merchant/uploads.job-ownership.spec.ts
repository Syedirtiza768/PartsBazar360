import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NotFoundException } from '@nestjs/common';
import * as ts from 'typescript';
import { MerchantUploadsService } from './uploads.service';

/**
 * The job and row routes carry no sellerId, so each one checks the job's seller against the
 * caller's memberships. A job or row of another seller is not found.
 */

const OWN = 'seller-own';
const OTHER = 'seller-other';

/**
 * A stand-in for the database. findUnique ignores the seller, as a plain lookup does; findFirst
 * applies the seller filter the service passes. A service that drops the filter therefore returns
 * another seller's job, and these tests fail.
 */
function build() {
  const jobs = [
    {
      id: 'job-own',
      sellerId: OWN,
      commitMode: 'STAGED',
      status: 'PREVIEW_READY',
      mapping: null,
      rows: [],
    },
    {
      id: 'job-other',
      sellerId: OTHER,
      commitMode: 'STAGED',
      status: 'PREVIEW_READY',
      mapping: null,
      rows: [],
    },
  ];
  const rows = [
    {
      id: 'row-own',
      uploadJob: { sellerId: OWN },
      message: null,
      reviewReasons: [],
    },
    {
      id: 'row-other',
      uploadJob: { sellerId: OTHER },
      message: null,
      reviewReasons: [],
    },
  ];
  const prisma = {
    sellerUploadJob: {
      findUnique: jest.fn(
        async ({ where }: { where: { id: string } }) =>
          jobs.find((j) => j.id === where.id) ?? null,
      ),
      findFirst: jest.fn(
        async ({
          where,
        }: {
          where: { id: string; sellerId: { in: string[] } };
        }) => {
          const job = jobs.find((j) => j.id === where.id);
          return job && where.sellerId.in.includes(job.sellerId) ? job : null;
        },
      ),
      update: jest.fn().mockResolvedValue({}),
    },
    sellerUploadRow: {
      findUnique: jest.fn(
        async ({ where }: { where: { id: string } }) =>
          rows.find((r) => r.id === where.id) ?? null,
      ),
      findFirst: jest.fn(
        async ({
          where,
        }: {
          where: { id: string; uploadJob: { sellerId: { in: string[] } } };
        }) => {
          const row = rows.find((r) => r.id === where.id);
          return row &&
            where.uploadJob.sellerId.in.includes(row.uploadJob.sellerId)
            ? row
            : null;
        },
      ),
      update: jest.fn().mockResolvedValue({}),
    },
    sellerOffer: { update: jest.fn(), findUnique: jest.fn() },
  };
  const service = Object.create(
    MerchantUploadsService.prototype,
  ) as MerchantUploadsService;
  Object.assign(service, {
    prisma,
    logger: { error: jest.fn(), warn: jest.fn(), log: jest.fn() },
    legacyBrowse: { refreshParts: jest.fn().mockResolvedValue(0) },
    commitJobBackground: jest.fn().mockResolvedValue(undefined),
  });
  return { service, prisma };
}

describe('merchant upload routes: the job or row must belong to the caller', () => {
  it("getJob returns the caller's own job, and another seller's job is not found", async () => {
    const { service } = build();

    await expect(service.getJob('job-own', [OWN])).resolves.toMatchObject({
      id: 'job-own',
    });
    await expect(service.getJob('job-other', [OWN])).rejects.toThrow(
      NotFoundException,
    );
  });

  it('a caller with no seller memberships finds no job', async () => {
    const { service } = build();

    await expect(service.getJob('job-own', [])).rejects.toThrow(
      NotFoundException,
    );
  });

  it("updateMapping refuses another seller's job and changes nothing", async () => {
    const { service, prisma } = build();

    await expect(
      service.updateMapping('job-other', [OWN], [], {}),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.sellerUploadJob.update).not.toHaveBeenCalled();

    await service.updateMapping('job-own', [OWN], [], {});
    expect(prisma.sellerUploadJob.update).toHaveBeenCalledTimes(1);
  });

  it("commitJob refuses another seller's job and starts nothing", async () => {
    const { service, prisma } = build();

    await expect(service.commitJob('job-other', [OWN])).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.sellerUploadJob.update).not.toHaveBeenCalled();
    expect(service['commitJobBackground']).not.toHaveBeenCalled();

    await service.commitJob('job-own', [OWN]);
    expect(prisma.sellerUploadJob.update).toHaveBeenCalledWith({
      where: { id: 'job-own' },
      data: { status: 'COMMITTING' },
    });
  });

  it("reviewRow refuses a row of another seller's job and changes nothing", async () => {
    const { service, prisma } = build();

    await expect(
      service.reviewRow('row-other', { status: 'APPROVED' }, [OWN]),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.sellerUploadRow.update).not.toHaveBeenCalled();

    await service.reviewRow('row-own', { status: 'APPROVED' }, [OWN]);
    expect(prisma.sellerUploadRow.update).toHaveBeenCalledTimes(1);
  });
});

/**
 * Source check on the controller: a route that takes a job or row id must also take the caller.
 * It parses the file, so a comment that mentions the decorator does not count.
 */
function jobRoutes(file: string): { checked: number; unguarded: string[] } {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  const decoratorsOf = (parameter: ts.ParameterDeclaration) =>
    (ts.getDecorators(parameter) ?? []).flatMap((d) =>
      ts.isCallExpression(d.expression)
        ? [{ name: d.expression.expression.getText(), call: d.expression }]
        : [],
    );
  let checked = 0;
  const unguarded: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isMethodDeclaration(node)) {
      const takesId = node.parameters.some((p) =>
        decoratorsOf(p).some(
          (d) =>
            d.name === 'Param' &&
            /jobId|rowId/.test(d.call.arguments[0]?.getText() ?? ''),
        ),
      );
      if (takesId) {
        checked += 1;
        const takesCaller = node.parameters.some((p) =>
          decoratorsOf(p).some((d) => d.name === 'CurrentUser'),
        );
        if (!takesCaller) unguarded.push(node.name.getText());
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return { checked, unguarded };
}

describe('uploads.controller.ts', () => {
  it('every route that takes a job or row id also takes the caller', () => {
    const { checked, unguarded } = jobRoutes(
      join(__dirname, 'uploads.controller.ts'),
    );

    expect(checked).toBeGreaterThanOrEqual(5);
    expect(unguarded).toEqual([]);
  });
});
