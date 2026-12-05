import { NextResponse, type NextRequest } from "next/server";

/**
 * Legacy product-URL redirects.
 *
 * Every product URL this site published before the slug migration has the shape
 * `/part/<uuid>`, and the whole indexed catalog (~107k URLs) still points there.
 * Those must answer with a real HTTP 301 so the accumulated ranking transfers.
 *
 * This lives in the proxy (middleware) layer rather than in the route's Server Component because
 * `redirect()` / `permanentRedirect()` do **not** produce an HTTP redirect from
 * a page in Next 16.2 under this app's configuration — verified against a
 * production standalone build, they return `200` with a client-side
 * meta-refresh instead. A meta-refresh passes little to no link equity and
 * leaves two URLs both answering `200`, which is precisely the duplicate-content
 * outcome the migration exists to avoid. Middleware runs before rendering, so
 * `NextResponse.redirect` is always a true status code.
 *
 * Uses Next 16's `proxy.ts` convention; the older `middleware.ts` name is
 * deprecated and warns at build time.
 *
 * `/parts/<slug>` is deliberately *not* matched: resolving every canonical PDP
 * request here would put an API round-trip in front of the hot path. Retired
 * slugs (only produced by a deliberate `regenerate-slug` call, of which there
 * are currently none) are still handled inside that route.
 */

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const INTERNAL_API_URL =
  process.env.INTERNAL_API_URL ?? "http://localhost:3001";

interface ResolvedPart {
  id: string;
  slug: string | null;
  redirectToSlug?: string;
}

interface SearchPart {
  id?: string;
  slug?: string | null;
  manufacturerPartNumber?: string | null;
  genuineOemPartNumber?: string | null;
  oeNumbers?: string[];
  offers?: Array<{ price?: number | string; inStock?: boolean }>;
}

interface SearchPartsResponse {
  items?: SearchPart[];
  total?: number;
}

const MODEL_YEAR_TOKEN = /^(?:19[5-9]\d|20[0-4]\d)$/;

