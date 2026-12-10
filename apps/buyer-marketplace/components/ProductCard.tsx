"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { Skeleton } from "@repo/ui/skeleton";
import { TagIcon, RefreshIcon } from "@repo/ui/icons";
import { partHref } from "@/lib/seo";
import { PartImage } from "./PartImage";
import { FitmentBadge } from "./FitmentBadge";
import { Price } from "./Price";
import { WatchlistButton } from "./WatchlistButton";
import {
  lowestOfferPrice,
  offerCurrency,
  buyerVisibleOffers,
  humanize,
} from "@/lib/format";
import { fitmentForConfig } from "@/lib/fitment";
import { useGarage, vehicleShortLabel } from "@/lib/garage-context";
import { prewarmEnrichment } from "@/lib/enrichment-client";
import type { Part } from "@/lib/types";
import {
  partIdentityLabels,
  partTypeFromLegacy,
  partTypeLabel,
} from "@repo/catalog-contracts";

/**
 * Marketplace product card. Shows, in priority order: image, fitment status
 * for the active vehicle, condition + source, title, OE number, seller,
 * price. Fitment badge only renders once the garage has loaded to avoid a
 * badge flash-swap.
 *
 * Hover / viewport entry fires a low-priority enrichment pre-warm so the PDP
 * is more likely to already have a refined weight when the buyer opens it.
 */
