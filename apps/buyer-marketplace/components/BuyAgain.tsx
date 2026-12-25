"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useCart } from "@/lib/cart-context";
import { buyerVisibleOffers } from "@/lib/format";
import { useT } from "@/lib/i18n/client";
import { fetchLivePart } from "@/lib/live-part";
import type { Part } from "@/lib/types";

/**
 * Under a part in a past order: buy it again if a unit is on sale now,
 * otherwise look for another. A used part is usually a single unit, so the
 * one that was bought is gone; a new part is often still in stock. The live
 * record decides, never the order's old snapshot.
 */
export function BuyAgain({ partId, name, number }: { partId?: string | null; name: string; number?: string | null }) {
  const t = useT();
  const { addToCart } = useCart();
  const [part, setPart] = useState<Part | null | undefined>(undefined);
  const [state, setState] = useState<"idle" | "adding" | "added" | "failed">("idle");

  useEffect(() => {
    let cancelled = false;
    if (!partId) { setPart(null); return; }
    void fetchLivePart(partId).then((live) => { if (!cancelled) setPart(live); });
    return () => { cancelled = true; };
  }, [partId]);

  if (part === undefined) return null;
  const offer = part ? buyerVisibleOffers(part.offers).find((entry) => entry.inStock !== false) : undefined;
  const find = `/search?q=${encodeURIComponent(number || name)}`;

  if (!offer) {
    return <p className="mt-1.5 print:hidden"><Link href={find} className="text-link inline-flex min-h-touch items-center">{t("account.buyAgainFind")}</Link></p>;
  }
  if (state === "added") {
    return <p role="status" className="mt-1.5 print:hidden">{t("account.buyAgainAdded")} <Link href="/cart" className="text-link">{t("account.goToCart")}</Link></p>;
  }
  return (
    <p className="mt-1.5 print:hidden">
      <button
        type="button"
        className="text-link min-h-touch disabled:text-graphite-600"
        disabled={state === "adding"}
        onClick={async () => {
          setState("adding");
          try {
            await addToCart(offer.id, Math.max(1, offer.moq ?? 1));
            setState("added");
          } catch {
            setState("failed");
          }
        }}
      >
        {state === "adding" ? t("account.buyAgainAdding") : t("account.buyAgain")}
      </button>
      {state === "failed" && <span role="alert" className="ms-3 font-medium text-red-700">{t("account.buyAgainFailed")} <Link href={find} className="text-link">{t("account.buyAgainFindPart")}</Link></span>}
    </p>
  );
}