function normalizePartNumber(value: unknown): string {
  return String(value ?? "")
    .normalize("NFKC")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

/**
 * Old Shopify product slugs often end with an MPN, OE number, or supplier
 * code. Consider only short identifier-shaped suffixes; matching them against
 * the API's exact number fields below prevents title words from becoming a
 * redirect rule.
 */
function legacyProductNumberCandidates(legacySlug: string): string[] {
  const tokens = legacySlug
    .normalize("NFKC")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  const candidates: string[] = [];
  const seen = new Set<string>();

  for (let end = tokens.length - 1; end >= 0 && candidates.length < 6; end--) {
    for (let start = end; start >= Math.max(0, end - 2); start--) {
      const parts = tokens.slice(start, end + 1);
      if (parts.some((part) => MODEL_YEAR_TOKEN.test(part))) continue;
      if (parts.some((part) => !/\d/.test(part) && part.length > 3)) continue;

      const normalized = normalizePartNumber(parts.join(""));
      if (
        normalized.length < 5 ||
        normalized.length > 20 ||
        !/\d/.test(normalized)
      ) {
        continue;
      }
      // Pure numeric MPNs are valid, but short numbers are commonly years or
      // model codes rather than identifiers.
      if (!/[A-Z]/.test(normalized) && normalized.length < 6) continue;
      if (seen.has(normalized)) continue;

      seen.add(normalized);
      candidates.push(parts.join("-").toUpperCase());
    }
  }

  return candidates;
}

function hasExactNumberMatch(part: SearchPart, candidate: string): boolean {
  const wanted = normalizePartNumber(candidate);
  const identifiers = [
    part.manufacturerPartNumber,
    part.genuineOemPartNumber,
    ...(Array.isArray(part.oeNumbers) ? part.oeNumbers : []),
  ];
  return identifiers.some(
    (identifier) => normalizePartNumber(identifier) === wanted,
  );
}

function hasPurchasableOffer(part: SearchPart): boolean {
  return (
    Array.isArray(part.offers) &&
    part.offers.some(
      (offer) => Number(offer.price) > 0 && offer.inStock === true,
    )
  );
}

/**
 * Resolve an old `/products/<slug>` URL only when the live search API returns
 * one exact, purchasable match. Ambiguous and unavailable products stay 404s.
 */
async function resolveLegacyProductSlug(
  legacySlug: string,
): Promise<string | null> {
  const candidates = legacyProductNumberCandidates(legacySlug);
  if (!candidates.length) return null;

  const groups = await Promise.all(
    candidates.map(async (candidate) => {
      try {
        const searchUrl = new URL(`${INTERNAL_API_URL}/search/parts`);
        searchUrl.searchParams.set("q", candidate);
        searchUrl.searchParams.set("pageSize", "20");
        searchUrl.searchParams.set("includeInterchange", "false");
        const res = await fetch(
          searchUrl,
          { signal: AbortSignal.timeout(5_000) },
        );
        if (!res.ok) return [] as SearchPart[];

        const data = (await res.json()) as SearchPartsResponse;
        const items = Array.isArray(data.items) ? data.items : [];
        // Do not redirect from a truncated search result: another exact match
        // may exist on a later page.
        if (typeof data.total === "number" && data.total > items.length) {
          return [] as SearchPart[];
        }

        return items.filter(
          (part) =>
            part.id &&
            part.slug &&
            hasPurchasableOffer(part) &&
            hasExactNumberMatch(part, candidate),
        );
      } catch {
        return [] as SearchPart[];
      }
    }),
  );

  const matches = new Map<string, SearchPart>();
  for (const part of groups.flat()) {
    if (part.id && part.slug) matches.set(part.id, part);
  }
  if (matches.size !== 1) return null;

  return [...matches.values()][0]?.slug ?? null;
}

export default async function proxy(request: NextRequest) {
  // `nextUrl.pathname` excludes basePath, so `/buyer/part/<id>` is
  // `/part/<id>` here. Nginx routes legacy `/products/<slug>` into the same
  // buyer basePath before this proxy runs.
  const segments = request.nextUrl.pathname.split("/").filter(Boolean);
  const id = segments[1];

  if (segments[0] === "products") {
    if (
      (request.method !== "GET" && request.method !== "HEAD") ||
      segments.length !== 2 ||
      !id
    ) {
      return NextResponse.next();
    }

    const slug = await resolveLegacyProductSlug(id);
    if (!slug) return NextResponse.next();

    const target = request.nextUrl.clone();
    target.pathname = `/parts/${slug}/`;
    target.search = request.nextUrl.search;
    return NextResponse.redirect(target, 301);
  }

  // Anything that is not a bare `/part/<uuid>` falls through to the route,
  // which 404s it. Redirecting unknown shapes would be a soft 404.
  if (segments[0] !== "part" || !id || !UUID_PATTERN.test(id)) {
    return NextResponse.next();
  }

  try {
    const res = await fetch(
      `${INTERNAL_API_URL}/seo/resolve/${encodeURIComponent(id)}`,
      { signal: AbortSignal.timeout(5_000) },
    );
    // A genuine miss (404) falls through so the route renders a real 404.
    // An unhealthy API also falls through, where the route's own fallback
    // renders the legacy page rather than erroring.
    if (!res.ok) return NextResponse.next();

    const resolved = (await res.json()) as ResolvedPart;
    const slug = resolved.redirectToSlug ?? resolved.slug;
    // Not yet backfilled: render the legacy page rather than redirect to a
    // URL that does not exist.
    if (!slug) return NextResponse.next();

    const target = request.nextUrl.clone();
    // Trailing slash to match `trailingSlash: true`, so the 301 points at the
    // final URL instead of at another redirect.
    target.pathname = `/parts/${slug}/`;
    target.search = request.nextUrl.search;

    return NextResponse.redirect(target, 301);
  } catch {
    return NextResponse.next();
  }
}

export const config = {
  // Scoped tightly: this must not add latency to canonical PDPs, listing
  // pages, or static assets. `/part/:path*` does not match `/parts/...`.
  matcher: ["/part/:path*", "/products/:path*"],
};
