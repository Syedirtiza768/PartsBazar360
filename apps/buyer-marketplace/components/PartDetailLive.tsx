"use client";

import { useRef, type ReactNode } from "react";
import { useT } from "@/lib/i18n/client";
import type { Part } from "@/lib/types";
import { useEnrichmentReconcile } from "@/lib/use-enrichment-reconcile";
import { BuyBox, PartIdentity, StickyBuyBar } from "./BuyBox";
import { ImageGallery } from "./ImageGallery";
import { NoPhotoStage } from "./NoPhotoStage";
import { PdpPurchaseProvider } from "./PdpPurchaseContext";
import { ViewItemTracker } from "./ViewItemTracker";

/**
 * The product page's working area. In the document, and on a phone, the order
 * is: what it is, photos, price and action, details. On a desktop the photos
 * and details take the left column and the rest the right one.
 */
export function PartDetailLive({ part, imageAlt, isUsed, heading, aside, children }: {
  part: Part;
  imageAlt?: string;
  isUsed: boolean;
  heading: string;
  /** Shown under the price panel: other listings of the same part. */
  aside?: ReactNode;
  children?: ReactNode;
}) {
  const t = useT();
  const { shipping, images } = useEnrichmentReconcile(part);
  const actionRef = useRef<HTMLDivElement>(null);
  const livePart: Part = { ...part, shipping, imageUrls: images };
  const donorCar = new Set(isUsed ? part.donorCarPhotos : []);
  const donorOnly = images.length > 0 && images.every((image) => donorCar.has(image));

  return (
    <PdpPurchaseProvider part={livePart}>
      <ViewItemTracker part={livePart} />
      <div className="mt-1 grid grid-cols-1 gap-y-4 sm:mt-3 lg:gap-y-5 lg:grid-cols-12 lg:grid-rows-[auto_auto_1fr] lg:gap-x-10">
        <div className="min-w-0 lg:col-span-5 lg:col-start-8 lg:row-start-1">
          <PartIdentity part={livePart} heading={heading} />
        </div>
        <div className="min-w-0 lg:col-span-7 lg:col-start-1 lg:row-span-2 lg:row-start-1">
          {donorOnly && <div className="mb-4"><NoPhotoStage part={livePart} heading={heading} /></div>}
          <ImageGallery images={images} title={heading} imageAlt={imageAlt} fallback={<NoPhotoStage part={livePart} heading={heading} />} caption={(image) => donorCar.has(image) ? t("part.donorCar") : null} />
          {isUsed && !donorOnly && images.length > 1 && (
            <p className="mt-2 text-sm text-graphite-600">{t("part.photosMayShowVehicle")}</p>
          )}
        </div>
        <section aria-label={t("part.priceAndDelivery")} className="min-w-0 self-start lg:col-span-5 lg:col-start-8 lg:row-span-2 lg:row-start-2">
          <BuyBox part={livePart} actionRef={actionRef} />
          {aside}
        </section>
        <div className="min-w-0 pt-5 lg:col-span-7 lg:col-start-1 lg:row-start-3">{children}</div>
      </div>
      <StickyBuyBar name={heading} actionRef={actionRef} />
    </PdpPurchaseProvider>
  );
}
