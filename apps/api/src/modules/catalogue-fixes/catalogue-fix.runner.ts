import type { Prisma } from '@prisma/client';
import type { PrismaService } from '../../prisma.service';
import { photoKey } from '../search/photo-block.service';
import {
  correctedDescription,
  unchanged,
  type CatalogueFix,
} from './catalogue-fix.util';

type Row = Record<string, unknown>;
type Tx = Prisma.TransactionClient;

export interface FixResult {
  changed: number;
  /** Fixes left out, by reason: already done, edited since, or gone. */
  skipped: Record<string, number>;
  partIds: string[];
}

const ACTION = 'CATALOGUE_FIX';
const UNDONE = 'CATALOGUE_FIX_UNDONE';

/**
 * Applies reviewed fixes one at a time, each in its own transaction with its
 * audit record. A row that no longer holds what the review saw is left alone.
 */
export async function applyFixes(
  prisma: PrismaService,
  fixes: CatalogueFix[],
  run: { id: string; apply: boolean },
): Promise<FixResult> {
  const result: FixResult = { changed: 0, skipped: {}, partIds: [] };
  const parts = new Set<string>();
  for (const fix of fixes) {
    const skipped = await prisma.$transaction((tx) => applyOne(tx, fix, run));
    if (skipped) {
      result.skipped[skipped] = (result.skipped[skipped] ?? 0) + 1;
      continue;
    }
    result.changed++;
    // Search does not hold weights.
    if (fix.kind !== 'weight') parts.add(fix.partId);
  }
  result.partIds = [...parts];
  if (run.apply) await queueSearch(prisma, result.partIds, run.id);
  return result;
}

/** Returns why the fix was left out, or null when it was (or would be) made. */
async function applyOne(
  tx: Tx,
  fix: CatalogueFix,
  run: { id: string; apply: boolean },
): Promise<string | null> {
  const part = await tx.canonicalPart.findUnique({
    where: { id: fix.partId },
    select: {
      description: true,
      qualityTier: true,
      partType: true,
      partSource: true,
      weight: true,
      weightSource: true,
      billableWeightKg: true,
    },
  });
  if (!part) return 'part is gone';

  const write = async (
    entityType: string,
    entityId: string,
    before: Row,
    after: Row,
    reason: string,
  ) => {
    if (!run.apply) return;
    if (entityType === 'SellerOffer')
      await tx.sellerOffer.update({ where: { id: entityId }, data: after });
    else
      await tx.canonicalPart.update({ where: { id: entityId }, data: after });
    await tx.auditEvent.create({
      data: {
        action: ACTION,
        entityType,
        entityId,
        source: run.id,
        reason,
        canonicalPartId: fix.partId,
        originalValue: before as Prisma.InputJsonValue,
        normalizedValue: after as Prisma.InputJsonValue,
      },
    });
  };

  if (fix.kind === 'photo') {
    const status = fix.status ?? 'BLOCKED';
    const key = {
      photoKey: photoKey(fix.photoUrl),
      canonicalPartId: fix.partId,
    };
    const existing = await tx.photoBlock.findUnique({
      where: { photoKey_canonicalPartId: key },
    });
    // A blocked photo needs nothing, and an ALLOWED one is a staff decision.
    if (existing) return 'photo already decided';
    if (!run.apply) return null;
    await tx.photoBlock.create({
      data: {
        ...key,
        status,
        reason: fix.reason,
        detail: fix.detail,
        source: run.id,
      },
    });
    await tx.auditEvent.create({
      data: {
        action: ACTION,
        entityType: 'PhotoBlock',
        entityId: key.photoKey,
        source: run.id,
        reason: fix.detail,
        canonicalPartId: fix.partId,
        normalizedValue: { status, reason: fix.reason },
      },
    });
    return null;
  }

  if (fix.kind === 'description') {
    if (part.qualityTier !== fix.condition) return 'condition differs';
    const description = correctedDescription(part.description, part.partType);
    if (description === null) return 'text already right';
    await write(
      'CanonicalPart',
      fix.partId,
      { description: part.description },
      { description },
      fix.evidence,
    );
    return null;
  }

  if (fix.kind === 'weight') {
    const { weight, weightSource, billableWeightKg } = part;
    if (weight === fix.weightKg && weightSource === 'SELLER')
      return 'already right';
    if ((weight ?? null) !== fix.before) return 'edited since the review';
    if (weightSource === 'MEASURED') return 'part was weighed';
    await write(
      'CanonicalPart',
      fix.partId,
      { weight, weightSource, billableWeightKg },
      {
        weight: fix.weightKg,
        weightSource: 'SELLER',
        billableWeightKg: fix.weightKg,
      },
      fix.evidence,
    );
    return null;
  }

  const offer = await tx.sellerOffer.findUnique({
    where: { id: fix.offerId },
    select: {
      canonicalPartId: true,
      condition: true,
      qualityTier: true,
      partType: true,
      partSource: true,
    },
  });
  if (!offer) return 'offer is gone';
  if (offer.canonicalPartId !== fix.partId)
    return 'offer moved to another part';
  if (unchanged(offer, { ...fix.after })) return 'already right';
  if (!unchanged(offer, { ...fix.before })) return 'edited since the review';
  // Another seller's offer on the same part may truly be used.
  const others = await tx.sellerOffer.count({
    where: {
      canonicalPartId: fix.partId,
      id: { not: fix.offerId },
      status: 'ACTIVE',
      condition: { not: fix.after.condition },
    },
  });
  if (others) return 'part has another offer in a different condition';

  const offerBefore = {
    condition: offer.condition,
    qualityTier: offer.qualityTier,
    partType: offer.partType,
    partSource: offer.partSource,
  };
  await write(
    'SellerOffer',
    fix.offerId,
    offerBefore,
    { ...fix.after, qualityTier: fix.after.condition },
    fix.evidence,
  );
  const description = correctedDescription(
    part.description,
    fix.after.partType,
  );
  const textBefore = part.description;
  const partBefore = {
    qualityTier: part.qualityTier,
    partType: part.partType,
    partSource: part.partSource,
  };
  await write(
    'CanonicalPart',
    fix.partId,
    description === null
      ? partBefore
      : { ...partBefore, description: textBefore },
    {
      qualityTier: fix.after.condition,
      partType: fix.after.partType,
      partSource: fix.after.partSource,
      ...(description === null ? {} : { description }),
    },
    fix.evidence,
  );
  return null;
}

