"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { cn } from "@repo/ui/cn";
import { Skeleton } from "@repo/ui/skeleton";
import { prewarmEnrichment } from "@/lib/enrichment-client";
import { fitmentForConfig } from "@/lib/fitment";
import { buyerVisibleOffers } from "@/lib/format";
import { useGarage, vehicleShortLabel } from "@/lib/garage-context";
import { useT } from "@/lib/i18n/client";
import { shownPhotos } from "@/lib/listing-image";
import { describeOffer, ownNumber, partName } from "@/lib/part-view";
import { partHref } from "@/lib/seo";
import type { Part } from "@/lib/types";
import { CopyNumber } from "./CopyNumber";
import { FitmentBadge } from "./FitmentBadge";
import { PartImage } from "./PartImage";
import { PartPlate } from "./PartPlate";
import { Price } from "./Price";
import { WatchlistButton } from "./WatchlistButton";

/**
 * One part in a list. A row on phones (photo beside the facts, so about five
 * parts fit on a screen), a card from 640 px. Reading order: photo, what it
 * is, its number, condition and fit, price, one action.
 */
export function ProductCard({
  part,
  fitmentContext = "auto",
  layout = "responsive",
  heading: Heading = "h3",
}: {
  part: Part;
  /** "hidden" where a vehicle has no bearing (recently viewed). */
  fitmentContext?: "auto" | "hidden";
  /** "card" keeps the card shape on phones too, for side-scrolling rows. */
  layout?: "responsive" | "card";
  heading?: "h2" | "h3";
}) {
  const t = useT();
  const { activeVehicle, ready } = useGarage();
  const rootRef = useRef<HTMLElement | null>(null);

  // Lets the product page open with a refined delivery weight.
  useEffect(() => {
    const node = rootRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        prewarmEnrichment([part.id]);
        observer.disconnect();
      },
      { rootMargin: "120px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [part.id]);

  const offers = buyerVisibleOffers(part.offers);
  const best = offers[0];
  if (!best) return null;

  const view = describeOffer(part, best, t);
  const name = partName(part, t);
  const number = ownNumber(part, best, t);
  // "From" only when a dearer offer exists; two equal prices are one price.
  const from = offers.some((offer) => offer.price > best.price);
  const fitment =
    fitmentContext === "auto" && ready && activeVehicle
      ? fitmentForConfig(part, activeVehicle.configId, activeVehicle)
      : null;
  const responsive = layout === "responsive";
  const soldOut = best.inStock === false;
  const cover = shownPhotos(part.imageUrls)[0];
  // A photo of the donor car is true but is not the part: the number leads.
  const donorCar = part.coverIsDonorCar && view.isUsed ? cover : undefined;
  const photo = donorCar ? undefined : cover;

  return (
    <article
      ref={rootRef}
      className={cn(
        "group relative flex min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white transition-[box-shadow,border-color] duration-200 focus-within:border-brand-600 hover:border-slate-300 hover:shadow-card-hover",
        responsive ? "h-full flex-row sm:flex-col" : "h-full flex-col",
      )}
    >
      <div
        className={cn(
          "relative shrink-0 overflow-hidden bg-canvas-raised",
          responsive ? "w-24 self-stretch xs:w-28 sm:aspect-square sm:w-full" : "aspect-square w-full",
          // A phone row without a photo is all text: a thumb-wide label helps nobody.
          !photo && responsive && "max-sm:hidden",
        )}
      >
        {photo ? (
          <PartImage
            src={photo}
            alt=""
            className="object-contain p-2 mix-blend-multiply sm:p-4"
            sizes="(max-width: 640px) 33vw, 25vw"
          />
        ) : (
          <PartPlate
            part={part}
            offer={best}
            footer={donorCar && (
              <div className="flex items-center gap-3 border-t border-slate-300 pt-3">
                <div className="relative h-16 w-20 shrink-0 overflow-hidden rounded-md">
                  <PartImage src={donorCar} alt="" className="object-cover" sizes="80px" />
                </div>
                <p className="text-sm text-graphite-600">{t("part.donorCar")}</p>
              </div>
            )}
          />
        )}
        <WatchlistButton
          part={part}
          compact
          className={cn("absolute end-1 top-1 z-10 sm:end-2 sm:top-2", responsive && "hidden sm:inline-flex")}
        />
      </div>

      <div className={cn("flex min-w-0 flex-1 flex-col sm:p-4", responsive ? "px-3 py-2.5" : "p-3")}>
        <Heading className="text-base font-semibold leading-snug">
          {/* The link covers the card; the copy and save buttons sit above it. */}
          <Link
            href={partHref(part)}
            className="line-clamp-2 break-words outline-none sm:line-clamp-3 after:absolute after:inset-0 after:content-[''] group-hover:text-brand-700"
            dir="auto"
          >
            {name}
          </Link>
        </Heading>
        <div className="mt-0.5 flex min-w-0 flex-wrap items-baseline gap-x-2.5 sm:mt-1 sm:block">
          {/* Without a photo the label above carries the number, except on a phone row. */}
          {number && (photo || responsive) && (
            <CopyNumber value={number.value} className={photo ? "text-sm" : "text-lg font-semibold sm:hidden"} />
          )}
          {view.summary && <p className="text-sm text-graphite-700 sm:mt-1.5">{view.summary}</p>}
          {donorCar && responsive ? (
            <div className="mt-1.5 flex w-full items-center gap-2.5 sm:hidden">
              <div className="relative h-12 w-16 shrink-0 overflow-hidden rounded-md">
                <PartImage src={donorCar} alt="" className="object-cover" sizes="64px" />
              </div>
              <p className="text-sm text-graphite-600">{t("part.donorCar")}</p>
            </div>
          ) : (
            !photo && responsive && <p className="w-full text-sm text-graphite-600 sm:hidden">{t("part.noPhotoYet")}</p>
          )}
        </div>
        {part.matchedVia === "interchange" && (
          <p className="mt-1 text-sm text-graphite-600">
            {t("part.crossReferenceFor")}{" "}
            <span className="part-number ltr-isolate">{part.matchedNumber ?? t("part.yourNumber")}</span>
          </p>
        )}
        {/* A vehicle with no data to compare is the normal case, not a
            warning on every card. The product page explains it. */}
        {fitment && fitment !== "unknown" && (
          <FitmentBadge
            state={fitment}
            vehicleName={fitment === "check" ? null : vehicleShortLabel(activeVehicle!)}
            className="mt-1.5"
          />
        )}
        <div className="mt-auto flex items-end justify-between gap-x-1 pt-1 sm:gap-x-3 sm:pt-3">
          <div className={cn("min-w-0", responsive && "flex flex-wrap items-baseline gap-x-1.5 sm:block")}>
            {soldOut ? (
              <p className="font-semibold text-graphite-700">{t("part.soldOut")}</p>
            ) : (
              <Price amount={best.price} currency={best.currency} from={from} />
            )}
            <p className="text-sm text-graphite-600">
              {part.shipping?.requiresFreightQuote ? t("part.deliveryByQuote")
                : offers.length > 1 ? t("part.offersPlusDelivery", { count: offers.length })
                  : responsive ? <><span className="sm:hidden">{t("part.plusDeliveryShort")}</span><span className="hidden sm:inline">{t("part.plusDelivery")}</span></>
                    : t("part.plusDelivery")}
            </p>
          </div>
          <span aria-hidden="true" className="hidden shrink-0 text-sm font-semibold text-brand-600 group-hover:underline sm:inline">
            {t("part.viewPart")}
          </span>
          {responsive && <WatchlistButton part={part} compact className="relative z-10 -my-2 -me-2 shrink-0 bg-transparent sm:hidden" />}
        </div>
      </div>
    </article>
  );
}

export function ProductCardSkeleton() {
  return (
    <div className="flex overflow-hidden rounded-xl border border-slate-200 bg-white sm:flex-col" aria-hidden="true">
      <Skeleton className="w-24 shrink-0 rounded-none xs:w-28 sm:aspect-square sm:w-full" />
      <div className="flex-1 space-y-2 px-3 py-2.5 sm:space-y-2.5 sm:p-4">
        <Skeleton className="h-5 w-full" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="mt-3 h-6 w-24 sm:mt-6" />
      </div>
    </div>
  );
}
