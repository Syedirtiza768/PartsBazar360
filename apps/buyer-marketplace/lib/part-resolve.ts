/**
 * URL resolution for product pages.
 *
 * The storefront never decides on its own whether a `/parts/<segment>` request
 * should render or redirect — it asks the API, which owns slugs, slug history,
 * and part merges. Keeping the decision server-side means the redirect rules
 * are identical for every client and, critically, that a redirect is always a
 * *single* hop: the resolver answers with the part's current slug, never with
 * whatever slug superseded the requested one.
 */

import { INTERNAL_API_URL } from "@/lib/api";
import { CatalogueDownError, fetchCatalogue } from "@/lib/catalogue-down";
import { ownNumber, publicLabel } from "@/lib/part-view";
import type { Part } from "@/lib/types";

export interface ResolvedPart {
  id: string;
  slug: string | null;
  /** Present when the caller must issue a permanent redirect to this slug. */
  redirectToSlug?: string;
  reason?: "retired-slug" | "legacy-id" | "merged";
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Fallback for when the API has no `/seo/resolve` route.
 *
 * The storefront and the API deploy as separate containers, so there is a
 * window — during a rollout, or if the API is rolled back — where this app is
 * newer than the API it talks to. Without this, every product page would 404
 * during that window, which is a far worse failure than serving the legacy
 * URL. A UUID segment is therefore rendered directly with no redirect, exactly
 * as the old `/part/[id]` route did.
 *
 * Safe to delete once the SEO API release is the guaranteed floor.
 */
function legacyFallback(segment: string): ResolvedPart | null {
  return UUID_PATTERN.test(segment) ? { id: segment, slug: null } : null;
}

/**
 * Resolve a URL segment (current slug, retired slug, or legacy UUID).
 * Returns null for a segment that matches nothing — the caller 404s.
 */
export async function resolvePartSegment(
  segment: string,
): Promise<ResolvedPart | null> {
  const res = await fetch(
    `${INTERNAL_API_URL}/seo/resolve/${encodeURIComponent(segment)}`,
    {
      // Slug→id mapping is effectively immutable, so it caches well; the
      // tag lets a slug regeneration purge just this entry.
      next: { revalidate: 3600, tags: [`seo:resolve:${segment}`] },
      signal: AbortSignal.timeout(8_000),
    },
  ).catch(() => null);

  if (res?.ok) return (await res.json()) as ResolvedPart;

  // Both "no such part" and "no such route" are 404s. Nest's route-missing
  // body says `Cannot GET /seo/resolve/…`; a genuine miss does not. Only
  // the former warrants the compatibility fallback — a real 404 must stay
  // a 404, or unknown URLs would start rendering pages.
  if (res?.status === 404) {
    const body = await res.text().catch(() => "");
    return /Cannot (GET|find)/i.test(body) ? legacyFallback(segment) : null;
  }

  // Error or timeout: the API is unhealthy, so its silence proves nothing.
  throw new CatalogueDownError("resolve");
}

/** Load a part by id for rendering. A sold-out part comes back with its offers marked so. */
export async function getPartById(id: string): Promise<Part | null> {
  return fetchCatalogue<Part>(`${INTERNAL_API_URL}/search/parts/${id}?soldOut=1`, {
    next: { revalidate: 45, tags: [`part:${id}`] },
    signal: AbortSignal.timeout(20_000),
  });
}

/** The make most of the part's listed vehicles belong to. */
function mainMake(part: Part): string | null {
  const counts = new Map<string, number>();
  for (const vehicle of part.compatibleVehicles ?? []) {
    const make = vehicle.make?.trim();
    if (make) counts.set(make, (counts.get(make) ?? 0) + 1);
  }
  const [top] = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  return top?.[0] ?? part.makes?.find(Boolean) ?? null;
}

async function browse(params: URLSearchParams): Promise<Part[]> {
  try {
    const res = await fetch(`${INTERNAL_API_URL}/search/parts?${params.toString()}`, {
      next: { revalidate: 300, tags: ["related"] },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { items?: Part[] };
    return data.items ?? [];
  } catch {
    return [];
  }
}

/**
 * Candidate parts for the "related products" module.
 *
 * Two pools, because "related" means two things to a parts buyer:
 *
 *   - other listings of the same part number (another unit, another
 *     condition, another price), found by searching the number;
 *   - parts of the same category for the same vehicle make.
 *
 * The category alone is not a pool: the newest forty control arms are for
 * forty different cars. Deliberately best-effort: a failure returns an empty
 * list rather than failing the page, since related products are an
 * enhancement and the taxonomy links already prevent the page from being an
 * orphan. The shared scorer decides what is actually shown.
 */
export async function getRelatedCandidates(part: Part): Promise<Part[]> {
  const pools: URLSearchParams[] = [];

  const number = ownNumber(part)?.value;
  if (number) pools.push(new URLSearchParams({ q: number, pageSize: "12" }));

  const make = mainMake(part);
  const category = publicLabel(part.category);
  const group = publicLabel(part.categoryGroup);
  if (make && (category || group)) {
    const params = new URLSearchParams({ make, pageSize: "40", sort: "newest" });
    if (category) params.set("category", category);
    else params.set("categoryGroup", group!);
    pools.push(params);
  }

  const seen = new Set<string>([part.id]);
  return (await Promise.all(pools.map(browse))).flat().filter((candidate) => {
    if (seen.has(candidate.id)) return false;
    seen.add(candidate.id);
    return true;
  });
}
