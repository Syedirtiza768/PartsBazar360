"use client";

import { categoryGroupPath, withConditionPreference } from "@repo/catalog-contracts";
import { useConditionPreference } from "@/lib/condition-context";
import type { Facet } from "@/lib/types";

export type NavCategory = Facet & { href?: string };

const FALLBACK = ["Engine", "Transmission", "Brakes", "Suspension", "Electrical", "Cooling", "Body", "Lighting"];

/**
 * Category links for the header, the menu and the phone's Browse sheet. The
 * remembered condition is null until device storage is read, so the
 * server-rendered links a crawler sees never carry it.
 */
export function useCategoryLinks(categories: NavCategory[]) {
  const { preference } = useConditionPreference();
  const listingHref = (href: string) => withConditionPreference(href, preference);
  const links = (categories.length
    ? categories.map((item) => ({ name: item.name, count: item.count as number | null, href: item.href ?? categoryGroupPath(item.name) }))
    : FALLBACK.map((name) => ({ name, count: null as number | null, href: categoryGroupPath(name) }))
  ).map((link) => ({ ...link, href: listingHref(link.href) }));
  return { links, listingHref };
}
