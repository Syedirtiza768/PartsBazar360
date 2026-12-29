import type { SeoOverrides } from "@repo/catalog-contracts";

export interface Offer {
  id: string;
  price: number;
  currency?: string | null;
  condition: string;
  partSource?: string;
  qualityTier?: string;
  /** Anonymous shipment grouping label, scoped to this cart only. */
  shipmentLabel?: string;
  partType?: string;
  moq?: number;
  inStock?: boolean;
  /** Days until the seller hands the part to the carrier. */
  leadTimeDays?: number | null;
  /** Not sent by the buyer API today; shown when it is. */
  sellerName?: string | null;
}

export interface PartNumberRecord {
  displayNumber: string;
  normalizedNumber: string;
  numberType: string;
  make?: string | null;
  brand?: string | null;
}

export interface OemCrossReference {
  number: string;
  normalizedNumber: string;
  make?: string | null;
  verificationStatus?: string;
}

export interface SellerProfileSummary {
  country?: string | null;
  returnWindowDays?: number | null;
  acceptsReturns?: boolean | null;
  warrantyDays?: number | null;
  fulfillmentSlaHours?: number | null;
  shippingRegions?: string[];
}

export interface CompatibleVehicle {
  label: string;
  make: string;
  model: string;
  startYear: number | null;
  endYear: number | null;
  verified: boolean;
}

export interface CompatibilityRow {
  year: number | string;
  make: string;
  model: string;
  trim?: string;
  engine?: string;
  notes?: string;
}

/** Raw fitment relation as returned by the part detail endpoint. */
export interface PartFitment {
  id: string;
  vehicleConfigId: string;
  evidenceLevel: string;
  confidence: number;
  verified?: boolean;
  vehicleConfig?: {
    trim?: string | null;
    engine?: string | null;
    transmission?: string | null;
    generation?: {
      name: string;
      startYear?: number | null;
      endYear?: number | null;
      model?: { name: string; make?: { name: string } };
    };
  };
}

export interface ItemSpecifics {
  partType?: string | null;
  placementOnVehicle?: string | null;
  position?: string | null;
  material?: string | null;
  color?: string | null;
  features?: string | string[];
  countryOfOrigin?: string | null;
  warranty?: string | null;
  condition?: string | null;
  brandType?: string | null;
  surfaceFinish?: string | null;
  isPerformancePart?: boolean;
  isCustomBundle?: boolean;
  isModifiedItem?: boolean;
  isUniversalFitment?: boolean;
  OE_numbers?: string[];
  supersedes?: string[];
  interchangeNumbers?: string[];
  vehicleSystem?: string | null;
  categoryType?: string | null;
  enrichedTitle?: string | null;
  inferredProductType?: string | null;
  inferredSystemCategory?: string | null;
  fitmentHints?: string | null;
  compatibilityNote?: string | null;
  detailBullets?: string | null;
  searchKeywords?: string | null;
  productType?: string | null;
  systemCategory?: string | null;
}

/**
 * Optional media provenance returned by newer catalog responses. Older API
 * responses can still be rendered from `imageUrls` without this metadata.
 */
export interface PartMedia {
  url: string;
  sourceUrl?: string | null;
  altText?: string | null;
  confidence?: number | null;
  importStatus?: string | null;
  isActualItem?: boolean | null;
  /**
   * Ordering signals from ProductMedia. The primary image is the LCP element
   * and the Open Graph image, so which row it is has to survive the API
   * boundary rather than defaulting to "whichever URL was written first".
   */
  isPrimary?: boolean | null;
  sortOrder?: number | null;
}

export interface PartFieldEvidence {
  source: string;
  confidence?: number | null;
  verified?: boolean;
}

/**
 * Resolved shipping metrics for a part. Always present and always populated —
 * an unknown weight falls back to a part-class estimate server-side so the PDP
 * never has to render a spinner where a shipping figure belongs.
 *
 * `state` is 'exact' when both weight and dimensions are measured, 'pending'
 * while background enrichment is refining them, and 'estimated' otherwise.
 */
