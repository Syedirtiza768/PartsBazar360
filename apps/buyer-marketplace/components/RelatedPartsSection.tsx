import {
  partPath,
  selectRelated,
} from "@repo/catalog-contracts";
import { cache } from "react";
import { RelatedParts } from "@/components/RelatedParts";
import { SamePartLine } from "@/components/SamePartLine";
import { buyerVisibleOffers } from "@/lib/format";
import { getRelatedCandidates } from "@/lib/part-resolve";
import { toSeoPart } from "@/lib/seo";
import type { Part } from "@/lib/types";

/**
 * Related products, resolved in its own async boundary.
 *
 * This is deliberately *not* awaited by the page. The page's HTTP status
 * depends on whether the part resolves, and a status can only be set before
 * the response starts streaming — so anything the page awaits inline delays
 * the status decision. This module makes an extra API call that has no bearing
 * on that decision, so it streams in behind `<Suspense>` instead: the PDP's
 * time-to-first-byte no longer includes it, and `notFound()` upstream can
 * still return a real 404.
 *
 * The taxonomy links are rendered by the page itself, not here, because they
 * derive from the part's own fields and must be in the initial HTML — they are
 * what keeps a listing from being an orphan.
 */
/**
 * The part's related listings, worked out once per request: the grid below
 * and the line beside the price both read it.
 */
const relatedParts = cache(async (part: Part): Promise<{ samePart: Part[]; related: Part[] }> => {
  const candidates = await getRelatedCandidates(part);

  const scored = selectRelated(
    toSeoPart(part),
    candidates.map((candidate) => ({
      id: candidate.id,
      slug: candidate.slug ?? null,
      title: candidate.title,
      brand: candidate.brand ?? null,
      category: candidate.category ?? null,
      categoryGroup: candidate.categoryGroup ?? null,
      manufacturerPartNumber: candidate.manufacturerPartNumber ?? null,
      oeNumbers: candidate.oeNumbers ?? [],
      compatibleVehicles: candidate.compatibleVehicles ?? [],
      makes: candidate.makes ?? [],
      imageUrls: candidate.imageUrls ?? [],
    })),
    8,
  );

  const byId = new Map(candidates.map((candidate) => [candidate.id, candidate]));
  const pick = (sameNumber: boolean) => scored
    .filter((entry) => entry.reasons.includes("shared part number") === sameNumber)
    .map((entry) => byId.get(entry.candidate.id))
    .filter((candidate): candidate is Part => Boolean(candidate));

  return { samePart: pick(true), related: pick(false) };
});

export async function RelatedPartsSection({ part }: { part: Part }) {
  const { samePart, related } = await relatedParts(part);
  return <RelatedParts samePart={samePart} items={related} />;
}

/**
 * Beside the price: how many other listings carry this part's number and the
 * lowest price among them, linking to the list further down. A used part is
 * one unit, and the same part often has another unit in better condition or
 * at a lower price. Streams in like the list; shows nothing when there are none.
 */
export async function SamePartSummary({ part }: { part: Part }) {
  const { samePart } = await relatedParts(part);
  const offers = samePart
    .map((other) => buyerVisibleOffers(other.offers).find((offer) => offer.inStock !== false))
    .filter((offer): offer is NonNullable<typeof offer> => Boolean(offer))
    .map((offer) => ({ price: offer.price, currency: offer.currency ?? null }));
  if (!offers.length) return null;
  return <SamePartLine offers={offers} />;
}

/** Keeps layout stable while the related grid streams in — avoids CLS. */
export function RelatedPartsSkeleton() {
  return (
    <div className="mt-14" aria-hidden="true">
      <div className="h-6 w-40 rounded bg-slate-100" />
      <div className="mt-4 grid grid-cols-1 gap-3 xs:grid-cols-2 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="h-64 rounded-lg bg-slate-100" />
        ))}
      </div>
    </div>
  );
}

export { partPath };
