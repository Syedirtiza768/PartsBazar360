import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma.service';

/** The most parts one account keeps, and the most one merge accepts. */
export const SAVED_PARTS_LIMIT = 500;
const MERGE_LIMIT = 200;

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface SavedPartEntry {
  partId: string;
  savedAt: string;
}

/**
 * Parts a signed-in buyer saved.
 *
 * The API keeps ids only. The storefront reads each part's live record, so a
 * saved part that has sold or been withdrawn shows as it is now, not as it
 * was when saved.
 */
@Injectable()
export class SavedPartsService {
  constructor(private prisma: PrismaService) {}

  async list(userId: string): Promise<SavedPartEntry[]> {
    const rows = await this.prisma.savedPart.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: SAVED_PARTS_LIMIT,
      select: { canonicalPartId: true, createdAt: true },
    });
    return rows.map((row) => ({
      partId: row.canonicalPartId,
      savedAt: row.createdAt.toISOString(),
    }));
  }

  async save(userId: string, partId: string): Promise<SavedPartEntry[]> {
    if (!UUID.test(partId)) throw new NotFoundException('Part not found');
    const part = await this.prisma.canonicalPart.findUnique({
      where: { id: partId },
      select: { id: true },
    });
    if (!part) throw new NotFoundException('Part not found');
    await this.prisma.savedPart.upsert({
      where: { userId_canonicalPartId: { userId, canonicalPartId: partId } },
      create: { userId, canonicalPartId: partId },
      update: {},
    });
    return this.list(userId);
  }

  async remove(userId: string, partId: string): Promise<SavedPartEntry[]> {
    await this.prisma.savedPart.deleteMany({
      where: { userId, canonicalPartId: partId },
    });
    return this.list(userId);
  }

  /**
   * Add a device's saved parts to the account at sign-in. Ids that are not
   * parts are skipped, and nothing already saved is touched, so sending the
   * same list twice changes nothing.
   */
  async merge(userId: string, partIds: unknown): Promise<SavedPartEntry[]> {
    const wanted = [
      ...new Set(
        (Array.isArray(partIds) ? partIds : []).filter(
          (id): id is string => typeof id === 'string' && UUID.test(id),
        ),
      ),
    ].slice(0, MERGE_LIMIT);

    if (wanted.length) {
      const existing = await this.prisma.canonicalPart.findMany({
        where: { id: { in: wanted } },
        select: { id: true },
      });
      if (existing.length) {
        await this.prisma.savedPart.createMany({
          data: existing.map((part) => ({ userId, canonicalPartId: part.id })),
          skipDuplicates: true,
        });
      }
    }
    return this.list(userId);
  }
}
