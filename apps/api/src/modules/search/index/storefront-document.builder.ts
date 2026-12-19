/**
 * Builds the storefront's search document (`canonical_parts_v4`) from one
 * canonical part.
 *
 * It is meant to become the only place a storefront search document is made.
 * Until the storefront is switched to v4, `OpenSearchService.indexPart` and
 * the bulk scripts keep writing the old index their own ways; this builder
 * writes nothing but v4.
 *
 * Rules it holds to:
 *
 *  - Fields the route reads today mean what they mean today. Where the old
 *    writers disagreed, the fuller definition is used and the difference is
 *    listed in the comparison report, not hidden.
 *  - Nothing is inferred about fitment. A vehicle configuration, model or
 *    year is indexed only because a stored fitment row or a row of the part's
 *    own compatibility list says so. `fitmentsConfirmed` holds approved
 *    exact-fit sources only, and is empty while no row has one.
 *  - Seller SKUs are never indexed as a number a buyer can search.
 *  - Placeholder numbers ("USED", "N/A", "BUMPER") are dropped by the same
 *    rule the route's highest-boosted fields already rely on.
 */

import {
  isBuyerVerifiedFitmentEvidence,
  isCatalogHidden,
  isVehicleMakeName,
  isVerifiedFitmentEvidence,
} from '@repo/catalog-contracts';
import {
  canonicalizeCatalogBrand,
  canonicalizeVehicleMake,
  canonicalizeVehicleMakes,
} from '../../catalog-import/catalog-identity.util';
import { generationYears } from '../../vehicle/vehicle-catalog.util';
import {
  sanitizeIdentifier,
  sanitizeIdentifierList,
} from '../identifier-sanitize.util';
import { offerPriceIn } from '../offer-price.util';
import { normalizePartNumber } from '../query/part-number.util';
import { vehicleKey } from '../query/vehicle-reading.util';
import {
  classifyPartType,
  classifyPositions,
  classifySide,
} from './part-type-classifier';
import { buyerVisibleOffers } from './search-document.builder';

// ─── Inputs ─────────────────────────────────────────────────────────────────

/** One stored fitment row, with the names of the vehicle it points at. */
export interface StorefrontFitmentRow {
  vehicleConfigId: string;
  evidenceLevel?: string | null;
  confidence?: number | null;
  source?: string | null;
  /** Names from the vehicle tables. Absent when the configuration is unknown. */
  make?: string | null;
  model?: string | null;
  startYear?: number | null;
  endYear?: number | null;
}

export interface StorefrontBuildContext {
  /**
   * Whether the vehicle tables hold this model for this make (both as
   * `vehicleKey`s). A row of the part's compatibility list is indexed as a
   * model only when this says yes; without it, compatibility rows add makes
   * only, as they do today.
   */
  knownModel?: (makeKey: string, modelKey: string) => boolean;
  now?: Date;
}

export interface StorefrontDocument {
  id: string;
  [key: string]: unknown;
}

// ─── Fitment sources ────────────────────────────────────────────────────────

/** A stored value as text. Free-form JSON can hold anything; only text counts. */
function text(value: unknown): string {
  if (typeof value === 'string') return value;
  return typeof value === 'number' ? String(value) : '';
}

export type FitmentSourceKind = 'approved' | 'listed' | 'title' | 'other';

/** A catalogue page or a compatibility list that names the vehicle. */
const LISTED_SOURCES = new Set([
  'FEBEST_WEBSITE_MVL',
  'LEMFORDER_FCPEURO_MVL',
  'EBAY_MVL',
  'MVL_OE_CROSS_REF',
]);

/** The vehicle was read out of the listing title. */
const TITLE_SOURCES = new Set(['TITLE_MVL', 'MVL_BACKFILL', 'TITLE_PARSE']);

/**
 * Where a fitment row came from. Only "approved" can support a fit label;
 * the others say a part is listed for a vehicle, with differing strength.
 */
export function fitmentSourceKind(source: unknown): FitmentSourceKind {
  const key = text(source).trim().toUpperCase();
  // The approved list lives in catalog-contracts; ask it rather than copy it.
  if (isBuyerVerifiedFitmentEvidence('A', 1, key)) return 'approved';
  if (LISTED_SOURCES.has(key)) return 'listed';
  if (TITLE_SOURCES.has(key)) return 'title';
  return 'other';
}

// ─── Helpers ────────────────────────────────────────────────────────────────

