import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma.service';
import { SearchOutboxService } from '../search/index/search-outbox.service';
import { LegacyBrowseRefreshService } from '../search/legacy-browse-refresh.service';

export type InventoryApplyResult = {
  /** SKUs in the event that were valid. */
  skus: number;
  /** Offers whose stock row was written. */
  offersUpdated: number;
  /** Offers skipped because a newer SalvageOS count was already stored. */
  offersStale: number;
  /** SKUs that matched no offer of a SalvageOS seller. */
  unmatched: string[];
  /** Entries without a SKU or a whole, non-negative stock. */
  invalid: number;
};

/** Reads SALVAGEOS_SELLER_IDS: the sellers whose stock SalvageOS holds. */
export function readSalvageOsSellerIds(
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  return (env.SALVAGEOS_SELLER_IDS || '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
}

/**
 * Applies a SalvageOS `inventory.updated` event: `stock` is the absolute count
 * for a SalvageOS SKU, matched to `SellerOffer.sellerSku` of the configured
 * sellers only. The offer's stock row is set to that count and marked
 * `quantitySource = SALVAGEOS`, so the RealTrack feed no longer overwrites it.
 * An offer's other stock rows are set to 0 so stock is not counted twice.
 * A count older than the one stored is ignored.
 */
@Injectable()
export class SalvageOsInventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly searchOutbox: SearchOutboxService,
    private readonly legacyBrowse: LegacyBrowseRefreshService,
  ) {}

  async apply(
    items: unknown,
    eventAt: Date,
    sellerIds: string[],
  ): Promise<InventoryApplyResult> {
    const stockBySku = new Map<string, number>();
    let invalid = 0;
    for (const entry of Array.isArray(items) ? items : []) {
      const sku =
        entry && typeof entry === 'object'
          ? (entry as { sku?: unknown }).sku
          : undefined;
      const stock =
        entry && typeof entry === 'object'
          ? (entry as { stock?: unknown }).stock
          : undefined;
      if (
        typeof sku !== 'string' ||
        !sku.trim() ||
        typeof stock !== 'number' ||
        !Number.isInteger(stock) ||
        stock < 0
      ) {
        invalid++;
        continue;
      }
      stockBySku.set(sku.trim(), stock);
    }

    const result: InventoryApplyResult = {
      skus: stockBySku.size,
      offersUpdated: 0,
      offersStale: 0,
      unmatched: [],
      invalid,
    };
    if (stockBySku.size === 0 || sellerIds.length === 0) {
      result.unmatched = [...stockBySku.keys()];
      return result;
    }

    const offers = await this.prisma.sellerOffer.findMany({
      where: {
        sellerId: { in: sellerIds },
        sellerSku: { in: [...stockBySku.keys()] },
      },
      select: {
        id: true,
        sellerSku: true,
        canonicalPartId: true,
        seller: {
          select: {
            warehouses: {
              select: { id: true },
              orderBy: { id: 'asc' },
              take: 1,
            },
          },
        },
        inventory: {
          select: {
            id: true,
            warehouseId: true,
            quantity: true,
            status: true,
            quantitySourceAt: true,
          },
          orderBy: { warehouseId: 'asc' },
        },
      },
    });

    const matchedSkus = new Set<string>();
    const changedParts = new Set<string>();
    // Every part whose stock was written, changed or not. See the browse refresh below.
    const writtenParts = new Set<string>();

    for (const offer of offers) {
      const sku = offer.sellerSku ?? '';
      const stock = stockBySku.get(sku);
      if (stock === undefined) continue;
      matchedSkus.add(sku);

      const homeWarehouseId = offer.seller.warehouses[0]?.id;
      const rows = offer.inventory;
      const primary =
        rows.find((row) => row.warehouseId === homeWarehouseId) ?? rows[0];

      if (primary?.quantitySourceAt && primary.quantitySourceAt > eventAt) {
        result.offersStale++;
        continue;
      }

      const status = stock > 0 ? 'AVAILABLE' : 'OUT_OF_STOCK';
      const owned = { quantitySource: 'SALVAGEOS', quantitySourceAt: eventAt };
      let changed = false;

      if (primary) {
        await this.prisma.inventory.update({
          where: { id: primary.id },
          data: { quantity: stock, status, ...owned },
        });
        changed = primary.quantity !== stock || primary.status !== status;
      } else if (homeWarehouseId) {
        await this.prisma.inventory.create({
          data: {
            warehouseId: homeWarehouseId,
            offerId: offer.id,
            quantity: stock,
            status,
            ...owned,
          },
        });
        changed = true;
      } else {
        // No stock row and no warehouse to put one in.
        matchedSkus.delete(sku);
        continue;
      }

      const others = rows.filter((row) => row.id !== primary?.id);
      if (others.length > 0) {
        await this.prisma.inventory.updateMany({
          where: { id: { in: others.map((row) => row.id) } },
          data: { quantity: 0, status: 'OUT_OF_STOCK', ...owned },
        });
        if (others.some((row) => row.quantity !== 0)) changed = true;
      }

      result.offersUpdated++;
      writtenParts.add(offer.canonicalPartId);
      if (changed) changedParts.add(offer.canonicalPartId);
    }

    if (changedParts.size > 0) {
      await this.searchOutbox.enqueueMany(
        [...changedParts],
        'UPSERT',
        'salvageos inventory.updated',
      );
    }
    // Browse is rebuilt for every part written, not only the ones that changed. If
    // this enqueue fails the event is marked failed, and its replay must queue them again.
    if (writtenParts.size > 0) {
      await this.legacyBrowse.enqueueParts([...writtenParts]);
    }

    result.unmatched = [...stockBySku.keys()].filter(
      (sku) => !matchedSkus.has(sku),
    );
    return result;
  }
}
