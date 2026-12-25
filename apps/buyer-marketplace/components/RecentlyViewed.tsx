"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n/client";
import { partName } from "@/lib/part-view";
import { partHref } from "@/lib/seo";
import { PartImage } from "./PartImage";
import { Price } from "./Price";
import { getRecentlyViewed, setRecentlyViewed, type RecentPart } from "@/lib/recent";
import { fetchLivePart } from "@/lib/live-part";
import { lowestOfferPrice, offerCurrency } from "@/lib/format";

/**
 * Horizontal rail of parts the buyer opened recently (device-local).
 * Renders localStorage snapshots immediately, then re-checks against the live
 * API in the background (idle / when visible) so deleted or empty-offer parts
 * are pruned without blocking first paint.
 */
export function RecentlyViewed({ excludeId }: { excludeId?: string }) {
  const t = useT();
  const [items, setItems] = useState<RecentPart[] | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    const local = getRecentlyViewed().filter((p) => p.id !== excludeId);

    if (local.length === 0) {
      setItems([]);
      return;
    }

    // Paint snapshots first — avoid waiting on N PDP fetches before anything shows.
    setItems(local);

    const validate = async () => {
      const checked = await Promise.all(
        local.map(async (snapshot): Promise<RecentPart | null> => {
          const live = await fetchLivePart(snapshot.id);
          if (!live) return null;
          return {
            id: live.id,
            title: live.title,
            image: live.imageUrls?.[0] ?? snapshot.image ?? null,
            price: lowestOfferPrice(live.offers) ?? snapshot.price ?? null,
            currency: offerCurrency(live.offers) ?? snapshot.currency ?? null,
            viewedAt: snapshot.viewedAt,
          };
        }),
      );
      if (cancelled) return;
      const alive = checked.filter((row): row is RecentPart => row !== null);
      const deadIds = new Set(
        local.filter((p) => !alive.some((a) => a.id === p.id)).map((p) => p.id),
      );
      if (deadIds.size > 0 || alive.length !== local.length) {
        const full = getRecentlyViewed().filter((p) => !deadIds.has(p.id));
        const byId = new Map(alive.map((a) => [a.id, a]));
        setRecentlyViewed(
          full.map((p) => {
            const refreshed = byId.get(p.id);
            return refreshed ? { ...p, ...refreshed, viewedAt: p.viewedAt } : p;
          }),
        );
      }
      setItems(alive);
    };

    const runWhenIdle = () => {
      const w = window as Window & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
        cancelIdleCallback?: (id: number) => void;
      };
      if (typeof w.requestIdleCallback === "function") {
        const id = w.requestIdleCallback(() => {
          void validate();
        }, { timeout: 2500 });
        return () => w.cancelIdleCallback?.(id);
      }
      const t = window.setTimeout(() => {
        void validate();
      }, 400);
      return () => window.clearTimeout(t);
    };

    // Defer network work until the rail is near the viewport when possible.
    const node = sectionRef.current;
    if (node && typeof IntersectionObserver !== "undefined") {
      let cancelIdle: (() => void) | undefined;
      const io = new IntersectionObserver(
        (entries) => {
          if (!entries.some((e) => e.isIntersecting)) return;
          io.disconnect();
          cancelIdle = runWhenIdle();
        },
        { rootMargin: "200px" },
      );
      io.observe(node);
      return () => {
        cancelled = true;
        io.disconnect();
        cancelIdle?.();
      };
    }

    const cancelIdle = runWhenIdle();
    return () => {
      cancelled = true;
      cancelIdle();
    };
  }, [excludeId]);

  if (!items || items.length === 0) return null;

  return (
    <section ref={sectionRef} aria-labelledby="recently-viewed-heading">
      <h2 id="recently-viewed-heading" className="section-title">{t("part.recentlyViewed")}</h2>
      <ul className="scroll-rail mt-3 items-stretch gap-3 pb-2">
        {items.map((item) => (
          <li key={item.id} className="w-40 shrink-0">
            <Link href={partHref(item)} className="group flex h-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition-colors hover:border-slate-400">
              <span className="relative block aspect-[4/3] bg-canvas-raised">
                <PartImage src={item.image} alt="" className="object-contain p-2 mix-blend-multiply" imageSize={300} />
              </span>
              <span className="flex flex-1 flex-col p-3">
                <span className="line-clamp-2 break-words text-sm font-medium text-graphite-950 group-hover:text-brand-700" dir="auto">{partName(item, t)}</span>
                {item.price != null && <Price amount={item.price} currency={item.currency} size="sm" className="mt-auto pt-1.5" />}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
