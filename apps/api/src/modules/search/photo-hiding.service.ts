import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma.service';

export const HIDE_PHOTOS_SETTING_KEY = 'catalog.hide_unusable_photos';
const CACHE_MS = 15_000;

export type PhotoHidingSettings = {
  enabled: boolean;
  /** Listings with no usable photo at the last grading: what the switch hides. */
  unusableCount: number;
  updatedAt: string | null;
  updatedBy: string | null;
};

/**
 * The staff switch that hides listings without a usable photo. Which listings
 * those are is worked out by grade-browse-rank.cli.ts, which writes
 * `photoUnusable` on the browse index and a `PartPhotoChoice` row. Off until
 * staff turn it on: a missing row, or one we cannot read, means off.
 */
@Injectable()
export class PhotoHidingService {
  private readonly logger = new Logger(PhotoHidingService.name);
  private cached: { value: boolean; at: number } | null = null;

  constructor(private readonly prisma: PrismaService) {}

  async isEnabled(): Promise<boolean> {
    if (this.cached && Date.now() - this.cached.at < CACHE_MS) {
      return this.cached.value;
    }
    let value = false;
    try {
      value = (await this.readRow())?.enabled === true;
    } catch (error) {
      this.logger.error(`Could not read ${HIDE_PHOTOS_SETTING_KEY}: ${error}`);
    }
    this.cached = { value, at: Date.now() };
    return value;
  }

  /**
   * The grading's answer for one part, for its page. It holds only while the
   * first photo is the one that was graded.
   */
  async forPart(
    partId: string,
    coverUrl: string | undefined,
  ): Promise<{ frontUrl: string | null; hidden: boolean }> {
    const none = { frontUrl: null, hidden: false };
    try {
      const rows = await this.prisma.$queryRaw<
        Array<{ coverUrl: string | null; frontUrl: string | null }>
      >(
        Prisma.sql`SELECT "coverUrl", "frontUrl" FROM "PartPhotoChoice" WHERE "canonicalPartId" = ${partId}`,
      );
      const row = rows[0];
      if (!row || (row.coverUrl ?? undefined) !== coverUrl) return none;
      if (row.frontUrl) return { frontUrl: row.frontUrl, hidden: false };
      return { frontUrl: null, hidden: await this.isEnabled() };
    } catch (error) {
      this.logger.error(`Could not read PartPhotoChoice: ${error}`);
      return none;
    }
  }

  async getSettings(): Promise<PhotoHidingSettings> {
    const row = await this.readRow();
    const [{ count }] = await this.prisma.$queryRaw<Array<{ count: bigint }>>(
      Prisma.sql`SELECT count(*) AS count FROM "PartPhotoChoice" WHERE "frontUrl" IS NULL`,
    );
    return {
      enabled: row?.enabled === true,
      unusableCount: Number(count),
      updatedAt: row?.updatedAt.toISOString() ?? null,
      updatedBy: row?.updatedBy ?? null,
    };
  }

  async setEnabled(
    enabled: boolean,
    actorId: string,
  ): Promise<PhotoHidingSettings> {
    if (typeof enabled !== 'boolean') {
      throw new BadRequestException('enabled must be true or false');
    }
    const value = JSON.stringify({ enabled });
    await this.prisma.$executeRaw(Prisma.sql`
      INSERT INTO "AppSetting" ("key", "value", "updatedBy", "updatedAt", "createdAt")
      VALUES (${HIDE_PHOTOS_SETTING_KEY}, ${value}::jsonb, ${actorId}, NOW(), NOW())
      ON CONFLICT ("key") DO UPDATE
        SET "value" = EXCLUDED."value",
            "updatedBy" = EXCLUDED."updatedBy",
            "updatedAt" = NOW()`);
    this.cached = null;
    return this.getSettings();
  }

  private async readRow() {
    const rows = await this.prisma.$queryRaw<
      Array<{ value: any; updatedAt: Date; updatedBy: string | null }>
    >(
      Prisma.sql`SELECT "value", "updatedAt", "updatedBy" FROM "AppSetting" WHERE "key" = ${HIDE_PHOTOS_SETTING_KEY}`,
    );
    const row = rows[0];
    return row ? { ...row, enabled: row.value?.enabled === true } : null;
  }
}
