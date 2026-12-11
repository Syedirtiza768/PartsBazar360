import Link from "next/link";
import { notFound } from "next/navigation";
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
import { ProductCard } from "@/components/ProductCard";
import { FilterDrawer } from "@/components/FilterDrawer";
import { QuickFilterRow } from "@/components/FilterSectionsClient";
import {
  ActiveFilterChips,
  buildHref,
  countActiveFilters,
  type SearchParamsShape,
} from "@/components/FilterSidebar";
import { SeoLinkCloud } from "@/components/SeoLinkCloud";
import { SortSelect } from "@/components/SortSelect";
import { VehicleScopeLink } from "@/components/VehicleScopeLink";
import {
  AllConditionsLink,
  ConditionListingSync,
} from "@/components/ConditionControl";
import { taxonomySeo } from "@/lib/seo";
import s from "@/components/atelier/atelier.module.css";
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
/** The tracked label above a landing heading (Atelier). */
const KIND_LABELS: Record<string, string> = {
  make: "Marque",
  model: "Model",
  modelYear: "Model year",
  brand: "Manufacturer",
  category: "Category",
  categoryGroup: "Vehicle system",
};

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

  return (
    <div className={`${s.root} mx-auto max-w-wide gutter pb-[var(--lx-s3)] pt-[var(--lx-s1)]`}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(seo.structuredData) }}
      />

      <Breadcrumbs
        crumbs={seo.breadcrumbs.map((crumb, index) => ({
          ...(index < seo.breadcrumbs.length - 1 ? { href: crumb.path } : {}),
          label: crumb.name,
        }))}
      />

      {/* Editorial header on the golden section: heading and copy (φ) beside
          the listing count (1). */}
      <header className={`mt-[var(--lx-s2)] ${s.golden} items-end border-b border-stone-300 pb-[var(--lx-s2)]`}>
        <div className="min-w-0">
          <p className={s.label}>{KIND_LABELS[node.kind] ?? "Parts"}</p>
          <h1 className={`${s.heading} mt-[var(--lx-s0)]`}>{seo.h1}</h1>
          {/* The description is real page copy, not just a meta tag: it is the
              unique text that distinguishes this landing page from its siblings
              and keeps it from being a thin, templated duplicate. */}
          <p className={`${s.body} mt-[var(--lx-s0)] text-graphite-700`}>{seo.description}</p>
        </div>
        <p className="min-w-0 text-sm text-graphite-600 lg:text-right">
          <span className={`${s.figure} block`}>{results.total.toLocaleString()}</span>
          <span className="mt-2 block">
            {filteredToNothing ? (
              "listings match your filters"
            ) : (
              <>
                {results.total === 1 ? "listing" : "listings"} · showing{" "}
                {rangeStart.toLocaleString()}–{rangeEnd.toLocaleString()}
              </>
            )}
          </span>
        </p>
      </header>

      {hasFacets && (
        <div className="mt-[var(--lx-s1)] space-y-3">
          <div className="sticky top-[7.75rem] z-30 -mx-2 flex min-h-14 items-center justify-between gap-3 border-b border-stone-300 bg-canvas/95 px-2 py-2 backdrop-blur supports-[backdrop-filter]:bg-canvas/85 md:top-[6.5rem]">
            <p className="hidden min-w-0 truncate text-[11px] font-medium uppercase tracking-[0.16em] text-graphite-600 sm:block">
              Refine these listings
            </p>
            <div className="flex min-w-0 flex-1 items-center gap-2 sm:flex-none">
              <FilterDrawer
                activeCount={countActiveFilters(rawFilterParams)}
                facets={facets}
                params={filterParams}
                resultCount={results.total}
                path={taxonomyBasePath}
              />
              {/* No keyword on a landing page, so no "Best match". The sort
                  is a query parameter; the canonical URL does not change. */}
              <SortSelect current={sort} path={taxonomyBasePath} keyword={false} />
            </div>
          </div>
          <div className="hidden lg:block">
            <QuickFilterRow
              facets={facets}
              params={filterParams}
              resultCount={results.total}
              path={taxonomyBasePath}
            />
          </div>
          <ActiveFilterChips params={rawFilterParams} path={taxonomyBasePath} />
        </div>
      )}

      {/* Renders only for a buyer with a saved vehicle. The link goes to
          /search, so this page's canonical URL never gains a vehicle parameter. */}
      <VehicleScopeLink params={filterParams} className="mt-[var(--lx-s1)]" />

      {/* Keeps this page and the header's All / New / Used choice in step. The
          condition is a query parameter; the canonical URL does not change. */}
      <ConditionListingSync
        path={taxonomyBasePath}
        params={rawFilterParams}
        applicable
        className="mt-[var(--lx-s1)]"
      />

      <section aria-label="Listings" className="pt-[var(--lx-s1)]">
        {filteredToNothing ? (
          <>
            {/* This URL was a 404 before; keep it out of the index. */}
            <meta name="robots" content="noindex, follow" />
            {rawFilterParams.condition && (
              <AllConditionsLink
                countParams={filterParams}
                href={buildHref(
                  rawFilterParams,
                  { condition: undefined },
                  taxonomyBasePath,
                )}
                condition={rawFilterParams.condition}
                className="mb-4"
              />
            )}
            <EmptyState
              variant="page"
              icon={<SearchIcon />}
              title="No listings match these filters"
              description={`Nothing in ${seo.h1} matches every filter you chose. Remove one above, or clear them all.`}
            >
              <Link href={taxonomyBasePath}>Clear filters</Link>
              <Link href="/search">Browse all parts</Link>
            </EmptyState>
          </>
        ) : results.items.length === 0 ? (
          <EmptyState
            variant="page"
            icon={<SearchIcon />}
            title="No listings on this page"
            description="Inventory changes daily. Browse the full catalog for current stock."
          >
            <Link href="/search">Browse all parts</Link>
          </EmptyState>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-px border border-stone-300 bg-stone-300 xs:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 3xl:grid-cols-5">
              {results.items.map((part) => (
                <ProductCard key={part.id} part={part} />
              ))}
            </div>

            {/* Real anchors, server-rendered: this is how a crawler reaches
                deep inventory. Pages past 1 are noindex but still followed,
                so the listings on them are discoverable. */}
            <Pagination
              page={page}
              totalPages={totalPages}
              hrefFor={(target) =>
                buildHref(
                  rawFilterParams,
                  {},
                  taxonomyPath({ ...input, page: target }),
                )
              }
            />
          </>
        )}
      </section>

      <SeoLinkCloud
        heading={`Other ${node.kind === "brand" ? "brands" : node.kind === "make" || node.kind === "model" ? "vehicles" : "categories"}`}
        links={siblingLinks}
      />
    </div>
  );
}
