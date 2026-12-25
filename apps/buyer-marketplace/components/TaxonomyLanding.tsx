import Link from "next/link";
import { notFound } from "next/navigation";
import { buttonClasses } from "@repo/ui/button";
import { EmptyState } from "@repo/ui/empty-state";
import { SearchIcon } from "@repo/ui/icons";
import {
  absoluteUrl,
  partPath,
  taxonomyPath,
  titleCase,
  type SeoInternalLink,
  type SeoTaxonomyInput,
} from "@repo/catalog-contracts";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { Pagination } from "@/components/Pagination";
import { FilterDrawer } from "@/components/FilterDrawer";
import {
  ActiveFilterChips,
  buildHref,
  countActiveFilters,
  type SearchParamsShape,
} from "@/components/FilterSidebar";
import { ListingLayout, ListToolbar, ResultList } from "@/components/ListingLayout";
import { MarqueShelf } from "@/components/MarqueShelf";
import { SeoLinkCloud } from "@/components/SeoLinkCloud";
import { SortSelect } from "@/components/SortSelect";
import { VehicleScopeLink } from "@/components/VehicleScopeLink";
import {
  AllConditionsLink,
  ConditionListingSync,
} from "@/components/ConditionControl";
import { guidesForGroup } from "@/lib/guides";
import { numberLocale, translator } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { taxonomySeo } from "@/lib/seo";
import type { FacetsResponse } from "@/lib/types";
import {
  getSiblingLinks,
  getTaxonomyListingTotal,
  getTaxonomyListings,
  taxonomySort,
  TAXONOMY_PAGE_SIZE,
  type TaxonomyNode,
} from "@/lib/taxonomy";

const PAGE_SIZE = TAXONOMY_PAGE_SIZE;
function taxonomyScopeParams(node: TaxonomyNode): SearchParamsShape {
  switch (node.kind) {
    case "category":
      return { category: node.name };
    case "categoryGroup":
      return { categoryGroup: node.name };
    case "brand":
      return { brand: node.name };
    case "make":
      return { make: node.name };
    case "model":
    case "modelYear": {
      const make = node.parents?.find((parent) => parent.kind === "make")?.name;
      return {
        ...(make ? { make } : {}),
        q: node.name,
      };
    }
    default:
      return {};
  }
}

/**
 * Turn a resolved taxonomy node into the engine's input shape.
 *
 * `productCount` comes from the catalog, not from the current page of
 * results, because eligibility is a property of the node's whole inventory.
 * `listingCount` is the unfiltered search total, the number the page copy
 * states, so it matches the grid and the homepage tile.
 */
export function toTaxonomyInput(
  node: TaxonomyNode,
  page: number,
  totalPages: number,
  listingCount?: number | null,
): SeoTaxonomyInput {
  return {
    kind: node.kind,
    name: node.name,
    productCount: node.productCount,
    ...(listingCount != null ? { listingCount } : {}),
    ...(node.parents ? { parents: node.parents } : {}),
    ...(node.year !== undefined ? { year: node.year } : {}),
    ...(node.updatedAt ? { updatedAt: node.updatedAt } : {}),
    page,
    totalPages,
  };
}

/**
 * One renderer for every taxonomy landing page.
 *
 * Categories, systems, brands, makes, and models all render through this, so
 * a new taxonomy dimension is a new route file plus a resolver call — the
 * metadata, canonical, breadcrumbs, schema, pagination, and internal links
 * come with it. That is what stops SEO quality depending on which developer
 * wrote which landing page.
 */
