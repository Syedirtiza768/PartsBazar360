import { SearchAdvertisingTracker } from "@/components/SearchAdvertisingTracker";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { buttonClasses } from "@repo/ui/button";
import { EmptyState } from "@repo/ui/empty-state";
import { SearchIcon, CarIcon } from "@repo/ui/icons";
import {
  absoluteUrl,
  decideFacetIndexability,
  readConditionFromQuery,
  searchPath,
  taxonomyPath,
  type FacetState,
} from "@repo/catalog-contracts";
import { INTERNAL_API_URL } from "@/lib/api";
import { NOINDEX_ROBOTS } from "@/lib/seo";
import { ProductCard } from "@/components/ProductCard";
import { SortSelect } from "@/components/SortSelect";
import { PageSizeSelect } from "@/components/PageSizeSelect";
import { Pagination } from "@/components/Pagination";
import { VehicleModeBanner } from "@/components/VehicleModeBanner";
import { VehicleScopeLink } from "@/components/VehicleScopeLink";
import {
  AllConditionsLink,
  ConditionListingSync,
} from "@/components/ConditionControl";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { searchCrumbs } from "@/lib/search-crumbs";
import {
  SearchAdjustedNotice,
  SearchAlsoSearched,
  SearchNoMatch,
  SearchNumberSuggestions,
  SearchNoBrandMatch,
  SearchNoVehicleMatch,
  SearchReadAsBrand,
  SearchReadAsFilter,
  SearchReadAsVehicle,
} from "@/components/SearchNoMatch";
import { FilterDrawer } from "@/components/FilterDrawer";
import { QuickFilterRow } from "@/components/FilterSectionsClient";
import {
  ActiveFilterChips,
  countActiveFilters,
  buildHref,
  type SearchParamsShape,
} from "@/components/FilterSidebar";
import type { BrowseResponse, FacetsResponse } from "@/lib/types";

const DEFAULT_PAGE_SIZE = 75;
// Keep the selector within the API's hard limit so the rendered range and the
// number of cards returned by the server cannot diverge.
const ALLOWED_PAGE_SIZES = [75, 150, 200] as const;

function resolvePageSize(value?: string): number {
  const n = value ? parseInt(value, 10) : DEFAULT_PAGE_SIZE;
  return (ALLOWED_PAGE_SIZES as readonly number[]).includes(n)
    ? n
    : DEFAULT_PAGE_SIZE;
}

interface SearchPageProps {
  searchParams: Promise<{
    vehicleConfigId?: string;
    q?: string;
    category?: string;
    categoryGroup?: string;
    brand?: string;
    make?: string;
    partType?: string;
    condition?: string;
    sourceTag?: string;
    minPrice?: string;
    maxPrice?: string;
    sort?: "relevance" | "newest" | "price_asc" | "price_desc";
    page?: string;
    pageSize?: string;
    includeInterchange?: string;
    /** Currency minPrice and maxPrice were typed in. */
    priceCurrency?: string;
    /** The search as typed, when a condition word in it was turned into a filter. */
    was?: string;
    /** "off" = match the buyer's own words only, no equivalent part names. */
    synonyms?: string;
  }>;
}