const SELLER_NUMBER_TYPES = new Set(['SELLER_SKU', 'SKU']);
const CROSS_REFERENCE_TYPES = new Set(['OEM_CROSS_REFERENCE', 'INTERCHANGE']);

/** Shortest normalised value that can identify a part. */
const MIN_NUMBER_LENGTH = 3;

function unique<T>(values: Iterable<T>): T[] {
  return [...new Set(values)];
}

function nonEmpty(values: unknown[]): string[] {
  return unique(
    values
      .map((value) => (typeof value === 'string' ? value.trim() : ''))
      .filter(Boolean),
  );
}

function normalisedNumbers(values: unknown[]): string[] {
  return unique(
    values
      .map((value) => normalizePartNumber(value))
      .filter((value) => value.length >= MIN_NUMBER_LENGTH),
  );
}

function isoDate(value: unknown): string | null {
  if (value instanceof Date)
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (typeof value === 'string' && value) return value;
  return null;
}

const roundAed = (value: number) => Math.round(value * 10000) / 10000;

/** Years a row of the part's compatibility list covers. */
function compatibilityYears(row: any, currentYear: number): number[] {
  const from = Number(row?.yearFrom ?? row?.startYear ?? row?.year);
  const to = Number(row?.yearTo ?? row?.endYear ?? row?.year);
  if (!Number.isFinite(from)) return [];
  // A list row with no end year means its one year, not "from then on".
  return generationYears(from, Number.isFinite(to) ? to : from, currentYear);
}

// ─── The builder ────────────────────────────────────────────────────────────

/**
 * The document for one part, or `null` when the part must not be in the
 * index: it is hidden from the catalogue, or no offer on it is buyer-visible.
 * The caller deletes the document in that case.
 */
