/**
 * The catalogue did not answer. Not the same as "no such page": a 404 during a
 * short outage tells buyers and search engines that a real part is gone, and a
 * cached one outlives the outage. Thrown, it shows `app/error.tsx` with a 500,
 * and a page that was already cached keeps being served.
 */
export class CatalogueDownError extends Error {
  constructor(what: string) {
    super(`The catalogue did not answer: ${what}`);
    this.name = "CatalogueDownError";
  }
}

/** Fetch JSON. Null when the API says there is nothing; throws when it is down. */
export async function fetchCatalogue<T>(
  url: string,
  init: RequestInit & { next?: { revalidate?: number; tags?: string[] } },
): Promise<T | null> {
  const res = await fetch(url, init).catch(() => null);
  if (!res || res.status >= 500 || res.status === 429) {
    throw new CatalogueDownError(new URL(url).pathname);
  }
  if (!res.ok) return null;
  return (await res.json().catch(() => {
    throw new CatalogueDownError(new URL(url).pathname);
  })) as T;
}