// null = request failed (distinct from an empty result set).
async function getResults(
  params: Awaited<SearchPageProps["searchParams"]>,
): Promise<BrowseResponse | null> {
  const qs = new URLSearchParams();
  if (params.vehicleConfigId) qs.set("vehicleConfigId", params.vehicleConfigId);
  if (params.q) qs.set("q", params.q);
  if (params.category) qs.set("category", params.category);
  if (params.categoryGroup) qs.set("categoryGroup", params.categoryGroup);
  if (params.brand) qs.set("brand", params.brand);
  if (params.make) qs.set("make", params.make);
  if (params.partType) qs.set("partType", params.partType);
  if (params.condition) qs.set("condition", params.condition);
  if (params.sourceTag) qs.set("sourceTag", params.sourceTag);
  if (params.minPrice) qs.set("minPrice", params.minPrice);
  if (params.maxPrice) qs.set("maxPrice", params.maxPrice);
  if ((params.minPrice || params.maxPrice) && params.priceCurrency)
    qs.set("priceCurrency", params.priceCurrency);
  if (params.sort) qs.set("sort", params.sort);
  if (params.page) qs.set("page", params.page);
  // Only send when the buyer opted out — the API defaults interchange on.
  if (params.includeInterchange === "false")
    qs.set("includeInterchange", "false");
  if (params.synonyms === "off") qs.set("synonyms", "off");
  qs.set("pageSize", String(resolvePageSize(params.pageSize)));

  try {
    // Anonymous catalog browse is safe to cache briefly. Fitment / vehicle
    // searches stay live so stock and verified-fit sets stay current.
    const res = await fetch(
      `${INTERNAL_API_URL}/search/parts?${qs.toString()}`,
      {
        ...(params.vehicleConfigId
          ? { cache: "no-store" as const }
          : { next: { revalidate: 30 } }),
        signal: AbortSignal.timeout(12_000),
      },
    );
    if (!res.ok) return null;
    const body = (await res.json()) as BrowseResponse;
    // The API answers 200 with a flag when the search itself failed, so a
    // failure is not shown as "no parts match".
    return body?.searchFailed ? null : body;
  } catch {
    return null;
  }
}

/**
 * Search is a tool, not an SEO surface.
 *
 * Every `/search` URL is `noindex, follow`: the indexable equivalents are the
 * taxonomy landing pages (`/parts/category/…`, `/brands/…`, `/vehicles/…`),
 * which carry real copy, breadcrumbs, and collection markup. Indexing search
 * URLs *as well* would put two of our own pages in front of the same query and
 * expose every filter permutation as a crawlable near-duplicate.
 *
 * `follow` matters: the result grid is a legitimate discovery path into deep
 * inventory, so links from it are still crawled. And when the filter state
 * corresponds to exactly one taxonomy node, the canonical points at that
 * node's landing page, consolidating any signals the search URL picks up.
 */
export async function generateMetadata({
  searchParams,
}: SearchPageProps): Promise<Metadata> {
  const params = await searchParams;
  const decision = decideFacetIndexability(params as FacetState);

  const label = [params.brand, params.category, params.make]
    .filter(Boolean)
    .join(" ");
  const title = params.q
    ? `Search results for “${params.q}” | PartsBazar360`
    : label
      ? `${label} parts — search | PartsBazar360`
      : "Search auto parts | PartsBazar360";

  const description = params.q
    ? `Live marketplace results for “${params.q}”. Compare condition, part numbers, seller terms and shipping.`
    : "Search new, used and OEM automotive parts by vehicle, part number or category with visible fitment evidence and seller terms.";

  // A single-facet search consolidates into the landing page that owns that
  // term; anything else consolidates into the bare search entry point.
  const canonical =
    decision.landingFacet && decision.landingValue
      ? absoluteUrl(
          taxonomyPath({
            kind: decision.landingFacet === "categoryGroup" ? "categoryGroup" : decision.landingFacet,
            name: decision.landingValue,
            productCount: 0,
          }),
        )
      : absoluteUrl(searchPath({}));

  return {
    title,
    description,
    alternates: { canonical },
    robots: NOINDEX_ROBOTS,
  };
}

