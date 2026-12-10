import type { Crumb } from "@/components/Breadcrumbs";
import { buildHref, type SearchParamsShape } from "@/lib/filter-params";

/** A filter holding exactly one value; a multi-select has no single place. */
function single(value: string | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed && !trimmed.includes(",") ? trimmed : null;
}

/**
 * Breadcrumbs for a search results page: where the buyer is in the catalog,
 * and one click back up to each wider set.
 *
 * Home › All parts › [system] › [category] › [brand or make] › "query"
 *
 * Only single-valued filters become a step. Every step links to a search for
 * that step's own filters, which always exists; the indexable category pages
 * are reached from the header and from product pages, as before.
 */
export function searchCrumbs(
  params: SearchParamsShape,
  options: { vehicleMode?: boolean } = {},
): Crumb[] {
  const steps: Array<{ label: string; scope: SearchParamsShape }> = [];
  const scope: SearchParamsShape = {};
  const add = (key: string, value: string | null) => {
    if (!value) return;
    scope[key] = value;
    steps.push({ label: value, scope: { ...scope } });
  };
  add("categoryGroup", single(params.categoryGroup));
  add("category", single(params.category));
  add("make", single(params.make));
  add("brand", single(params.brand));

  const query = params.q?.trim();
  const tail = query
    ? `“${query}”`
    : options.vehicleMode
      ? "Listed for your vehicle"
      : null;

  const crumbs: Crumb[] = [{ href: "/", label: "Home" }];
  const hasMore = steps.length > 0 || tail !== null;
  crumbs.push(hasMore ? { href: "/search", label: "All parts" } : { label: "All parts" });
  steps.forEach((step, index) => {
    const last = index === steps.length - 1 && tail === null;
    crumbs.push(last ? { label: step.label } : { href: buildHref(step.scope, {}), label: step.label });
  });
  if (tail) crumbs.push({ label: tail });
  return crumbs;
}
