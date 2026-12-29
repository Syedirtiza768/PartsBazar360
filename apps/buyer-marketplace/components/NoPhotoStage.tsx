"use client";

import { WhatsAppGlyph } from "@/components/luxury/WhatsAppGlyph";
import { useT } from "@/lib/i18n/client";
import type { Part } from "@/lib/types";
import { whatsappHref } from "@/lib/whatsapp";
import { PartPlate } from "./PartPlate";
import { usePdpPurchaseState } from "./PdpPurchaseContext";

/** The product page without a photo: the part's label, and a way to get a photo. */
export function NoPhotoStage({ part, heading }: { part: Part; heading: string }) {
  const t = useT();
  const { offer, number } = usePdpPurchaseState();
  // The heading usually carries the number already.
  const name = number && !heading.includes(number.value) ? `${heading}, ${number.value}` : heading;
  return (
    <div>
      <div className="overflow-hidden border-slate-200 max-sm:-gutter max-sm:border-y sm:rounded-xl sm:border lg:min-h-[22rem] lg:[&>*]:min-h-[22rem]">
        <PartPlate part={part} offer={offer} size="stage" />
      </div>
      {number && <p className="mt-3 text-graphite-700">{t("part.matchNumberNoPhoto")}</p>}
      <a
        href={whatsappHref(t("part.whatsappPhoto", { part: name }))}
        target="_blank"
        rel="noopener noreferrer"
        data-pb-ad="whatsapp"
        className="text-link inline-flex min-h-touch items-center gap-2"
      >
        <WhatsAppGlyph className="h-5 w-5 text-[#128c4b]" />
        {t("part.askForPhoto")}
      </a>
    </div>
  );
}