export interface PartShipping {
  state: "exact" | "estimated" | "pending";
  weightKg: number;
  billableWeightKg: number;
  volumetricWeightKg?: number | null;
  weightBasis: "ACTUAL" | "VOLUMETRIC";
  source:
    | "SPREADSHEET"
    | "SELLER"
    | "MEASURED"
    | "SIBLING_MPN"
    | "AI"
    | "CLASS_DEFAULT";
  confidence?: number | null;
  partClassKey?: string;
  dimensionsCm?: { lengthCm: number; widthCm: number; heightCm: number } | null;
  dimensionsEstimated?: boolean;
  requiresFreightQuote: boolean;
  weightOutlier?: boolean;
  weightAutoConverted?: boolean;
}

export interface Part {
  id: string;
  /**
   * Canonical URL segment (`/parts/<slug>`), assigned by the API. Optional
   * only because search results indexed before the SEO migration may not
   * carry one yet; `partHref()` falls back to the legacy id URL, which 301s.
   */
  slug?: string | null;
  /** Admin SEO overrides, applied by the shared engine ahead of generation. */
  seo?: SeoOverrides | null;
  title: string;
  description?: string | null;
  brand?: string | null;
  manufacturer?: string | null;
  manufacturerPartNumber?: string | null;
  partType?: string;
  partNumbers?: PartNumberRecord[];
  oemCrossReferences?: OemCrossReference[];
  category?: string | null;
  categoryGroup?: string | null;
  weight?: number | null;
  shipping?: PartShipping | null;
  enrichmentStatus?: string | null;
  enrichmentVersion?: number | null;
  enrichmentSource?: string | null;
  enrichmentConfidence?: number | null;
  provenance?: Record<string, PartFieldEvidence>;
  oeNumbers?: string[];
  fitmentFlags?: string[];
  imageUrls?: string[];
  /** On a list result: the first photo shows the donor car, not the part. */
  coverIsDonorCar?: boolean;
  /** On a part page: those of `imageUrls` that show the donor car. */
  donorCarPhotos?: string[];
  media?: PartMedia[];
  /**
   * Generated spec card for high-value parts, served as SVG from the API and
   * already hoisted to the front of `imageUrls`. Exposed separately so callers
   * can tell it apart from a seller photo.
   */
  infographicUrl?: string | null;
  infographicAlt?: string | null;
  locationDiagramUrl?: string | null;
  locationDiagramAlt?: string | null;
  compatibility?: CompatibilityRow[];
  compatibilityTable?: CompatibilityRow[];
  partSource?: string;
  qualityTier?: string;
  fitmentStatus?: string;
  fitmentConfidence?: number | null;
  createdAt?: string;
  minPrice?: number | null;
  position?: string | null;
  vehicleSystem?: string | null;
  material?: string | null;
  itemSpecifics?: ItemSpecifics | null;
  /**
   * Search index documents carry verified vehicleConfig ids (string[]);
   * the part detail endpoint carries full fitment relations (PartFitment[]).
   */
  fitments?: Array<string | PartFitment>;
  compatibleVehicles?: CompatibleVehicle[];
  /** Vehicle makes the listing names. Search results carry these and no models. */
  makes?: string[];
  offers: Offer[];
  /**
   * Set by search when this result was found through an interchange /
   * analogue number rather than the part's own primary number. `matchedNumber`
   * echoes what the buyer searched, so the card can name it.
   */
  matchedVia?: "interchange";
  matchedNumber?: string;
  salvageUnits?: SalvageUnit[];
  sourceTags?: string[];
}

export interface SalvageUnit {
  id: string;
  originalOemNumber?: string | null;
  conditionGrade?: string | null;
  testedStatus?: string | null;
  damageNotes?: string | null;
  missingComponents?: string[];
  warranty?: string | null;
  donorVehicle?: {
    make?: string | null;
    model?: string | null;
    modelYear?: number | null;
    trim?: string | null;
    engine?: string | null;
    mileage?: number | null;
    mileageUnit?: string | null;
  } | null;
}

export interface CategoryGroupFacet {
  name: string;
  count: number;
  /** Specific categories within this group, with their own scoped counts. */
  categories: Facet[];
}

export interface BrowseFacets {
  brands: Facet[];
  categories: Facet[];
  categoryGroups: CategoryGroupFacet[];
  makes: Facet[];
  partTypes: Facet[];
  conditions: Facet[];
  sourceTags: Facet[];
}

