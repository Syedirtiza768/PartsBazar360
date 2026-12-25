"use client";

import { useCurrency } from "@/lib/currency-context";

/** "2 other listings of this part, from AED 220.31", in the buyer's currency. */
export function SamePartLine({ offers }: { offers: { price: number; currency: string | null }[] }) {
  const { format, convert, currency } = useCurrency();
  if (!offers.length) return null;
  const lowest = Math.min(...offers.map((offer) => convert(offer.price, offer.currency ?? undefined)));
  return (
    <p className="mt-3 text-graphite-800">
      <a href="#same-part-heading" className="text-link">
        {offers.length === 1 ? "1 other listing" : `${offers.length} other listings`} of this part
      </a>
      , from <span className="price">{format(lowest, currency)}</span>
    </p>
  );
}
