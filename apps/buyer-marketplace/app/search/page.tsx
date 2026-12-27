import { AlertButton } from "@/components/AlertButton";
import { readArabicQuery } from "@/lib/i18n/arabic-search";
import { SearchFailureTracker } from "@/components/SearchFailureTracker";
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
import { ListingLayout, ListToolbar, ResultList } from "@/components/ListingLayout";
import { SearchDraftSync } from "@/components/SearchDraftSync";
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
import {
  ActiveFilterChips,
  countActiveFilters,
  buildHref,
  type SearchParamsShape,
} from "@/components/FilterSidebar";
import { numberLocale, translator } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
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
    sort?: "relevance" | "recommended" | "newest" | "price_asc" | "price_desc";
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
  // With no keyword there is nothing to match, so the list opens on "Recommended".
  const sort = params.sort || (params.q ? undefined : "recommended");
  if (sort) qs.set("sort", sort);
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
  // A link with a search in Arabic: part titles are English, so it is read into English first.
  if (params.q) {
    const arabic = readArabicQuery(params.q);
    if (arabic.changed) params.q = arabic.query;
  }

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
  // to "Recommended": clear photos first, mixed across sources and categories.
  const sort = params.sort || (hasQuery ? "relevance" : "recommended");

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

  const lang = await getLang();
  const t = translator(lang);
  // Counts read as they did in English; Arabic keeps Western digits.
  const num = (value: number) => (lang === "en" ? value.toLocaleString() : value.toLocaleString(numberLocale(lang)));
  // Part numbers inside an Arabic sentence keep their own left-to-right order.
  const ltr = (text: string) => (lang === "ar" ? `\u2066${text}\u2069` : text);

  // "Listed for", not "fit": these are catalog compatibility entries, and the
  // cards say "Likely fit" at most. A positive fit claim needs an approved
  // exact-fit source (docs/decisions.md 2026-10-09).
  const heading = isFitmentMode
    ? params.q
      ? t("listing.searchHeadingQueryForVehicle", { query: params.q })
      : t("listing.searchHeadingForVehicle")
    : params.q
      ? t("listing.searchHeadingResults", { query: params.q })
      : params.category
        ? params.category.split(",").join(", ")
        : params.categoryGroup
          ? t("listing.namedParts", { name: params.categoryGroup })
          : params.brand
            ? t("listing.namedParts", { name: params.brand })
            : t("common.allParts");

  const effectivePageSize = results?.limit || pageSize;
  const rangeStart =
    results && results.total > 0 ? (page - 1) * effectivePageSize + 1 : 0;
  const rangeEnd = results
    ? Math.min(page * effectivePageSize, results.total)
    : 0;

  const sourceHref = `/support?category=GENERAL&subject=${encodeURIComponent(`Please find: ${params.q ?? "a part"}`)}`;

  return (
    <div className="mx-auto max-w-wide gutter pb-12 pt-2 lg:pt-4">
      {results && params.q && <SearchAdvertisingTracker query={params.q} />}
      <SearchDraftSync query={params.q ?? ""} />
      {/* Keeps this page and the header's All / New / Used choice in step.
          Never applied to a part-number search. */}
      <ConditionListingSync path="/search" params={paramsShape} applicable={!isIdentifierQuery} />
      {/* On a phone the Browse tab leads back up. */}
      <div className="max-sm:hidden"><Breadcrumbs crumbs={searchCrumbs(paramsShape, { vehicleMode: isFitmentMode }, t)} /></div>

      <header className="mt-1 sm:mt-2">
        <h1 className="page-title break-words" dir="auto">{heading}</h1>
        <p className="mt-1 text-graphite-700" role="status">
          {results === null
            ? t("listing.searchNotLoaded")
            : results.total === 0
              ? t("listing.searchNoPartsFound")
              : totalPages > 1
                ? t("listing.rangeOfParts", { start: num(rangeStart), end: num(rangeEnd), total: `${num(results.total)}${isAtLeast ? "+" : ""}` })
                : t(results.total === 1 ? "listing.partsCountOne" : "listing.partsCountMany", { n: num(results.total) })}
        </p>
      </header>

      <ListingLayout facets={showFilters ? facets : null} params={paramsShape} resultCount={resultCount} t={t}>
        <div className="mb-1 empty:hidden lg:mb-2">
          {isFitmentMode ? (
            <VehicleModeBanner configId={params.vehicleConfigId!} allPartsHref={buildHref(paramsShape, { vehicleConfigId: undefined })} />
          ) : (
            <VehicleScopeLink params={paramsShape} />
          )}
        </div>
        {results !== null && (showFilters || results.total > 1) && (
          <ListToolbar>
            {showFilters && <FilterDrawer activeCount={activeFilterCount} facets={facets} params={paramsShape} resultCount={resultCount} />}
            {results.total > 1 && <SortSelect current={sort} keyword={hasQuery} />}
            {totalPages > 1 && <div className="hidden lg:block"><PageSizeSelect current={pageSize} /></div>}
          </ListToolbar>
        )}
        <div className="mb-3 mt-1 space-y-2 empty:hidden lg:mb-4">
          <ActiveFilterChips params={paramsShape} vehicleReading={vehicleReading} brandReading={brandReading} />
          {vehicleReading && (
            <SearchReadAsVehicle reading={vehicleReading} params={paramsShape} bestMatch={!params.sort || params.sort === "relevance"} asTyped={!brandReading} />
          )}
          {brandReading && (
            <SearchReadAsBrand reading={brandReading} params={paramsShape} bestMatch={!params.sort || params.sort === "relevance"} />
          )}
          {readNumbers.length > 0 && results && results.total > 0 && (
            <p className="text-sm text-graphite-700">
              {readNumbers.length === 1 ? t("listing.searchedNumberOne") : t("listing.searchedNumberMany")}{" "}
              <span className="part-number ltr-isolate font-semibold text-graphite-950">{readNumbers.join(", ")}</span>{t("listing.searchedNumberAfter")}
            </p>
          )}
          {conditionReading && params.was && (
            <SearchReadAsFilter typed={params.was} words={conditionReading.words} condition={conditionReading.condition} params={paramsShape} />
          )}
          {params.q && results && (params.synonyms === "off" || (results.synonyms?.length ?? 0) > 0) && (
            <SearchAlsoSearched synonyms={results.synonyms ?? []} off={params.synonyms === "off"} params={paramsShape} />
          )}
          {isAdjusted && relaxation && params.q && <SearchAdjustedNotice typed={params.q} relaxation={relaxation} params={paramsShape} />}
          {results && results.items.length === 0 && params.condition && (
            <AllConditionsLink countParams={paramsShape} href={buildHref(paramsShape, { condition: undefined })} condition={params.condition} />
          )}
        </div>
        <div>
          {results?.items.length === 0 && params.q && <SearchFailureTracker query={params.q} isNumber={isIdentifierQuery} />}
          {results === null ? (
            <EmptyState heading="h2"
              variant="page"
              icon={<SearchIcon />}
              title={t("listing.searchNotLoaded")}
              description={t("listing.searchNotLoadedHelp")}
            >
              <a href={`/buyer${buildHref(paramsShape, {})}`} className={buttonClasses()}>{t("common.tryAgain")}</a>
              <Link href={sourceHref} className={buttonClasses({ variant: "outline" })}>{t("listing.searchAskFindPart")}</Link>
            </EmptyState>
          ) : results.items.length === 0 && brandReading?.wider?.length ? (
            <SearchNoBrandMatch
              reading={brandReading}
              vehicleLabel={vehicleReading?.label}
              params={paramsShape}
              sourceHref={sourceHref}
            />
          ) : results.items.length === 0 &&
            vehicleReading?.wider?.length ? (
            <SearchNoVehicleMatch
              reading={vehicleReading}
              params={paramsShape}
              sourceHref={sourceHref}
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
            <EmptyState heading="h2"
              variant="page"
              icon={isFitmentMode ? <CarIcon /> : <SearchIcon />}
              title={
                isFitmentMode
                  ? t("listing.searchNoVehicleListing")
                  : isIdentifierQuery
                    ? readNumbers.join(", ")
                      ? t("listing.searchNoListingHasNumbers", { numbers: ltr(readNumbers.join(", ")) })
                      : t("listing.searchNoListingHasThisNumber")
                    : t("listing.searchNoPartsMatch")
              }
              description={
                isFitmentMode
                  ? t("listing.searchHelpVehicle")
                  : isIdentifierQuery
                    ? numberSuggestions.length > 0
                      ? t("listing.searchHelpNumberPartial")
                      : t("listing.searchHelpNumber")
                    : interchangeOff && params.q
                      ? t("listing.searchHelpExactOnly")
                      : params.q
                        ? t("listing.searchHelpWords")
                        : t("listing.searchHelpFilters")
              }
            >
              {isFitmentMode ? (
                <>
                  <Link
                    href={buildHref(paramsShape, { vehicleConfigId: undefined })}
                    rel="nofollow"
                    className={buttonClasses()}
                  >
                    {params.q ? t("listing.searchAllParts") : t("listing.browseAllParts")}
                  </Link>
                  <Link
                    href="/support?category=FITMENT"
                    className={buttonClasses({ variant: "outline" })}
                  >
                    {t("listing.searchAskUs")}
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
                      {t("listing.includeReplacementNumbers")}
                    </Link>
                  )}
                  {params.q && (
                    <Link
                      href={sourceHref}
                      className={buttonClasses({
                        variant: interchangeOff ? "outline" : "primary",
                      })}
                    >
                      {t("listing.searchAskFindIt")}
                    </Link>
                  )}
                  {params.q && <AlertButton query={params.q} />}
                  <Link
                    href="/search"
                    className={buttonClasses({ variant: "outline" })}
                  >
                    {t("listing.browseAllParts")}
                  </Link>
                </>
              )}
            </EmptyState>
          ) : (
            <>
              <ResultList items={results.items} />

              <Pagination
                page={page}
                totalPages={totalPages}
                hrefFor={(p) => buildHref(paramsShape, { page: String(p) })}
              />
            </>
          )}
        </div>
      </ListingLayout>
    </div>
  );
}