/** Puts back everything a run changed, except what was edited after it. */
export async function undoRun(
  prisma: PrismaService,
  runId: string,
  apply: boolean,
): Promise<FixResult> {
  const result: FixResult = { changed: 0, skipped: {}, partIds: [] };
  const parts = new Set<string>();
  const events = await prisma.auditEvent.findMany({
    where: { action: ACTION, source: runId },
    orderBy: { createdAt: 'desc' },
  });
  for (const event of events) {
    const after = (event.normalizedValue ?? {}) as Row;
    const before = (event.originalValue ?? {}) as Row;
    const skipped = await prisma.$transaction(async (tx) => {
      if (event.entityType === 'PhotoBlock') {
        const where = {
          photoKey: event.entityId,
          canonicalPartId: event.canonicalPartId ?? '',
          source: runId,
          status: typeof after.status === 'string' ? after.status : 'BLOCKED',
        };
        if (!(await tx.photoBlock.count({ where })))
          return 'edited since the run';
        if (apply) await tx.photoBlock.deleteMany({ where });
      } else {
        const select = Object.fromEntries(
          Object.keys(after).map((key) => [key, true]),
        );
        const where = { id: event.entityId };
        const row = (
          event.entityType === 'SellerOffer'
            ? await tx.sellerOffer.findUnique({ where, select })
            : await tx.canonicalPart.findUnique({ where, select })
        ) as Row | null;
        if (!row || !unchanged(row, after)) return 'edited since the run';
        if (apply && event.entityType === 'SellerOffer')
          await tx.sellerOffer.update({ where, data: before });
        else if (apply) await tx.canonicalPart.update({ where, data: before });
      }
      if (apply)
        await tx.auditEvent.update({
          where: { id: event.id },
          data: { action: UNDONE },
        });
      return null;
    });
    if (skipped) {
      result.skipped[skipped] = (result.skipped[skipped] ?? 0) + 1;
      continue;
    }
    result.changed++;
    if (event.canonicalPartId) parts.add(event.canonicalPartId);
  }
  result.partIds = [...parts];
  if (apply) await queueSearch(prisma, result.partIds, runId);
  return result;
}

async function queueSearch(
  prisma: PrismaService,
  partIds: string[],
  reason: string,
) {
  for (let i = 0; i < partIds.length; i += 1000) {
    await prisma.searchOutbox.createMany({
      data: partIds.slice(i, i + 1000).map((entityId) => ({
        entityType: 'CanonicalPart',
        entityId,
        operation: 'UPSERT',
        payload: { reason },
      })),
    });
  }
}