export function buildStorefrontDocument(
  part: any,
  context: StorefrontBuildContext = {},
): StorefrontDocument | null {
  if (!part?.id) return null;
  if (isCatalogHidden(part)) return null;

  // Same rule as the live write path: active offer, active seller, not the
  // hidden supplier, Superior outranking Blackline and Salvage. Offers priced
  // at zero stay, as they do in the index today.
  const offers = buyerVisibleOffers(part, { keepUnpriced: true });
  if (offers.length === 0) return null;

  const now = context.now ?? new Date();
  const currentYear = now.getUTCFullYear();

  // ---- numbers -------------------------------------------------------------
  const rows: any[] = Array.isArray(part.partNumbers) ? part.partNumbers : [];
  const buyerRows = rows.filter(
    (row) => !SELLER_NUMBER_TYPES.has(String(row?.numberType ?? '')),
  );
  const rowNumber = (row: any) => row?.normalizedNumber ?? row?.displayNumber;
  const isCrossReference = (row: any) =>
    CROSS_REFERENCE_TYPES.has(String(row?.numberType ?? ''));

  const manufacturerPartNumber = sanitizeIdentifier(
    part.manufacturerPartNumber,
  );
  const oeNumbers = sanitizeIdentifierList(part.oeNumbers);
  const genuineNumber = sanitizeIdentifier(part.genuineOemPartNumber);

  const normalizedPartNumbers = normalisedNumbers([
    manufacturerPartNumber,
    ...oeNumbers,
    genuineNumber,
    ...buyerRows.filter((row) => !isCrossReference(row)).map(rowNumber),
  ]);
  const interchangePartNumbers = normalisedNumbers(
    buyerRows.filter(isCrossReference).map(rowNumber),
  );
  const searchNumbers = unique([
    ...normalizedPartNumbers,
    ...interchangePartNumbers,
  ]);

  // ---- vehicles ------------------------------------------------------------
  const fitmentRows: StorefrontFitmentRow[] = Array.isArray(part.fitments)
    ? part.fitments.filter((row: any) => row?.vehicleConfigId)
    : [];
  const strongRows = fitmentRows.filter((row) =>
    isVerifiedFitmentEvidence(row.evidenceLevel, Number(row.confidence)),
  );
  const compatibility: any[] = Array.isArray(part.compatibility)
    ? part.compatibility
    : [];

  const makes = unique(
    [
      ...compatibility.map((row) => row?.make),
      ...(Array.isArray(part.makes) ? part.makes : []),
      ...fitmentRows.map((row) => row.make),
    ]
      .filter(Boolean)
      .flatMap(canonicalizeVehicleMakes)
      .filter(Boolean),
  );

  const vehicleModels = new Set<string>();
  const vehicleModelYears = new Set<string>();
  const modelKeys = (make: unknown, model: unknown) => {
    const makeKey = vehicleKey(
      text(make) ? (canonicalizeVehicleMake(make) ?? text(make)) : '',
    );
    const modelKey = vehicleKey(text(model));
    return makeKey && modelKey ? { makeKey, modelKey } : null;
  };
  const listFor = (
    keys: { makeKey: string; modelKey: string },
    years: number[],
  ) => {
    const model = `${keys.makeKey}|${keys.modelKey}`;
    vehicleModels.add(model);
    for (const year of years) vehicleModelYears.add(`${model}|${year}`);
  };
  for (const row of strongRows) {
    const keys = modelKeys(row.make, row.model);
    if (!keys) continue;
    listFor(
      keys,
      generationYears(row.startYear ?? null, row.endYear ?? null, currentYear),
    );
  }
  if (context.knownModel) {
    for (const row of compatibility) {
      const keys = modelKeys(row?.make, row?.model);
      // A compatibility list is free text. Only a model the vehicle tables
      // hold for that make is indexed; anything else stays unindexed rather
      // than guessed at.
      if (!keys || !context.knownModel(keys.makeKey, keys.modelKey)) continue;
      listFor(keys, compatibilityYears(row, currentYear));
    }
  }

  // ---- prices --------------------------------------------------------------
  const minPrice = Math.min(
    ...offers.map((offer: any) => offer.price ?? Infinity),
  );
  const indexedOffers = offers.map((offer: any) => {
    const price = Number(offer.price);
    return {
      id: offer.id,
      price: offer.price ?? null,
      // Currency travels with the price; an offer without one is read as AED.
      currency: offer.currency || null,
      condition: offer.condition ?? null,
      partSource: offer.partSource || null,
      qualityTier: offer.qualityTier || null,
      sellerId: offer.sellerId ?? null,
      sellerName: offer.sellerName || offer.seller?.name || null,
      sourceTag: offer.sourceTag || null,
      priceAed: Number.isFinite(price)
        ? roundAed(offerPriceIn(price, offer.currency, 'AED'))
        : null,
    };
  });
  const pricesAed = indexedOffers
    .map((offer) => offer.priceAed)
    .filter((price): price is number => price != null);

  const brand = canonicalizeCatalogBrand(part.brand);
  const imageUrls: unknown[] = Array.isArray(part.imageUrls)
    ? part.imageUrls
    : [];
  const title = part.title ?? null;

  return {
    id: part.id,
    title,
    partType: part.partType || null,
    brand,
    manufacturerPartNumber,
    oeNumbers,
    normalizedPartNumbers,
    interchangePartNumbers,
    category: part.category ?? null,
    categoryGroup: part.categoryGroup ?? null,
    makes,
    imageUrls,
    hasImage: imageUrls.length > 0,
    listingUrl: part.listingUrl || null,
    ebayItemId: part.ebayItemId || null,
    partSource: part.partSource || null,
    qualityTier: part.qualityTier || null,
    fitmentStatus: part.fitmentStatus || null,
    fitmentConfidence: part.fitmentConfidence ?? null,
    createdAt: isoDate(part.createdAt) ?? now.toISOString(),
    minPrice: Number.isFinite(minPrice) ? minPrice : null,
    fitments: unique(strongRows.map((row) => row.vehicleConfigId)),
    sourceTags: nonEmpty(offers.map((offer: any) => offer.sourceTag)),
    conditions: nonEmpty(offers.map((offer: any) => offer.condition)),
    offers: indexedOffers,

    searchNumbers,
    minPriceAed: pricesAed.length ? Math.min(...pricesAed) : null,
    vehicleModels: [...vehicleModels],
    vehicleModelYears: [...vehicleModelYears],
    fitmentsListed: unique(
      strongRows
        .filter((row) => fitmentSourceKind(row.source) === 'listed')
        .map((row) => row.vehicleConfigId),
    ),
    fitmentsConfirmed: unique(
      strongRows
        .filter((row) => fitmentSourceKind(row.source) === 'approved')
        .map((row) => row.vehicleConfigId),
    ),
    partTypeKey: classifyPartType(title),
    side: classifySide(title),
    positions: classifyPositions(title),
    brandKind: brand
      ? isVehicleMakeName(brand)
        ? 'VEHICLE_MAKE'
        : 'PARTS_BRAND'
      : null,
    updatedAt: isoDate(part.updatedAt),
    indexedAt: now.toISOString(),
  };
}
