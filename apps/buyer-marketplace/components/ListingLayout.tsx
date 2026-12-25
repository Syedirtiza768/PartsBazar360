import type { ReactNode } from "react";
import { FilterRail } from "@/components/FilterSectionsClient";
import type { SearchParamsShape } from "@/lib/filter-params";
import { translator, type T } from "@/lib/i18n";
import type { FacetsResponse, Part } from "@/lib/types";
import { ProductCard } from "./ProductCard";

/**
 * Filters beside the results on a desktop, results alone on smaller screens.
 * This file is also read by pages that run in the browser, so the language
 * comes from the page that renders it, as `t`.
 */
export function ListingLayout({ facets, params, resultCount, path, t = translator("en"), children }: {
  /** Null when there is nothing to filter. */
  facets: FacetsResponse | null;
  params: SearchParamsShape;
  resultCount?: number;
  path?: string;
  t?: T;
  children: ReactNode;
}) {
  if (!facets) return <div className="mt-5">{children}</div>;
  return (
    <div className="mt-1.5 lg:mt-6 lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)] lg:gap-8">
      <aside aria-label={t("listing.filters")} className="hidden lg:block">
        <div className="sticky top-[8.25rem]">
          <FilterRail facets={facets} params={params} resultCount={resultCount} path={path} />
        </div>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/**
 * Filters and sorting. On a phone the row stays under the search field while
 * the list scrolls. It must be a direct child of the list's column, or it
 * stops sticking when its own parent ends.
 */
export function ListToolbar({ children }: { children: ReactNode }) {
  return (
    <div className="-gutter sticky top-14 z-[15] flex items-center gap-2 bg-canvas gutter py-1.5 lg:static lg:mx-0 lg:mb-2 lg:justify-end lg:gap-3 lg:p-0 [@media(max-height:30rem)]:static">
      {children}
    </div>
  );
}

/** `heading` is the level that follows the title above the list. */
export function ResultList({ items, heading = "h2" }: { items: Part[]; heading?: "h2" | "h3" }) {
  return (
    <ul className="grid gap-2 sm:grid-cols-2 sm:gap-4 md:grid-cols-3 xl:gap-6">
      {items.map((part) => <li key={part.id} className="min-w-0"><ProductCard part={part} heading={heading} /></li>)}
    </ul>
  );
}