export async function TaxonomyLanding({
  node,
  page,
  searchParams,
}: {
  node: TaxonomyNode;
  page: number;
  searchParams?: SearchParamsShape;
}) {
  const rawFilterParams = searchParams ?? {};
  const filterParams: SearchParamsShape = {
    ...taxonomyScopeParams(node),
    ...rawFilterParams,
  };
  const results = await getTaxonomyListings(node, {
    page,
    pageSize: PAGE_SIZE,
    filters: filterParams,
  });

  // A node the catalog reports but that returns nothing is a soft 404 waiting
  // to happen: 404 outright rather than publishing an empty indexable grid.
  //
  // That is about the node itself. When the buyer's own filters are what
  // leave nothing, a 404 throws them out of the category with no way back to
  // the filters, so that case renders the page with an empty state (marked
  // noindex below) and the filter controls still in place.
  const filteredToNothing =
    !!results && results.total === 0 && countActiveFilters(rawFilterParams) > 0;
  if (!results || (results.total === 0 && !filteredToNothing)) notFound();

  const totalPages = Math.max(
    1,
    Math.min(
      Math.ceil(results.total / (results.limit || PAGE_SIZE)),
      results.maxPage || Number.MAX_SAFE_INTEGER,
    ),
  );

  // A page number past the end is not a real page. 404 instead of rendering
  // an empty one, so crawlers cannot walk into unbounded pagination.
  if (page > totalPages) notFound();

  // Deduped with the grid fetch on an unfiltered page 1; on a filtered or
  // later page it is one more cached request for the category-wide total.
  const listingCount = await getTaxonomyListingTotal(node);
  const input = toTaxonomyInput(node, page, totalPages, listingCount);
  const seo = taxonomySeo(input, {
    items: results.items.map((part) => ({
      url: part.slug
        ? absoluteUrl(partPath(part.slug))
        : absoluteUrl(`/part/${part.id}`),
      name: part.title,
    })),
  });

  const siblings = await getSiblingLinks(node);
  const siblingLinks: SeoInternalLink[] = siblings.map((sibling) => ({
    label: titleCase(sibling.name),
    path: taxonomyPath({
      kind: sibling.kind,
      name: sibling.name,
      productCount: sibling.productCount,
      ...(sibling.parents ? { parents: sibling.parents } : {}),
    }),
    relation:
      sibling.kind === "categoryGroup"
        ? "categoryGroup"
        : sibling.kind === "modelYear"
          ? "model"
          : sibling.kind,
  }));

  const sort = taxonomySort(rawFilterParams.sort);
  const rangeStart = (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(page * PAGE_SIZE, results.total);
  const facets: FacetsResponse = results.facets ?? {
    brands: [],
    categories: [],
    categoryGroups: [],
    makes: [],
    partTypes: [],
    conditions: [],
    sourceTags: [],
  };
  const taxonomyBasePath = taxonomyPath({ ...input, page: 1 });
  const hasFacets = Object.values(facets).some((values) => values.length > 0);

  const filtered = countActiveFilters(rawFilterParams) > 0;
  const lang = await getLang();
  const t = translator(lang);
  // Counts read as they did in English; Arabic keeps Western digits.
  const num = (value: number) => (lang === "en" ? value.toLocaleString() : value.toLocaleString(numberLocale(lang)));
  // Buying guides written for this part of the car.
  const guides = guidesForGroup(
    node.kind === "categoryGroup"
      ? node.name
      : node.kind === "category"
        ? node.parents?.find((parent) => parent.kind === "categoryGroup")?.name
        : null,
  );
  const marque =
    (node.kind === "make" || node.kind === "model") &&
    page === 1 && !filtered && !rawFilterParams.sort && results.items.length > 0;

  return (
    <div className="mx-auto max-w-wide gutter pb-12 pt-0 sm:pt-2 lg:pt-4">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(seo.structuredData) }} />
      <Breadcrumbs
        crumbs={seo.breadcrumbs.map((crumb, index) => ({
          ...(index < seo.breadcrumbs.length - 1 ? { href: crumb.path } : {}),
          // The trail's own two words; every other step is a catalogue name.
          label:
            index === 0 && crumb.path === "/"
              ? t("listing.home")
              : page > 1 && index === seo.breadcrumbs.length - 1 && crumb.name === `Page ${page}`
                ? t("listing.crumbPage", { page })
                : crumb.name,
        }))}
      />
      {/* Keeps this page and the header's All / New / Used choice in step. The
          condition is a query parameter; the canonical URL does not change. */}
      <ConditionListingSync path={taxonomyBasePath} params={rawFilterParams} applicable />

      <header className="sm:mt-2">
        <h1 className="page-title">{seo.h1}{page > 1 ? t("listing.pageSuffix", { page }) : ""}</h1>
        <p className="mt-1 text-graphite-700" role="status">
          {totalPages > 1
            ? t(filtered ? "listing.rangeOfPartsFiltered" : "listing.rangeOfParts", { start: num(rangeStart), end: num(rangeEnd), total: num(results.total) })
            : results.total === 1
              ? t(filtered ? "listing.partsCountOneFiltered" : "listing.partsCountOne", { n: num(results.total) })
              : t(filtered ? "listing.partsCountManyFiltered" : "listing.partsCountMany", { n: num(results.total) })}
        </p>
      </header>

      {/* A make or model opens with its models, areas of the car and latest
          arrivals. Only on the first page with no filter, so a filtered or
          later page starts with its list. */}
      {marque && <MarqueShelf node={node} facets={facets} basePath={taxonomyBasePath} />}

      <ListingLayout facets={hasFacets ? facets : null} params={filterParams} resultCount={results.total} path={taxonomyBasePath} t={t}>
        {/* Only for a buyer with a saved vehicle. The link goes to /search,
            so this page's canonical URL never gains a vehicle. */}
        <div className="mb-1 empty:hidden lg:mb-2"><VehicleScopeLink params={filterParams} /></div>
        {hasFacets && (
          <ListToolbar>
            <FilterDrawer
              activeCount={countActiveFilters(rawFilterParams)}
              facets={facets}
              params={filterParams}
              resultCount={results.total}
              path={taxonomyBasePath}
            />
            {/* No keyword here, so no "Best match". */}
            <SortSelect current={sort} path={taxonomyBasePath} keyword={false} />
          </ListToolbar>
        )}
        <div className="mb-3 mt-1 space-y-2 empty:hidden lg:mb-4">
          <ActiveFilterChips params={rawFilterParams} path={taxonomyBasePath} />
        </div>

        {results.items.length === 0 ? (
          <>
            {/* An empty filtered page stays out of the index. */}
            <meta name="robots" content="noindex, follow" />
            {rawFilterParams.condition && (
              <AllConditionsLink
                countParams={filterParams}
                href={buildHref(rawFilterParams, { condition: undefined }, taxonomyBasePath)}
                condition={rawFilterParams.condition}
                className="mb-4"
              />
            )}
            <EmptyState heading="h2" variant="page" icon={<SearchIcon />} title={t("listing.noMatchFilters")} description={t("listing.noMatchFiltersHelp")}>
              <Link href={taxonomyBasePath} className={buttonClasses()}>{t("listing.clearFilters")}</Link>
              <Link href="/search" className={buttonClasses({ variant: "outline" })}>{t("listing.browseAllParts")}</Link>
            </EmptyState>
          </>
        ) : (
          <>
            <ResultList items={results.items} heading={marque ? "h3" : "h2"} />
            {/* Real anchors, server-rendered: how a crawler reaches deep pages. */}
            <Pagination
              page={page}
              totalPages={totalPages}
              hrefFor={(target) => buildHref(rawFilterParams, {}, taxonomyPath({ ...input, page: target }))}
            />
          </>
        )}
      </ListingLayout>

      {/* Page copy, not only a meta tag: the text that sets this page apart. */}
      {page === 1 && <p className="mt-12 max-w-[68ch] text-graphite-700">{seo.description}</p>}
      {page === 1 && guides.length > 0 && (
        <p className="mt-4 flex flex-wrap gap-x-6 text-graphite-700">
          <span className="inline-flex min-h-touch items-center">{t("listing.guides")}</span>
          {guides.map((guide) => (
            <Link key={guide.slug} href={`/blog/${guide.slug}`} className="text-link inline-flex min-h-touch items-center">{guide.title}</Link>
          ))}
        </p>
      )}
      <SeoLinkCloud
        heading={t(node.kind === "brand" ? "listing.otherBrands" : node.kind === "make" || node.kind === "model" ? "listing.otherVehicles" : "listing.otherParts")}
        links={siblingLinks}
        className="mt-8"
      />
    </div>
  );
}
