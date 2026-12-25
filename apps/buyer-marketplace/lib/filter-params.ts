import { isPartType, partTypeLabel, type PartType } from "@repo/catalog-contracts";
import { translator, type MessageKey, type T } from "@/lib/i18n";

/**
 * Pure, framework-agnostic helpers for the /search filter query params.
 * Shared by the server-rendered pieces (FilterSidebar.tsx: chips, "clear
 * filters" links) and the client-side staged-selection UI
 * (FilterSectionsClient.tsx) so both agree on how params are parsed/built.
 */

export type SearchParamsShape = Record<string, string | undefined>;

export type FacetField =
  | "condition"
  | "category"
  | "categoryGroup"
  | "brand"
  | "make"
  | "partType"
  | "sourceTag";

export type FilterGroupId =
  | "condition"
  | "category"
  | "partType"
  | "brand"
  | "make"
  | "sourceTag"
  | "price"
  | "interchange";

export const MULTI_SELECT_FIELDS: FacetField[] = [
  "condition",
  "category",
  "categoryGroup",
  "brand",
  "make",
  "partType",
  "sourceTag",
];

export const FILTER_GROUPS: Array<{
  id: FilterGroupId;
  title: string;
  /** The message that holds `title` in the buyer's language. */
  titleKey: MessageKey;
  quick: boolean;
}> = [
  // First, because new-versus-used is the first thing most buyers decide.
  { id: "condition", title: "Condition", titleKey: "listing.filterCondition", quick: true },
  { id: "category", title: "Category", titleKey: "listing.filterCategory", quick: true },
  // Named for what it filters: provenance (genuine, used genuine, aftermarket),
  // not the kind of part. "Part Type" sent buyers looking for brake pads here.
  { id: "partType", title: "Genuine or aftermarket", titleKey: "listing.filterPartType", quick: true },
  { id: "brand", title: "Brand", titleKey: "listing.filterBrand", quick: true },
  { id: "make", title: "Vehicle make", titleKey: "listing.filterMake", quick: true },
  { id: "sourceTag", title: "Stock", titleKey: "listing.filterStock", quick: true },
  { id: "price", title: "Price", titleKey: "common.price", quick: true },
  { id: "interchange", title: "Number matching", titleKey: "listing.filterNumberMatching", quick: false },
];

export type FilterState = Record<FacetField, string[]> & {
  includeInterchange: boolean;
  minPrice: string;
  maxPrice: string;
  /**
   * The currency the price range was typed in. Offers are stored in several
   * currencies, so the range means nothing without it. Empty until a range
   * is set.
   */
  priceCurrency: string;
};

export function buildHref(
  base: SearchParamsShape,
  overrides: Record<string, string | undefined>,
  path = "/search",
) {
  // Changing any filter resets pagination; pass an explicit `page` override
  // to paginate within the current filters.
  const merged: SearchParamsShape = { ...base, page: undefined, ...overrides };
  const qs = new URLSearchParams();
  Object.entries(merged).forEach(([key, value]) => {
    if (value) qs.set(key, value);
  });
  const str = qs.toString();
  // `trailingSlash: true`: `<Link>` adds the slash itself, but `redirect()`
  // (the search page's out-of-range recovery) does not, so a slashless href
  // became a 307 -> 308 chain that Search Console reported.
  const slashed =
    path.includes("?") || path.endsWith("/") ? path : `${path}/`;
  return `${slashed}${str ? `?${str}` : ""}`;
}

/** Parse a csv filter param into a de-duplicated value set. */
export function csvList(value: string | undefined): string[] {
  if (!value) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of value.split(",")) {
    const v = raw.trim();
    if (v && !seen.has(v)) {
      seen.add(v);
      out.push(v);
    }
  }
  return out;
}

export function csvHas(value: string | undefined, item: string): boolean {
  return csvList(value).includes(item);
}

/** Toggle a value in a csv filter param, returning the new csv (or undefined). */
export function toggleCsv(
  value: string | undefined,
  item: string,
): string | undefined {
  const list = csvList(value);
  const next = list.includes(item)
    ? list.filter((v) => v !== item)
    : [...list, item];
  return next.length > 0 ? next.join(",") : undefined;
}

