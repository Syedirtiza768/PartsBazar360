"use client";

import type { ReactNode } from "react";
import { isMeaningfulBrand, meaningfulBrand, titleCase } from "@repo/catalog-contracts";
import { cn } from "@repo/ui/cn";
import { useT } from "@/lib/i18n/client";
import { describeOffer, ownNumber, partCategory, partPosition, publicLabel } from "@/lib/part-view";
import type { Offer, Part } from "@/lib/types";
import { CopyNumber } from "./CopyNumber";

/** Long numbers step down a size, so they stay on one or two lines. */
function numberSize(value: string, large: boolean): string {
  if (large) return value.length > 18 ? "text-2xl sm:text-3xl" : value.length > 11 ? "text-3xl sm:text-4xl" : "text-4xl sm:text-5xl";
  return value.length > 14 ? "text-base" : value.length > 10 ? "text-lg" : "text-xl";
}

/**
 * What stands where a photo would, for a listing that has none we can show:
 * the label a parts counter reads from. The number leads, because that is what
 * a buyer matches. It says plainly that there is no photo, and never stands in
 * a picture of something else.
 */
export function PartPlate({ part, offer, size = "card", footer, className }: {
  part: Part;
  offer?: Offer | null;
  size?: "card" | "stage";
  /** In place of the line that says there is no photo. */
  footer?: ReactNode;
  className?: string;
}) {
  const t = useT();
  const large = size === "stage";
  const number = ownNumber(part, offer, t);
  const brand = isMeaningfulBrand(part.brand) ? publicLabel(meaningfulBrand(part.brand)) : null;
  const facts = [partCategory(part), partPosition(part, t), large ? describeOffer(part, offer, t).summary : null].filter(Boolean);

  return (
    <div className={cn("flex h-full w-full flex-col bg-canvas-raised", large ? "p-5 sm:p-8" : "p-4", className)}>
      {brand && (
        <p className={cn("break-words font-semibold text-graphite-950", large ? "text-xl sm:text-2xl" : "pe-10 text-base")} dir="auto">
          {titleCase(brand)}
        </p>
      )}
      <div className="my-auto min-w-0 py-2">
        {number ? (
          <>
            <p className="text-sm text-graphite-600">{number.label}</p>
            <CopyNumber value={number.value} className={cn("font-semibold leading-tight [&>span:first-child]:break-anywhere", numberSize(number.value, large))} />
          </>
        ) : (
          <p className={cn("font-semibold text-graphite-950", large ? "text-2xl" : "text-lg")}>{t("part.askForNumber")}</p>
        )}
        {facts.length > 0 && <p className={cn("mt-1.5 line-clamp-3 text-graphite-700", large ? "text-base" : "text-sm")}>{facts.join(" · ")}</p>}
      </div>
      {footer ?? <p className="border-t border-slate-300 pt-2 text-sm text-graphite-600">{t("part.noPhotoYet")}</p>}
    </div>
  );
}