export default async function SearchPage({ searchParams }: SearchPageProps) {
  const params = await searchParams;

  // "used alternator" asks for alternators that are used, not for the word
  // "used" in a title. Read the condition word, and send the buyer to the same
  // search with the ordinary Condition filter set, where it shows as a chip
  // they can remove. Skipped when they already chose a condition, or asked for
  // their exact words.
  if (params.q && !params.condition && !params.was && params.synonyms !== "off") {
    const reading = readConditionFromQuery(params.q);
    if (reading) {
      const carried: SearchParamsShape = {};
      for (const [key, value] of Object.entries(params)) {
        if (typeof value === "string" && value && key !== "page") carried[key] = value;
      }
      redirect(
        buildHref(carried, {
          q: reading.query,
          condition: reading.condition,
          was: params.q,
        }),
      );
    }
  }
  // Shown only when the URL really is the reading of `was`, so the note cannot
  // be made to claim something the page did not do.
  const readFrom = params.was ? readConditionFromQuery(params.was) : null;
  const conditionReading =
    readFrom &&
    readFrom.query === params.q &&
    readFrom.condition === params.condition
      ? readFrom
      : null;

  const isFitmentMode = Boolean(params.vehicleConfigId);
  const page = Math.max(1, params.page ? parseInt(params.page, 10) || 1 : 1);
  const pageSize = resolvePageSize(params.pageSize);
  const hasQuery = Boolean(params.q);
  // Relevance is the default for a keyword search; a no-query browse defaults
  // to newest so the feed order is stable rather than score-arbitrary.
  const sort = params.sort || (hasQuery ? "relevance" : "newest");

  const results = await getResults(params);

  // Browse returns facets scoped to the other active filters, so counts agree
  // with the visible result set. Vehicle mode is the same query with one more
  // filter, so it has facets and sorting too.
  const facets: FacetsResponse = results?.facets ?? {
    brands: [],
    categories: [],
    categoryGroups: [],
    makes: [],
    partTypes: [],
    conditions: [],
    sourceTags: [],
  };

  // Both browse and fitment search are server-paginated via the API.
  let totalPages = 1;
  if (results) {
    const raw = Math.ceil(results.total / (results.limit || pageSize));
    // Never link pages beyond the OpenSearch result window — they would load
    // empty. For catalogs under the window this is a no-op.
    totalPages = Math.max(1, Math.min(raw, results.maxPage || raw));
  }

  // A page beyond the result set (stale bookmark, hand-edited URL, or a filter
  // change that shrank the catalog while a deep page was shared) must recover
  // to the last valid page — not render "No parts match" over a query that
  // DID match (the API now reports the true total + pageOutOfRange for
  // beyond-window pages instead of a fake 0).
  if (
    results &&
    results.total > 0 &&
    results.items.length === 0 &&
    page > totalPages
  ) {
    redirect(
      buildHref(
        {
          vehicleConfigId: params.vehicleConfigId,
          q: params.q,
          category: params.category,
          categoryGroup: params.categoryGroup,
          brand: params.brand,
          make: params.make,
          partType: params.partType,
          condition: params.condition,
          sourceTag: params.sourceTag,
          minPrice: params.minPrice,
          maxPrice: params.maxPrice,
          priceCurrency: params.priceCurrency,
          sort: params.sort,
          includeInterchange: params.includeInterchange,
          synonyms: params.synonyms === "off" ? "off" : undefined,
          pageSize: params.pageSize,
        },
        { page: String(totalPages) },
      ),
    );
  }

  const paramsShape: SearchParamsShape = {
    vehicleConfigId: params.vehicleConfigId,
    q: params.q,
    category: params.category,
    categoryGroup: params.categoryGroup,
    brand: params.brand,
    make: params.make,
    partType: params.partType,
    condition: params.condition,
    sourceTag: params.sourceTag,
    minPrice: params.minPrice,
    maxPrice: params.maxPrice,
    priceCurrency:
      params.minPrice || params.maxPrice ? params.priceCurrency : undefined,
    sort: params.sort,
    includeInterchange: params.includeInterchange,
    synonyms: params.synonyms === "off" ? "off" : undefined,
    pageSize: params.pageSize,
  };

  const activeFilterCount = countActiveFilters(paramsShape);
  const showFilters =
    results !== null &&
    (isFitmentMode ||
      Boolean(params.q) ||
      activeFilterCount > 0 ||
      facets.categories.length > 0 ||
      facets.categoryGroups.length > 0 ||
      facets.brands.length > 0 ||
      facets.makes.length > 0 ||
      facets.partTypes.length > 0 ||
      (facets.conditions ?? []).length > 0 ||
      facets.sourceTags.length > 0);
  const resultCount = results?.total;
  const interchangeOff = params.includeInterchange === "false";
  const isAtLeast = results?.totalRelation === "gte";
  // Set when the typed query matched nothing and the API is showing results
  // for a stated adjustment (a spelling fix, or the query without words no
  // listing mentions). Only meaningful for a keyword search.
  const relaxation = params.q ? results?.relaxation : undefined;
  const isAdjusted = Boolean(
    results?.relaxed && relaxation?.applied && results.total > 0,
  );
  // The query was only part numbers: the API does not relax those, so a zero
  // here means "no listing carries this number", and the page says exactly that.
  const isIdentifierQuery = Boolean(results?.identifierQuery && params.q);
  const readNumbers = results?.partNumbers ?? [];
  // A vehicle the API read out of the typed search.
  const vehicleReading = params.q ? results?.vehicleReading : undefined;
  // A product brand the API read out of the typed search.
  const brandReading = params.q ? results?.brandReading : undefined;
  // Listed numbers that start with a part number that matched nothing.
  const numberSuggestions =
    isIdentifierQuery && results?.total === 0
      ? (results.numberSuggestions ?? [])
      : [];

  // "Listed for", not "fit": these are catalog compatibility entries, and the
  // cards say "Likely fit" at most. A positive fit claim needs an approved
  // exact-fit source (docs/decisions.md 2026-10-09).
  const heading = isFitmentMode
    ? params.q
      ? `“${params.q}” for your vehicle`
      : "Parts listed for your vehicle"
    : params.q
      ? `Results for “${params.q}”`
      : params.category
        ? `${params.category} parts`
        : params.categoryGroup
          ? `${params.categoryGroup} parts`
          : params.brand
            ? `${params.brand} parts`
            : "Shop all parts";

  const effectivePageSize = results?.limit || pageSize;
  const rangeStart =
    results && results.total > 0 ? (page - 1) * effectivePageSize + 1 : 0;
  const rangeEnd = results
    ? Math.min(page * effectivePageSize, results.total)
    : 0;

  return (
    <div className="mx-auto max-w-wide gutter py-6 sm:py-8">
      {results && params.q && <SearchAdvertisingTracker query={params.q} />}
      <div className="space-y-3">
        <Breadcrumbs
          crumbs={searchCrumbs(paramsShape, { vehicleMode: isFitmentMode })}
        />
        {isFitmentMode ? (
          <VehicleModeBanner
            configId={params.vehicleConfigId!}
            allPartsHref={buildHref(paramsShape, { vehicleConfigId: undefined })}
          />
        ) : (
          <VehicleScopeLink params={paramsShape} />
        )}
        {/* Keeps this page and the header's All / New / Used choice in step.
            Never applied to a part-number search. */}
        <ConditionListingSync
          path="/search"
          params={paramsShape}
          applicable={!isIdentifierQuery}
        />
        <div className="min-w-0">
          <h1 className="text-balance text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {heading}
          </h1>
          <p className="mt-1 text-sm text-graphite-600">
            {results === null ? (
              "Results unavailable"
            ) : results.total === 0 ? (
              isFitmentMode ? (
                "No listed matches for this vehicle"
              ) : isIdentifierQuery ? (
                "No listing carries this part number"
              ) : (
                "No matching parts"
              )
            ) : (
              <>
                Showing{" "}
                <span className="font-semibold text-slate-900">
                  {rangeStart.toLocaleString()}–{rangeEnd.toLocaleString()}
                </span>{" "}
                of{" "}
                <span className="font-semibold text-slate-900">
                  {results.total.toLocaleString()}
                  {isAtLeast ? "+" : ""}
                </span>{" "}
                {isFitmentMode
                  ? "parts with a compatibility entry for this vehicle"
                  : results.total === 1
                    ? "part"
                    : "parts"}
              </>
            )}
          </p>
        </div>

        <div className="sticky top-[7.75rem] z-30 -mx-2 flex min-h-14 items-center justify-between gap-3 border-y border-slate-200 bg-white/95 px-2 py-2 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-white/85 md:top-[6.5rem]">
          {/* The count never shrinks: on a phone it was cut to "2..". The
              sort control gives way instead. */}
          <p className="shrink-0 whitespace-nowrap text-sm font-semibold text-slate-900" aria-live="polite">
            {results === null
              ? "Results unavailable"
              : isFitmentMode
                ? `${results.total.toLocaleString()} possible ${results.total === 1 ? "match" : "matches"}`
                : `${results.total.toLocaleString()}${isAtLeast ? "+" : ""} ${results.total === 1 ? "part" : "parts"}`}
          </p>
          <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
            {showFilters && (
              <FilterDrawer
                activeCount={activeFilterCount}
                facets={facets}
                params={paramsShape}
                resultCount={resultCount}
              />
            )}
            <SortSelect current={sort} />
            <div className="hidden md:block">
              <PageSizeSelect current={pageSize} />
            </div>
          </div>
        </div>

        <ActiveFilterChips
          params={paramsShape}
          vehicleReading={vehicleReading}
          brandReading={brandReading}
        />
        {vehicleReading && (
          <SearchReadAsVehicle
            reading={vehicleReading}
            params={paramsShape}
            bestMatch={!params.sort || params.sort === "relevance"}
            asTyped={!brandReading}
          />
        )}
        {brandReading && (
          <SearchReadAsBrand
            reading={brandReading}
            params={paramsShape}
            bestMatch={!params.sort || params.sort === "relevance"}
          />
        )}
        {readNumbers.length > 0 && results && results.total > 0 && (
          <p className="text-xs text-graphite-600">
            Read as part number{readNumbers.length === 1 ? "" : "s"}:{" "}
            <span className="font-mono font-semibold text-slate-900">
              {readNumbers.join(", ")}
            </span>
            . Spaces, dashes and letter case are ignored.
          </p>
        )}
        {conditionReading && params.was && (
          <SearchReadAsFilter
            typed={params.was}
            words={conditionReading.words}
            condition={conditionReading.condition}
            params={paramsShape}
          />
        )}
        {params.q &&
          results &&
          (params.synonyms === "off" || (results.synonyms?.length ?? 0) > 0) && (
            <SearchAlsoSearched
              synonyms={results.synonyms ?? []}
              off={params.synonyms === "off"}
              params={paramsShape}
            />
          )}
        {showFilters && (
          <div className="hidden lg:block">
            <QuickFilterRow facets={facets} params={paramsShape} resultCount={resultCount} />
          </div>
        )}
        {isAdjusted && relaxation && params.q && (
          <SearchAdjustedNotice
            typed={params.q}
            relaxation={relaxation}
            params={paramsShape}
          />
        )}
      </div>

      <div className="pt-6">
        <div className="min-w-0">
          {results && results.items.length === 0 && params.condition && (
            <AllConditionsLink
              countParams={paramsShape}
              href={buildHref(paramsShape, { condition: undefined })}
              condition={params.condition}
              className="mb-4"
            />
          )}
          {results === null ? (
            <EmptyState
              variant="page"
              icon={<SearchIcon />}
              title="We couldn't load results"
              description="Something went wrong on our side. Reload the page or try again in a moment."
            >
              <Link
                href={buildHref(paramsShape, {})}
                className={buttonClasses({ variant: "outline" })}
              >
                Try again
              </Link>
            </EmptyState>
          ) : results.items.length === 0 && brandReading?.wider?.length ? (
            <SearchNoBrandMatch
              reading={brandReading}
              vehicleLabel={vehicleReading?.label}
              params={paramsShape}
              sourceHref={`/support?category=GENERAL&subject=${encodeURIComponent(`Source request: ${params.q}`)}`}
            />
          ) : results.items.length === 0 &&
            vehicleReading?.wider?.length ? (
            <SearchNoVehicleMatch
              reading={vehicleReading}
              params={paramsShape}
              sourceHref={`/support?category=GENERAL&subject=${encodeURIComponent(`Source request: ${params.q}`)}`}
            />
          ) : results.items.length === 0 &&
            relaxation &&
            params.q &&
            !isIdentifierQuery ? (
            <SearchNoMatch
              typed={params.q}
              relaxation={relaxation}
              params={paramsShape}
              inVehicleMode={isFitmentMode}
            />
          ) : results.items.length === 0 ? (
            <EmptyState
              variant="page"
              icon={isFitmentMode ? <CarIcon /> : <SearchIcon />}
              title={
                isFitmentMode
                  ? "No listed matches for this vehicle"
                  : isIdentifierQuery
                    ? `No listing carries ${readNumbers.join(", ") || "this number"}`
                    : "No parts match"
              }
              description={
                isFitmentMode
                  ? "Only parts with a compatibility entry for this exact vehicle are listed here. Many listings have no fitment data yet, so the full catalog may still hold the part: search it by part name or OE number, or ask us to check."
                  : isIdentifierQuery
                    ? numberSuggestions.length > 0
                      ? "No listing carries exactly this number. It may be incomplete: the numbers below are listed and start with it."
                      : "We looked for this number as a manufacturer number, an OE number and a cross-reference, ignoring spaces, dashes and case. Check the number, or ask us to source it."
                  : interchangeOff && params.q
                    ? "Interchange matching is off, so only this part's own number was searched. A superseded or cross-reference number won't match — try turning interchange on."
                    : params.q
                      ? "That number or term didn't match a listing. If it's a superseded or cross-reference number, we can still source it for you."
                      : "Try removing a filter or searching by part name or OE number."
              }
            >
              {isFitmentMode ? (
                <>
                  <Link
                    href={buildHref(paramsShape, { vehicleConfigId: undefined })}
                    rel="nofollow"
                    className={buttonClasses()}
                  >
                    {params.q ? "Search all parts" : "Browse all parts"}
                  </Link>
                  <Link
                    href="/support"
                    className={buttonClasses({ variant: "outline" })}
                  >
                    Ask support
                  </Link>
                </>
              ) : (
                <>
                  {params.q && numberSuggestions.length > 0 && (
                    <SearchNumberSuggestions
                      typed={readNumbers.join(", ") || params.q}
                      suggestions={numberSuggestions}
                      params={paramsShape}
                    />
                  )}
                  {interchangeOff && params.q && (
                    <Link
                      href={buildHref(paramsShape, {
                        includeInterchange: undefined,
                      })}
                      className={buttonClasses()}
                    >
                      Include interchange numbers
                    </Link>
                  )}
                  {params.q && (
                    <Link
                      href={`/support?category=GENERAL&subject=${encodeURIComponent(`Source request: ${params.q}`)}`}
                      className={buttonClasses({
                        variant: interchangeOff ? "outline" : "primary",
                      })}
                    >
                      Ask us to source “{params.q}”
                    </Link>
                  )}
                  <Link
                    href="/search"
                    className={buttonClasses({ variant: "outline" })}
                  >
                    Clear search &amp; filters
                  </Link>
                </>
              )}
            </EmptyState>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 xs:grid-cols-2 sm:gap-4 md:grid-cols-3 xl:grid-cols-4 3xl:grid-cols-5">
                {results.items.map((part) => (
                  <ProductCard
                    key={part.id}
                    part={part}
                  fitmentContext="auto"
                  />
                ))}
              </div>

              <Pagination
                page={page}
                totalPages={totalPages}
                hrefFor={(p) => buildHref(paramsShape, { page: String(p) })}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
