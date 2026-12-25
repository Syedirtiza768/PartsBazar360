/**
 * What a make or model page shows above its list: the models we hold parts
 * for, the parts of the car they belong to, and what arrived last.
 *
 * Every number is a count of live listings. Nothing here says what a model
 * "needs" or how it fails: the catalogue holds no such record, so the page
 * shows what is in stock and leaves the diagnosis to the buyer.
 */

import { isUnplacedCategory } from "@repo/catalog-contracts";
import { publicLabel } from "@/lib/part-view";
import { getTaxonomy, getTaxonomyListings, type TaxonomyNode } from "@/lib/taxonomy";
import type { Facet, FacetsResponse, Part } from "@/lib/types";

/**
 * Makes as buyers know them. The catalogue stores "KIA" and "Kia" as two
 * makes with one address; they are one line here, with the counts added and
 * the name of the larger kept.
 */
export function mergeMakes(nodes: TaxonomyNode[]): TaxonomyNode[] {
  const bySlug = new Map<string, TaxonomyNode>();
  for (const node of nodes) {
    if (node.productCount <= 0) continue;
    const seen = bySlug.get(node.slug);
    if (!seen) bySlug.set(node.slug, { ...node });
    else {
      const larger = node.productCount > seen.productCount ? node : seen;
      bySlug.set(node.slug, {
        ...larger,
        productCount: node.productCount + seen.productCount,
        indexable: node.indexable || seen.indexable,
      });
    }
  }
  return [...bySlug.values()].sort((a, b) => b.productCount - a.productCount || a.name.localeCompare(b.name));
}

/** A make's models that have a page of their own, the fullest first. */
export function modelsOfMake(models: TaxonomyNode[], make: string): TaxonomyNode[] {
  const wanted = make.trim().toLowerCase();
  const bySlug = new Map<string, TaxonomyNode>();
  for (const model of models) {
    if (!model.indexable || model.productCount <= 0) continue;
    const parent = model.parents?.find((node) => node.kind === "make")?.name ?? "";
    if (parent.trim().toLowerCase() !== wanted) continue;
    if (!bySlug.has(model.slug)) bySlug.set(model.slug, model);
  }
  return [...bySlug.values()].sort((a, b) => b.productCount - a.productCount || a.name.localeCompare(b.name));
}

/**
 * The parts of the car a list covers, the fullest first. "Other" and
 * "General" are not parts of a car, so they are never offered as a way in.
 */
export function shelfGroups(facets: FacetsResponse | null | undefined, limit = 12): Facet[] {
  return (facets?.categoryGroups ?? [])
    .filter((group) => group.count > 0 && publicLabel(group.name) && !isUnplacedCategory(group.name))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, limit);
}

/** How many of a list are new, and how many used. Zero when the list has none. */
export function conditionSplit(facets: FacetsResponse | null | undefined): { fresh: number; used: number } {
  const count = (name: string) =>
    (facets?.conditions ?? []).find((facet) => facet.name.toUpperCase() === name)?.count ?? 0;
  return { fresh: count("NEW"), used: count("USED") };
}

/** A listing that can stand in a row of arrivals: it has a photograph. */
export function showable(part: Part): boolean {
  const photo = part.imageUrls?.[0];
  return Boolean(photo && !/\.svg(\?|$)/i.test(photo) && part.offers?.length);
}

export async function getMakeModels(make: string): Promise<TaxonomyNode[]> {
  return modelsOfMake(await getTaxonomy({ kind: "model", indexableOnly: true }), make);
}

export async function getMarques(): Promise<TaxonomyNode[]> {
  return mergeMakes(await getTaxonomy({ kind: "make" }));
}

/** The latest listings for a make or model. Empty when the catalogue is slow. */
export async function getArrivals(node: TaxonomyNode, limit = 4): Promise<Part[]> {
  const results = await getTaxonomyListings(node, { page: 1, pageSize: 12, filters: { sort: "newest" } }).catch(() => null);
  return (results?.items ?? []).filter(showable).slice(0, limit);
}
