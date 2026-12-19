/**
 * Loads canonical parts from PostgreSQL in the shape
 * `buildStorefrontDocument` takes. One loader, so the bulk rebuild and the
 * single-part write cannot hand the builder different inputs.
 *
 * Read-only: every call here is a `findMany`.
 */

import { canonicalizeVehicleMake } from '../../catalog-import/catalog-identity.util';
import { vehicleKey } from '../query/vehicle-reading.util';

/** The slice of the Prisma client this module uses. */
export interface StorefrontLoaderDb {
  canonicalPart: { findMany(args: any): Promise<any[]> };
  sellerOffer: { findMany(args: any): Promise<any[]> };
  fitment: { findMany(args: any): Promise<any[]> };
  catalogPartNumber: { findMany(args: any): Promise<any[]> };
  vehicleConfiguration: { findMany(args: any): Promise<any[]> };
  vehicleModel: { findMany(args: any): Promise<any[]> };
}

export interface VehicleName {
  make: string | null;
  model: string | null;
  startYear: number | null;
  endYear: number | null;
}

const CONFIGURATION_CHUNK = 2000;

function chunked<T>(values: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < values.length; i += size)
    out.push(values.slice(i, i + size));
  return out;
}

/**
 * Names of vehicle configurations, and the set of models the vehicle tables
 * hold. Configurations are fetched as parts need them and kept, so a rebuild
 * reads each one once.
 */
export class VehicleNames {
  private readonly configurations = new Map<string, VehicleName | null>();
  private models: Set<string> | null = null;
  readonly loadedAt = Date.now();

  constructor(private readonly db: StorefrontLoaderDb) {}

  /** Fetch the configurations in `ids` that have not been seen yet. */
  async ensureConfigurations(ids: string[]): Promise<void> {
    const missing = [...new Set(ids)].filter(
      (id) => id && !this.configurations.has(id),
    );
    for (const chunk of chunked(missing, CONFIGURATION_CHUNK)) {
      const rows = await this.db.vehicleConfiguration.findMany({
        where: { id: { in: chunk } },
        select: {
          id: true,
          generation: {
            select: {
              startYear: true,
              endYear: true,
              model: {
                select: { name: true, make: { select: { name: true } } },
              },
            },
          },
        },
      });
      for (const row of rows) {
        this.configurations.set(row.id, {
          make: row.generation?.model?.make?.name ?? null,
          model: row.generation?.model?.name ?? null,
          startYear: row.generation?.startYear ?? null,
          endYear: row.generation?.endYear ?? null,
        });
      }
      // A fitment row pointing at a configuration that no longer exists is
      // remembered as unknown, so it is not looked up again.
      for (const id of chunk)
        if (!this.configurations.has(id)) this.configurations.set(id, null);
    }
  }

  configuration(id: string): VehicleName | null {
    return this.configurations.get(id) ?? null;
  }

  /** Read the make and model names the vehicle tables hold. Once. */
  async loadModels(): Promise<void> {
    if (this.models) return;
    const rows = await this.db.vehicleModel.findMany({
      select: { name: true, make: { select: { name: true } } },
    });
    const models = new Set<string>();
    for (const row of rows) {
      const makeKey = vehicleKey(
        canonicalizeVehicleMake(row.make?.name) ?? String(row.make?.name ?? ''),
      );
      const modelKey = vehicleKey(String(row.name ?? ''));
      if (makeKey && modelKey) models.add(`${makeKey}|${modelKey}`);
    }
    this.models = models;
  }

  /** Whether the vehicle tables hold this model for this make. */
  readonly knownModel = (makeKey: string, modelKey: string): boolean =>
    this.models?.has(`${makeKey}|${modelKey}`) ?? false;

  get modelCount(): number {
    return this.models?.size ?? 0;
  }
}

/** Columns and relations the builder reads. Nothing else is fetched. */
export const STOREFRONT_PART_SELECT = {
  id: true,
  title: true,
  brand: true,
  category: true,
  categoryGroup: true,
  partType: true,
  partSource: true,
  qualityTier: true,
  fitmentStatus: true,
  fitmentConfidence: true,
  manufacturerPartNumber: true,
  genuineOemPartNumber: true,
  oeNumbers: true,
  imageUrls: true,
  listingUrl: true,
  ebayItemId: true,
  compatibility: true,
  // Only for the hidden-from-catalogue flag.
  itemSpecifics: true,
  createdAt: true,
  updatedAt: true,
  offers: {
    where: { status: 'ACTIVE' },
    select: {
      id: true,
      sellerId: true,
      price: true,
      currency: true,
      condition: true,
      partSource: true,
      qualityTier: true,
      sourceTag: true,
      status: true,
      seller: { select: { name: true, onboardingStatus: true } },
    },
  },
  partNumbers: {
    select: { numberType: true, normalizedNumber: true, displayNumber: true },
  },
  fitments: {
    select: {
      vehicleConfigId: true,
      evidenceLevel: true,
      confidence: true,
      source: true,
    },
  },
} as const;

/** Parts by id, ready for the builder. Ids that do not exist are left out. */
export async function loadStorefrontParts(
  db: StorefrontLoaderDb,
  ids: string[],
  names: VehicleNames,
): Promise<any[]> {
  if (ids.length === 0) return [];
  const parts = await db.canonicalPart.findMany({
    where: { id: { in: ids } },
    select: STOREFRONT_PART_SELECT,
  });
  await names.ensureConfigurations(
    parts.flatMap((part) =>
      (part.fitments ?? []).map((row: any) => row.vehicleConfigId),
    ),
  );
  return parts.map((part) => ({
    ...part,
    compatibility: Array.isArray(part.compatibility) ? part.compatibility : [],
    fitments: (part.fitments ?? []).map((row: any) => ({
      ...row,
      ...(names.configuration(row.vehicleConfigId) ?? {}),
    })),
    offers: (part.offers ?? []).map((offer: any) => ({
      ...offer,
      sellerName: offer.seller?.name ?? null,
      sellerOnboardingStatus: offer.seller?.onboardingStatus ?? null,
    })),
  }));
}

/** Ids of parts with an active offer from an active seller. */
export async function eligiblePartIds(
  db: StorefrontLoaderDb,
): Promise<string[]> {
  const rows = await db.sellerOffer.findMany({
    where: { status: 'ACTIVE', seller: { onboardingStatus: 'ACTIVE' } },
    select: { canonicalPartId: true },
    distinct: ['canonicalPartId'],
  });
  return rows.map((row) => row.canonicalPartId).sort();
}

/**
 * Ids of parts whose document may have changed since `since`: the part, one
 * of its offers, a fitment row or a number row was written. It includes parts
 * that stopped being visible, which the caller removes from the index.
 */
export async function changedPartIds(
  db: StorefrontLoaderDb,
  since: Date,
): Promise<string[]> {
  const changed = { updatedAt: { gte: since } };
  const byPart = {
    select: { canonicalPartId: true },
    distinct: ['canonicalPartId'],
  };
  const [parts, offers, fitments, numbers] = await Promise.all([
    db.canonicalPart.findMany({ where: changed, select: { id: true } }),
    db.sellerOffer.findMany({ where: changed, ...byPart }),
    db.fitment.findMany({ where: changed, ...byPart }),
    db.catalogPartNumber.findMany({ where: changed, ...byPart }),
  ]);
  return [
    ...new Set<string>([
      ...parts.map((row) => row.id),
      ...offers.map((row) => row.canonicalPartId),
      ...fitments.map((row) => row.canonicalPartId),
      ...numbers.map((row) => row.canonicalPartId),
    ]),
  ].sort();
}
