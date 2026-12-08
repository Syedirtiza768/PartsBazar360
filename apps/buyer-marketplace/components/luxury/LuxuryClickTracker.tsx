"use client";

import { useEffect } from "react";

/**
 * Pushes `luxury_lp_click` to the GTM dataLayer for any `[data-lp-click]`
 * element on the /luxury page, so the campaign report can show which brand
 * tiles, model chips and categories the TikTok traffic actually uses.
 *
 * Pixel conversions are not sent from here: WhatsApp links carry
 * `data-pb-ad="whatsapp"` and the shared advertising listener already turns
 * those into a Contact event for Meta, TikTok and ChatGPT Ads.
 */
export function LuxuryClickTracker() {
  useEffect(() => {
    const listener = (event: MouseEvent) => {
      if (event.type === "auxclick" && event.button !== 1) return;
      const target =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>("[data-lp-click]")
          : null;
      const value = target?.dataset.lpClick;
      if (!value) return;
      const [action, brand, detail] = value.split(":");
      // `Window.dataLayer` is typed for ecommerce events only; this is a
      // plain GTM custom event.
      const gtm = window as unknown as { dataLayer?: unknown[] };
      gtm.dataLayer = gtm.dataLayer || [];
      gtm.dataLayer.push({
        event: "luxury_lp_click",
        lp_action: action,
        lp_brand: brand,
        lp_detail: detail,
      });
    };
    document.addEventListener("click", listener);
    document.addEventListener("auxclick", listener);
    return () => {
      document.removeEventListener("click", listener);
      document.removeEventListener("auxclick", listener);
    };
  }, []);
  return null;
}