/** What the API found out about a descriptive query that matched nothing. */
/** What the API read as the vehicle in a typed search. */
export interface VehicleReading {
  typed: string;
  /** The part, as searched. Also the search with the vehicle removed. */
  text: string;
  /** "Mercedes-Benz S-Class (W222)". */
  label: string;
  make: string;
  model?: string;
  chassis?: string;
  year?: number;
  /** The typed words read as the vehicle. */
  words: string[];
  /** True when the typed year only orders the results. */
  yearIsPreference: boolean;
  /** Typed words that only order the results ("oem", "genuine"). */
  preferredWords?: string[];
  /**
   * Present when nothing is listed for the vehicle: the same part for the
   * make and for any vehicle, with the count a search for each returns.
   */
  wider?: Array<{ label: string; query: string; total: number }>;
}

/** A product brand the API read out of the typed search ("brembo brake pads"). */
export interface BrandReading {
  typed: string;
  /** The search with the brand removed: the vehicle words and the part. */
  text: string;
  /** The part alone, with the vehicle and the brand removed. May be empty. */
  part: string;
  /** "Brembo", or "Bosch or Brembo". */
  label: string;
  brands: string[];
  /** The typed words read as the brand. */
  words: string[];
  /** Typed words that only order the results ("oem", "genuine"). */
  preferredWords?: string[];
  /**
   * Present when nothing is listed under the brand: the same part under any
   * brand, and the brand for any vehicle, with the count each returns.
   */
  wider?: Array<{ label: string; query: string; total: number }>;
}

export interface BrowseRelaxation {
  /** Set when the results shown are for a different query than the one typed. */
  applied?: {
    kind: "spelling" | "dropped";
    query: string;
    corrections?: Array<{ from: string; to: string }>;
    dropped?: string[];
  };
  /** Words of the query that no listing mentions. */
  unknownTerms: string[];
  /** Shorter searches that do have results, best first. */
  alternatives: Array<{ query: string; dropped: string[]; total: number }>;
  /** Matches for the typed query once the vehicle restriction is removed. */
  withoutVehicle?: number;
  /** Matches for the typed query once every filter is removed. */
  withoutFilters?: number;
}

export interface BrowseResponse {
  items: Part[];
  total: number;
  /** 'eq' = exact count; 'gte' = at least (only when a result window is hit). */
  totalRelation?: "eq" | "gte";
  page: number;
  limit: number;
  /** Highest page reachable by offset pagination (result window / page size). */
  maxPage?: number;
  /** Post-filter facets scoped to the active search/filters — consistent counts. */
  facets?: BrowseFacets;
  /**
   * The query as typed matched nothing and the results are for the adjusted
   * query in `relaxation.applied`. The page says what was changed.
   */
  relaxed?: boolean;
  /** Present when a descriptive query matched nothing as typed. */
  relaxation?: BrowseRelaxation;
  /** The search itself failed; not the same as an empty result. */
  searchFailed?: boolean;
  /**
   * For a part-number search that matched nothing: listed numbers that start
   * with what was typed, with the parts a search for each returns.
   */
  numberSuggestions?: Array<{ number: string; total: number }>;
  /**
   * A vehicle read out of the typed search ("mercedes w222 headlight"). The
   * results are then the part (`text`) among listings for that vehicle.
   */
  vehicleReading?: VehicleReading;
  /** A product brand read out of the typed search. */
  brandReading?: BrandReading;
  /**
   * Words of the query that were also searched under an equivalent name
   * ("headlight" also as "headlamp"), so the page can say what was matched.
   */
  synonyms?: Array<{ term: string; also: string[] }>;
  /** Part numbers the API read out of the query (normalised). */
  partNumbers?: string[];
  /** The query was part numbers only; such a query is never relaxed. */
  identifierQuery?: boolean;
  /**
   * True when the requested page is beyond the offset result window. The API
   * still returns the true total; the page redirects to the last valid page.
   */
  pageOutOfRange?: boolean;
}

export interface Facet {
  name: string;
  count: number;
}

export interface FacetsResponse {
  brands: Facet[];
  categories: Facet[];
  categoryGroups: CategoryGroupFacet[];
  makes: Facet[];
  partTypes: Facet[];
  conditions: Facet[];
  sourceTags: Facet[];
}
