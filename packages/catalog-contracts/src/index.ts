/** Shared catalog vocabulary used by API, seed, buyer, seller, and admin. */

/**
 * The programmatic SEO engine. Lives here rather than in any one app because
 * the API (slug assignment, sitemaps, health) and the buyer storefront
 * (metadata, schema, breadcrumbs) must derive SEO from identical rules.
 */
export * from "./seo";

/** Catalog visibility (hidden-from-catalog parts). Consumed by the search
 *  indexers and the SEO engine alike, so it lives outside `seo/`. */
export * from "./catalog-visibility";

/** Which words may describe a part's brand and number ("Genuine make",
 *  "OEM no."). Shared so the card, the product page and any feed agree. */
export * from "./part-identity";

/** Reading a condition word ("used", "new") out of a buyer search, so it can
 *  become the Condition filter. Shared so any client reads it the same way. */
export * from "./query-condition";
export * from "./condition-preference";

/** Wear and service categories, where new parts are shown first by default. */
export * from "./service-categories";

/** Reading a part's category out of its title, for listings that arrive
 *  without one. Used by the import and by the backfill. */
export * from "./category-placement";

export const PART_TYPES = [
  "GENUINE_OEM",
  "OEM_EQUIVALENT",
  "AFTERMARKET",
  "SALVAGE_OEM",
  "REMANUFACTURED",
  "REFURBISHED",
  "PERFORMANCE",
  "UNIVERSAL",
  "UNCLASSIFIED",
] as const;

export type PartType = (typeof PART_TYPES)[number];

export const PART_TYPE_LABELS: Record<PartType, string> = {
  GENUINE_OEM: "Genuine OEM",
  OEM_EQUIVALENT: "OEM-equivalent",
  AFTERMARKET: "New Aftermarket",
  SALVAGE_OEM: "Used Genuine OEM",
  REMANUFACTURED: "Remanufactured",
  REFURBISHED: "Refurbished",
  PERFORMANCE: "Performance / Upgrade",
  UNIVERSAL: "Universal",
  UNCLASSIFIED: "Unclassified",
};

export const NUMBER_TYPES = [
  "BRAND_MPN",
  "OEM",
  "OEM_CROSS_REFERENCE",
  "SUPERSEDED",
  "REPLACED_BY",
  "INTERCHANGE",
  "SELLER_SKU",
] as const;

export type NumberType = (typeof NUMBER_TYPES)[number];

export const FITMENT_EVIDENCE_LEVELS = ["A", "B", "C", "D", "E", "F"] as const;
export type FitmentEvidenceLevel = (typeof FITMENT_EVIDENCE_LEVELS)[number];

export const FITMENT_STATUSES = [
  "CONFIRMED",
  "LIKELY",
  "OEM_NUMBER_MATCH",
  "DETAILS_REQUIRED",
  "NOT_VERIFIED",
  "DOES_NOT_FIT",
  "UNIVERSAL",
] as const;

export type FitmentStatus = (typeof FITMENT_STATUSES)[number];

export const FITMENT_STATUS_LABELS: Record<FitmentStatus, string> = {
  CONFIRMED: "Confirmed to fit",
  LIKELY: "Likely fit",
  OEM_NUMBER_MATCH: "OEM number matches",
  DETAILS_REQUIRED: "Additional vehicle details required",
  NOT_VERIFIED: "Fitment has not been verified",
  DOES_NOT_FIT: "Does not fit",
  UNIVERSAL: "Universal fit",
};

export const REVIEW_QUEUE_TYPES = [
  "CLASSIFICATION",
  "UNRECOGNIZED_BRAND",
  "UNRECOGNIZED_MAKE",
  "OEM_PARSE",
  "MATCH_CONFLICT",
  "FITMENT_VERIFICATION",
  "OEM_AUTHENTICITY",
  "SALVAGE_QUALITY",
  "IMPORT_FAILURE",
  "DUPLICATE_PRODUCT",
] as const;

export type ReviewQueueType = (typeof REVIEW_QUEUE_TYPES)[number];

export const IMPORT_JOB_STATUSES = [
  "UPLOADED",
  "DETECTING",
  "MAPPING",
  "STAGING",
  "PREVIEW_READY",
  "COMMITTING",
  "PROCESSING",
  "NEEDS_REVIEW",
  "COMPLETED",
  "FAILED",
] as const;

export type ImportJobStatus = (typeof IMPORT_JOB_STATUSES)[number];

export const IMPORT_ROW_STATUSES = [
  "STAGED",
  "READY",
  "NEEDS_REVIEW",
  "IMPORTED",
  "INVALID",
  "REJECTED",
  "SKIPPED",
] as const;

export type ImportRowStatus = (typeof IMPORT_ROW_STATUSES)[number];

export const AUDIT_ACTIONS = [
  "CLASSIFY",
  "NORMALIZE",
  "MATCH",
  "MERGE",
  "FITMENT_ATTACH",
  "FITMENT_VERIFY",
  "IMPORT_STAGE",
  "IMPORT_COMMIT",
  "ALIAS_CREATE",
  "REVIEW_RESOLVE",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export function isPartType(
  value: string | null | undefined,
): value is PartType {
  return !!value && (PART_TYPES as readonly string[]).includes(value);
}

export function partTypeLabel(value: string | null | undefined): string {
  if (isPartType(value)) return PART_TYPE_LABELS[value];
  return value || PART_TYPE_LABELS.UNCLASSIFIED;
}

/** Map legacy partSource to controlled part type when partType is absent. */
export function partTypeFromLegacy(
  partSource?: string | null,
  partType?: string | null,
): PartType {
  if (isPartType(partType)) return partType;
  if ((partSource || "").toUpperCase().includes("AFTER")) return "AFTERMARKET";
  return "UNCLASSIFIED";
}

/** Search may treat only A/B evidence as verified-fit candidates. */
export function isVerifiedFitmentEvidence(
  level: string | null | undefined,
  confidence = 0,
): boolean {
  return (level === "A" || level === "B") && confidence >= 0.8;
}

/**
 * Evidence that can support a buyer-facing "confirmed to fit" statement.
 * YMM/title/import matching can validate vehicle identity without proving the
 * part-to-vehicle relationship, so those sources must remain advisory even if
 * legacy rows carry a high evidence level and confidence.
 */
const BUYER_VERIFIED_FITMENT_SOURCES = new Set([
  "MANUFACTURER_EXACT_FITMENT",
  "OEM_CATALOG_EXACT_FITMENT",
  "DEALER_CATALOG_EXACT_FITMENT",
  "MANUAL_EXACT_FITMENT_REVIEW",
]);

export function isBuyerVerifiedFitmentEvidence(
  level: string | null | undefined,
  confidence = 0,
  source?: string | null,
): boolean {
  const normalizedSource = String(source || "")
    .trim()
    .toUpperCase();
  return (
    isVerifiedFitmentEvidence(level, confidence) &&
    BUYER_VERIFIED_FITMENT_SOURCES.has(normalizedSource)
  );
}