export function ProductCard({
  part,
  fitmentContext = "auto",
}: {
  part: Part;
  /**
   * "auto": evaluate against the active vehicle (default) ·
   * "verified": results already filtered to verified fitment (vehicle search) ·
   * "hidden": never show a fitment badge (e.g. recently viewed rail).
   */
  fitmentContext?: "auto" | "verified" | "hidden";
}) {
  const { activeVehicle, ready } = useGarage();
  const rootRef = useRef<HTMLElement | null>(null);
  const prewarmed = useRef(false);

  const triggerPrewarm = () => {
    if (prewarmed.current) return;
    prewarmed.current = true;
    prewarmEnrichment([part.id]);
  };

  useEffect(() => {
    const node = rootRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          triggerPrewarm();
          observer.disconnect();
        }
      },
      { rootMargin: "120px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
    // part.id is stable for the life of this card instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [part.id]);

  const offers = buyerVisibleOffers(part.offers);
  const price = lowestOfferPrice(offers);
  const currency = offerCurrency(offers);
  const offerCount = offers.length;
  const image = part.imageUrls?.[0];
  const bestOffer = offers[0];
  const oeNumber = part.oeNumbers?.[0] || null;
  // Older index documents carry tier/source only on the offer — fall back
  // through the chain rather than hiding it. Offer condition outranks the
  // offer's qualityTier, which has a schema default that can contradict it.
  const qualityTier =
    bestOffer?.condition || part.qualityTier || bestOffer?.qualityTier;
  const partSource = part.partSource || bestOffer?.partSource;
  // part.partType is the indexed title-derived product-category facet (e.g.
  // "Engine Mount"), not provenance — only the offer carries genuine/aftermarket.
  const partType = partTypeFromLegacy(
    partSource,
    bestOffer?.partType || part.partType,
  );
  const isAftermarket = partType === "AFTERMARKET";
  // "Genuine make" and "OEM no." only when the part type says so AND the brand
  // is a vehicle manufacturer; otherwise the neutral "Brand" and "Part no.".
  const identity = partIdentityLabels(partType, part.brand);
  // Condition and provenance as one quiet line (Atelier) instead of two
  // pills — the genuine / used / aftermarket distinction stays explicit.
  const provenance = [
    qualityTier ? humanize(qualityTier) : null,
    partSource || bestOffer?.partType || part.partType ? partTypeLabel(partType) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const referenceMakes = [
    ...new Set(
      (part.oemCrossReferences || [])
        .map((reference) => reference.make)
        .filter(Boolean),
    ),
  ];
  const identityNumber = part.manufacturerPartNumber || oeNumber;
  // Prefer top-level categoryGroup/category (indexed in OpenSearch, available in
  // browse results) over itemSpecifics (only available on PDP).
  const inferredProductType =
    part.categoryGroup ||
    part.itemSpecifics?.inferredProductType ||
    part.itemSpecifics?.productType ||
    null;
  const inferredSystemCategory =
    (part.category && part.category !== "General" ? part.category : null) ||
    part.itemSpecifics?.inferredSystemCategory ||
    part.itemSpecifics?.systemCategory ||
    null;

  if (offerCount === 0) return null;

  const vehicleName = activeVehicle ? vehicleShortLabel(activeVehicle) : null;
  const fitment =
    fitmentContext === "hidden"
      ? null
      : fitmentContext === "verified"
        ? "verified"
        : ready && activeVehicle
          ? fitmentForConfig(part, activeVehicle.configId, activeVehicle)
          : null;

  return (
    <article
      ref={rootRef}
      onMouseEnter={triggerPrewarm}
      onFocus={triggerPrewarm}
      className="group relative flex min-w-0 flex-col overflow-hidden bg-canvas-raised transition-shadow duration-300 hover:z-10 hover:shadow-card-hover focus-within:z-10"
    >
      {" "}
      <div className="relative aspect-square overflow-hidden bg-canvas-raised">
        <Link
          href={partHref(part)}
          className="absolute inset-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500"
        >
          <PartImage
            src={image}
            alt={part.title}
            className="object-contain p-4 mix-blend-multiply brightness-[1.07] contrast-[1.06] transition-transform duration-700 ease-out group-hover:scale-[1.03] sm:p-6"
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
          />
          <span className="sr-only">View {part.title}</span>
        </Link>
        {offerCount > 1 && (
          <span className="absolute left-0 top-0 px-3 py-2 text-[10px] font-medium uppercase tracking-[0.16em] text-slate-500">
            {offerCount} offers
          </span>
        )}
        <WatchlistButton
          part={part}
          compact
          className="absolute right-1.5 top-1.5 z-10 bg-white/95 sm:right-2 sm:top-2"
        />
      </div>
      <div className="flex min-w-0 flex-1 flex-col p-3 xs:p-3.5 sm:p-4">
        {/* Fitment for the buyer's vehicle — most important signal. */}
        {fitment && (
          <div className="mb-2">
            <FitmentBadge
              state={fitment}
              size="sm"
              vehicleName={fitment === "verified" ? vehicleName : null}
            />
          </div>
        )}

        {provenance && (
          <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.16em] text-slate-500">
            {provenance}
          </p>
        )}

        {inferredProductType && (
          <p className="mb-1 text-[11px] text-slate-500">
            {inferredProductType}
            {inferredSystemCategory ? ` · ${inferredSystemCategory}` : ""}
          </p>
        )}

        {/* Found via a cross-reference number, not this part's own — say so,
            so the buyer trusts why a "different" number surfaced this part. */}
        {part.matchedVia === "interchange" && (
          <p className="mb-1.5 flex items-start gap-1 text-[11px] font-medium leading-tight text-sky-800">
            <RefreshIcon className="mt-0.5 h-3 w-3 shrink-0 text-sky-600" />
            <span>
              Interchange match
              {part.matchedNumber ? (
                <>
                  {" "}
                  for <span className="part-number">{part.matchedNumber}</span>
                </>
              ) : null}
            </span>
          </p>
        )}

        <h3 className="min-h-10 text-[14px] font-light leading-snug text-graphite-950 underline decoration-transparent underline-offset-4 transition-colors group-hover:decoration-graphite-950/40 xs:text-[15px]">
          <Link
            href={partHref(part)}
            className="break-words focus-visible:outline-none focus-visible:underline"
          >
            {part.title}
          </Link>
        </h3>

        <div className="mt-1.5 flex-1 space-y-1">
          {part.brand && (
            <p className="text-xs text-graphite-600">
              {identity.brand}:{" "}
              <span className="font-semibold text-slate-700">{part.brand}</span>
            </p>
          )}
          {identityNumber && (
            <p className="flex items-center gap-1 text-xs text-graphite-600">
              <TagIcon className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span className="hidden shrink-0 xs:inline">
                {identity.number}
              </span>
              <span className="part-number min-w-0 truncate">
                {identityNumber}
              </span>
            </p>
          )}
          {isAftermarket && referenceMakes.length > 0 && (
            <p className="line-clamp-2 text-xs text-graphite-600">
              Replaces OEM numbers for: {referenceMakes.join(", ")}
            </p>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-end justify-between gap-x-3 gap-y-1.5 border-t border-stone-200 pt-3">
          <Price amount={price} currency={currency} from={offerCount > 1} />
          <Link
            href={partHref(part)}
            className="inline-flex min-h-9 items-center whitespace-nowrap text-[10px] font-medium uppercase tracking-[0.18em] text-graphite-950 underline decoration-transparent underline-offset-4 transition-colors hover:decoration-current"
          >
            View listing
          </Link>
        </div>
      </div>
    </article>
  );
}

export function ProductCardSkeleton() {
  return (
    <div className="flex flex-col overflow-hidden bg-canvas-raised">
      <Skeleton className="aspect-square rounded-none" />
      <div className="space-y-2.5 p-3.5">
        <Skeleton className="h-4 w-20 rounded-full" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-3.5 w-1/2" />
        <div className="border-t border-slate-100 pt-2.5">
          <Skeleton className="h-5 w-24" />
        </div>
      </div>
    </div>
  );
}
