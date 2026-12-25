"use client";

import { useCurrency } from "@/lib/currency-context";
import { useT } from "@/lib/i18n/client";

/** "2 other listings of this part, from AED 220.31", in the buyer's currency. */
export function SamePartLine({ offers }: { offers: { price: number; currency: string | null }[] }) {
  const t = useT();
  const { format, convert, currency } = useCurrency();
  if (!offers.length) return null;
  const lowest = Math.min(...offers.map((offer) => convert(offer.price, offer.currency ?? undefined)));
  return (
    <p className="mt-3 text-graphite-800">
      <a href="#same-part-heading" className="text-link">
        {offers.length === 1 ? t("part.otherListingOne") : t("part.otherListingMany", { count: offers.length })}
      </a>
      {t("part.samePartFrom")}<span className="price ltr-isolate">{format(lowest, currency)}</span>
    </p>
  );
}
