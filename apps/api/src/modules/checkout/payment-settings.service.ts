import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma.service';
import { defaultCodSettings, type CodSettings } from './cash-on-delivery.util';

export const COD_SETTING_KEY = 'checkout.cod';
const CACHE_MS = 15_000;
const MAX_COD_CAP_AED = 100_000;

export type StoredCodSettings = CodSettings & {
  updatedAt: string | null;
  updatedBy: string | null;
};

/**
 * Staff-controlled payment switches, stored in `AppSetting` so they change
 * from the admin portal without a deploy. Cash on delivery is off until staff
 * turn it on: a missing row, or a row we cannot read, means off.
 */
@Injectable()
export class PaymentSettingsService {
  private readonly logger = new Logger(PaymentSettingsService.name);
  private cached: { value: StoredCodSettings; at: number } | null = null;

  constructor(private readonly prisma: PrismaService) {}

  async getCodSettings(): Promise<StoredCodSettings> {
    if (this.cached && Date.now() - this.cached.at < CACHE_MS) {
      return this.cached.value;
    }
    const fallback = defaultCodSettings();
    let value: StoredCodSettings = {
      ...fallback,
      updatedAt: null,
      updatedBy: null,
    };
    try {
      // Raw SQL keeps this small table independent of client regeneration.
      const rows = await this.prisma.$queryRaw<
        Array<{ value: unknown; updatedAt: Date; updatedBy: string | null }>
      >(
        Prisma.sql`SELECT "value", "updatedAt", "updatedBy" FROM "AppSetting" WHERE "key" = ${COD_SETTING_KEY}`,
      );
      const row = rows[0];
      if (row && row.value && typeof row.value === 'object') {
        const stored = row.value as Partial<CodSettings>;
        value = {
          enabled: stored.enabled === true,
          maxOrderAed:
            typeof stored.maxOrderAed === 'number' && stored.maxOrderAed > 0
              ? stored.maxOrderAed
              : fallback.maxOrderAed,
          updatedAt: row.updatedAt.toISOString(),
          updatedBy: row.updatedBy,
        };
      }
    } catch (error) {
      this.logger.error(
        `Could not read COD setting; treating it as off: ${error}`,
      );
      value = { ...value, enabled: false };
    }
    this.cached = { value, at: Date.now() };
    return value;
  }

  async setCodSettings(
    input: { enabled: boolean; maxOrderAed?: number },
    actorId: string,
  ): Promise<StoredCodSettings> {
    if (typeof input.enabled !== 'boolean') {
      throw new BadRequestException('enabled must be true or false');
    }
    const current = await this.getCodSettings();
    const maxOrderAed =
      input.maxOrderAed === undefined ? current.maxOrderAed : input.maxOrderAed;
    if (
      typeof maxOrderAed !== 'number' ||
      !Number.isFinite(maxOrderAed) ||
      maxOrderAed <= 0 ||
      maxOrderAed > MAX_COD_CAP_AED
    ) {
      throw new BadRequestException(
        `The order cap must be between AED 1 and AED ${MAX_COD_CAP_AED.toLocaleString('en-US')}`,
      );
    }
    const value = JSON.stringify({
      enabled: input.enabled,
      maxOrderAed: Math.round(maxOrderAed),
    });
    await this.prisma.$executeRaw(Prisma.sql`
      INSERT INTO "AppSetting" ("key", "value", "updatedBy", "updatedAt", "createdAt")
      VALUES (${COD_SETTING_KEY}, ${value}::jsonb, ${actorId}, NOW(), NOW())
      ON CONFLICT ("key") DO UPDATE
        SET "value" = EXCLUDED."value",
            "updatedBy" = EXCLUDED."updatedBy",
            "updatedAt" = NOW()`);
    this.cached = null;
    return this.getCodSettings();
  }
}