const CONDITION_LABELS: Record<string, MessageKey> = {
  NEW: "common.new",
  USED: "common.used",
  REMANUFACTURED: "listing.conditionRemanufactured",
  REFURBISHED: "listing.conditionRefurbished",
};

/** Buyer wording for an offer condition code ("USED" -> "Used"). */
export function conditionLabel(value: string, t: T = translator("en")): string {
  const key = CONDITION_LABELS[value.toUpperCase()];
  return key ? t(key) : value;
}

/** The catalogue's part types; the English of each is `partTypeLabel`. */
const PART_TYPE_KEYS: Record<PartType, MessageKey> = {
  GENUINE_OEM: "listing.partTypeGenuineOem",
  OEM_EQUIVALENT: "listing.partTypeOemEquivalent",
  AFTERMARKET: "listing.partTypeAftermarket",
  SALVAGE_OEM: "listing.partTypeSalvageOem",
  REMANUFACTURED: "listing.conditionRemanufactured",
  REFURBISHED: "listing.conditionRefurbished",
  PERFORMANCE: "listing.partTypePerformance",
  UNIVERSAL: "listing.partTypeUniversal",
  UNCLASSIFIED: "listing.partTypeUnclassified",
};

export function displayLabelFor(field: FacetField, name: string, t: T = translator("en")): string {
  if (field === "partType") return isPartType(name) ? t(PART_TYPE_KEYS[name]) : partTypeLabel(name);
  if (field === "condition") return conditionLabel(name, t);
  return name;
}

export function paramsToFilterState(params: SearchParamsShape): FilterState {
  const out = {} as FilterState;
  for (const field of MULTI_SELECT_FIELDS) out[field] = csvList(params[field]);
  out.includeInterchange = params.includeInterchange !== "false";
  out.minPrice = params.minPrice ?? "";
  out.maxPrice = params.maxPrice ?? "";
  out.priceCurrency = hasPriceFilter(params) ? priceCurrencyOf(params) : "";
  return out;
}

export function filterStateKey(state: FilterState): string {
  return (
    MULTI_SELECT_FIELDS.map(
      (field) => `${field}:${[...state[field]].sort().join("|")}`,
    ).join(";") +
    `;interchange:${state.includeInterchange};min:${state.minPrice};max:${state.maxPrice}` +
    `;cur:${state.minPrice || state.maxPrice ? state.priceCurrency : ""}`
  );
}

export function filterStateToHref(
  base: SearchParamsShape,
  state: FilterState,
  path = "/search",
): string {
  const overrides: Record<string, string | undefined> = {
    includeInterchange: state.includeInterchange ? undefined : "false",
    minPrice: state.minPrice.trim() || undefined,
    maxPrice: state.maxPrice.trim() || undefined,
    // Sent only with a range, so URLs without a price filter are unchanged.
    priceCurrency:
      state.minPrice.trim() || state.maxPrice.trim()
        ? state.priceCurrency || DEFAULT_PRICE_CURRENCY
        : undefined,
  };
  for (const field of MULTI_SELECT_FIELDS) {
    overrides[field] = state[field].length ? state[field].join(",") : undefined;
  }
  return buildHref(base, overrides, path);
}

/** Currency a price range is read in when the URL does not say. */
export const DEFAULT_PRICE_CURRENCY = "AED";

/** The currency a URL's price range was typed in. */
export function priceCurrencyOf(params: SearchParamsShape): string {
  const code = params.priceCurrency?.trim().toUpperCase();
  return code && /^[A-Z]{3}$/.test(code) ? code : DEFAULT_PRICE_CURRENCY;
}

export function hasPriceFilter(params: SearchParamsShape): boolean {
  return Boolean(params.minPrice || params.maxPrice);
}

export function priceFilterLabel(params: SearchParamsShape, t: T = translator("en")): string | null {
  const min = params.minPrice?.trim();
  const max = params.maxPrice?.trim();
  // The currency is the one the range was typed in, which can differ from
  // the currency prices are being shown in.
  const currency = priceCurrencyOf(params);
  if (min && max) return t("listing.priceRange", { currency, min, max });
  if (min) return t("listing.priceFrom", { currency, min });
  if (max) return t("listing.priceUpTo", { currency, max });
  return null;
}

