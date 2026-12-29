import { applyFixes, undoRun } from './catalogue-fix.runner';
import type { CatalogueFix } from './catalogue-fix.util';

const SENTENCE = 'Condition: Used. Salvaged OEM part.';
const used = { partType: 'SALVAGE_OEM', partSource: 'OEM' };

/** Just enough of the database to run a fix and take it back. */
function database() {
  const offers: Record<string, any> = {
    o1: {
      id: 'o1',
      canonicalPartId: 'p1',
      status: 'ACTIVE',
      condition: 'USED',
      qualityTier: 'USED',
      ...used,
    },
  };
  const parts: Record<string, any> = {
    p1: {
      id: 'p1',
      description: `STELLOX. ${SENTENCE}`,
      qualityTier: 'USED',
      ...used,
    },
  };
  const events: any[] = [];
  const blocks: any[] = [];
  const outbox: any[] = [];
  const table = (rows: Record<string, any>) => ({
    findUnique: async ({ where }: any) =>
      rows[where.id] ? { ...rows[where.id] } : null,
    update: async ({ where, data }: any) => Object.assign(rows[where.id], data),
  });
  const match = (where: any) => (row: any) =>
    Object.entries(where).every(([key, value]) => row[key] === value);
  const prisma: any = {
    canonicalPart: table(parts),
    sellerOffer: {
      ...table(offers),
      count: async ({ where }: any) =>
        Object.values(offers).filter(
          (o) =>
            o.canonicalPartId === where.canonicalPartId &&
            o.id !== where.id.not &&
            o.status === where.status &&
            o.condition !== where.condition.not,
        ).length,
    },
    auditEvent: {
      create: async ({ data }: any) =>
        events.push({ id: `e${events.length}`, ...data }),
      findMany: async ({ where }: any) => events.filter(match(where)).reverse(),
      update: async ({ where, data }: any) =>
        Object.assign(
          events.find((e) => e.id === where.id),
          data,
        ),
    },
    photoBlock: {
      findUnique: async ({ where }: any) =>
        blocks.find(match(where.photoKey_canonicalPartId)) ?? null,
      create: async ({ data }: any) =>
        blocks.push({ status: 'BLOCKED', ...data }),
      count: async ({ where }: any) => blocks.filter(match(where)).length,
      deleteMany: async ({ where }: any) =>
        blocks.splice(blocks.findIndex(match(where)), 1),
    },
    searchOutbox: { createMany: async ({ data }: any) => outbox.push(...data) },
    $transaction: (work: any) => work(prisma),
  };
  return { prisma, offers, parts, events, blocks, outbox };
}

const condition: CatalogueFix = {
  kind: 'condition',
  offerId: 'o1',
  partId: 'p1',
  before: { condition: 'USED', ...used },
  after: {
    condition: 'NEW',
    partType: 'AFTERMARKET',
    partSource: 'AFTERMARKET',
  },
  evidence: 'eBay says New',
};
const photo: CatalogueFix = {
  kind: 'photo',
  partId: 'p1',
  photoUrl: 'https://i.ebayimg.com/images/g/Abc/s-l1600.jpg',
  reason: 'WRONG_PART',
  detail: 'shows a hood',
};
const run = { id: 'run-1', apply: true };

describe('applyFixes', () => {
  it('changes nothing in a trial run', async () => {
    const db = database();
    const before = JSON.stringify([db.offers, db.parts]);
    const result = await applyFixes(db.prisma, [condition, photo], {
      id: 'run-1',
      apply: false,
    });
    expect(result.changed).toBe(2);
    expect(JSON.stringify([db.offers, db.parts])).toBe(before);
    expect([db.events, db.blocks, db.outbox]).toEqual([[], [], []]);
  });

  it('corrects the offer, the part and the sentence, and records each', async () => {
    const db = database();
    await applyFixes(db.prisma, [condition], run);
    expect(db.offers.o1).toMatchObject({
      condition: 'NEW',
      qualityTier: 'NEW',
      partType: 'AFTERMARKET',
    });
    expect(db.parts.p1).toMatchObject({
      qualityTier: 'NEW',
      description: 'STELLOX. Condition: New. Aftermarket part.',
    });
    expect(db.events).toHaveLength(2);
    expect(db.outbox).toEqual([expect.objectContaining({ entityId: 'p1' })]);
  });

  it('leaves an offer that was edited since the review', async () => {
    const db = database();
    db.offers.o1.condition = 'REMANUFACTURED';
    const result = await applyFixes(db.prisma, [condition], run);
    expect(result).toMatchObject({
      changed: 0,
      skipped: { 'edited since the review': 1 },
    });
    expect(db.parts.p1.qualityTier).toBe('USED');
  });

  it('leaves a part that another seller offers used', async () => {
    const db = database();
    db.offers.o2 = { ...db.offers.o1, id: 'o2' };
    const result = await applyFixes(db.prisma, [condition], run);
    expect(result.changed).toBe(0);
  });

  it('takes the policy weight, and puts the old one back', async () => {
    const db = database();
    Object.assign(db.parts.p1, { weight: 2, weightSource: 'CLASS_DEFAULT' });
    const fix: CatalogueFix = {
      kind: 'weight',
      partId: 'p1',
      before: 2,
      weightKg: 10,
      evidence: 'BLAP shipping policy 10 KG',
    };
    await applyFixes(db.prisma, [fix], run);
    expect(db.parts.p1).toMatchObject({
      weight: 10,
      weightSource: 'SELLER',
      billableWeightKg: 10,
    });
    expect(db.outbox).toEqual([]);
    expect((await applyFixes(db.prisma, [fix], run)).skipped).toEqual({
      'already right': 1,
    });
    await undoRun(db.prisma, 'run-1', true);
    expect(db.parts.p1).toMatchObject({
      weight: 2,
      weightSource: 'CLASS_DEFAULT',
    });
  });

  it('respects a photo staff allowed', async () => {
    const db = database();
    db.blocks.push({
      photoKey: 'ebay:Abc',
      canonicalPartId: 'p1',
      status: 'ALLOWED',
    });
    expect((await applyFixes(db.prisma, [photo], run)).changed).toBe(0);
    expect(db.blocks[0].status).toBe('ALLOWED');
  });
});

describe('undoRun', () => {
  it('puts everything back', async () => {
    const db = database();
    const before = JSON.stringify([db.offers, db.parts]);
    await applyFixes(db.prisma, [condition, photo], run);
    expect((await undoRun(db.prisma, 'run-1', true)).changed).toBe(3);
    expect(JSON.stringify([db.offers, db.parts])).toBe(before);
    expect(db.blocks).toEqual([]);
    expect((await undoRun(db.prisma, 'run-1', true)).changed).toBe(0);
  });

  it('labels a donor-car photo, and takes the label off again', async () => {
    const db = database();
    await applyFixes(db.prisma, [{ ...photo, status: 'DONOR_CAR' }], run);
    expect(db.blocks).toEqual([
      expect.objectContaining({ status: 'DONOR_CAR' }),
    ]);
    expect((await undoRun(db.prisma, 'run-1', true)).changed).toBe(1);
    expect(db.blocks).toEqual([]);
  });

  it('keeps an edit made after the run', async () => {
    const db = database();
    await applyFixes(db.prisma, [condition], run);
    db.parts.p1.description = 'Rewritten by staff.';
    const result = await undoRun(db.prisma, 'run-1', true);
    expect(result.skipped).toEqual({ 'edited since the run': 1 });
    expect(db.parts.p1.description).toBe('Rewritten by staff.');
  });
});