export function priceStateLabel(
  state: Pick<FilterState, "minPrice" | "maxPrice"> & {
    priceCurrency?: string;
  },
  t: T = translator("en"),
): string | null {
  const min = state.minPrice.trim();
  const max = state.maxPrice.trim();
  // Keep the staged group summary in the same format as the applied chip,
  // currency included: the range is in the currency it was typed in.
  const currency = state.priceCurrency || DEFAULT_PRICE_CURRENCY;
  if (min && max) return t("listing.priceRange", { currency, min, max });
  if (min) return t("listing.priceFrom", { currency, min });
  if (max) return t("listing.priceUpTo", { currency, max });
  return null;
}

/** Keep decimal price inputs parseable and stable while a filter is staged. */
export function normalizePriceInput(value: string): string {
  const cleaned = value.replace(/[^\d.]/g, "");
  const [whole = "", ...fractionParts] = cleaned.split(".");
  const fraction = fractionParts.join("");
  if (!fractionParts.length) return whole;
  return `${whole || "0"}.${fraction}`;
}

/** Return a user-facing error instead of silently dropping malformed ranges. */
export function priceRangeError(
  state: Pick<FilterState, "minPrice" | "maxPrice">,
  t: T = translator("en"),
): string | null {
  const min = state.minPrice.trim();
  const max = state.maxPrice.trim();
  const minValue = min ? Number(min) : undefined;
  const maxValue = max ? Number(max) : undefined;

  if (
    min &&
    (minValue === undefined || !Number.isFinite(minValue) || minValue < 0)
  )
    return t("listing.priceErrorMin");
  if (
    max &&
    (maxValue === undefined || !Number.isFinite(maxValue) || maxValue < 0)
  )
    return t("listing.priceErrorMax");
  if (minValue !== undefined && maxValue !== undefined && minValue > maxValue)
    return t("listing.priceErrorOrder");
  return null;
}

export function countFilterState(state: FilterState): number {
  return (
    MULTI_SELECT_FIELDS.reduce((sum, field) => sum + state[field].length, 0) +
    (state.includeInterchange ? 0 : 1) +
    (state.minPrice || state.maxPrice ? 1 : 0)
  );
}

export function groupSelectedCount(
  groupId: FilterGroupId,
  state: FilterState,
): number {
  switch (groupId) {
    case "category":
      return state.categoryGroup.length + state.category.length;
    case "price":
      return state.minPrice || state.maxPrice ? 1 : 0;
    case "interchange":
      return state.includeInterchange ? 0 : 1;
    default:
      return state[groupId].length;
  }
}

export function groupSelectionSummary(
  groupId: FilterGroupId,
  state: FilterState,
  empty = "Any",
  t: T = translator("en"),
): string {
  const summarize = (values: string[], field: FacetField) => {
    if (values.length === 0) return empty;
    const labels = values.map((value) => displayLabelFor(field, value, t));
    if (labels.length <= 2) return labels.join(", ");
    return `${labels.slice(0, 2).join(", ")} +${labels.length - 2}`;
  };

  switch (groupId) {
    case "category": {
      const values = [...state.categoryGroup, ...state.category];
      return values.length ? summarize(values, "category") : empty;
    }
    case "price":
      return priceStateLabel(state, t) ?? empty;
    case "interchange":
      return state.includeInterchange ? t("listing.replacementIncluded") : t("listing.exactNumberOnly");
    case "condition":
      return summarize(state.condition, "condition");
    case "partType":
      return summarize(state.partType, "partType");
    case "brand":
      return summarize(state.brand, "brand");
    case "make":
      return summarize(state.make, "make");
    case "sourceTag":
      return summarize(state.sourceTag, "sourceTag");
  }
}

/** Total selected values across all multi-select facets (for the drawer badge). */
export function countActiveFilters(params: SearchParamsShape): number {
  return countFilterState(paramsToFilterState(params));
}

/** Remove refinements without throwing away the buyer's search or display choices. */
export function clearFiltersHref(
  params: SearchParamsShape,
  path = "/search",
): string {
  const overrides: Record<string, string | undefined> = {
    condition: undefined,
    includeInterchange: undefined,
    minPrice: undefined,
    maxPrice: undefined,
    priceCurrency: undefined,
  };
  for (const field of MULTI_SELECT_FIELDS) overrides[field] = undefined;
  return buildHref(params, overrides, path);
}
