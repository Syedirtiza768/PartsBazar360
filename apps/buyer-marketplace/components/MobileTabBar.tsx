"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@repo/ui/cn";
import { CarIcon, GridIcon, HeartIcon, HomeIcon } from "@repo/ui/icons";
import { Sheet } from "@repo/ui/sheet";
import { WhatsAppGlyph } from "@/components/luxury/WhatsAppGlyph";
import { useCart } from "@/lib/cart-context";
import { useCategoryLinks, type NavCategory } from "@/lib/category-links";
import { useGarage } from "@/lib/garage-context";
import { isListingPage, isPartPage } from "@/lib/page-kind";
import { useWatchlist } from "@/lib/watchlist-context";
import { whatsappHref } from "@/lib/whatsapp";
import { useT } from "@/lib/i18n/client";
import { groupLabel } from "@/lib/i18n/groups";

const TAB = "relative flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors max-[359px]:text-[0.75rem]";
const count = new Intl.NumberFormat("en-US");

function TabFace({ icon, label, badge }: { icon: ReactNode; label: string; badge?: number }) {
  return (
    <>
      <span className="relative" aria-hidden="true">
        {icon}
        {badge ? (
          <span className="absolute -end-3 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-600 px-1 text-[0.6875rem] font-semibold leading-none tabular-nums text-white">
            {badge > 99 ? "99+" : badge}
          </span>
        ) : null}
      </span>
      <span>{label}</span>
    </>
  );
}

/**
 * The phone's main navigation, in reach of a thumb. A part page and a cart
 * with parts in it put their purchase bar in the same place instead, and
 * checkout has neither, so there is only ever one bar.
 */
export function MobileTabBar({ categories }: { categories: NavCategory[] }) {
  const pathname = usePathname() ?? "/";
  const { itemCount, status } = useCart();
  const { count: savedCount } = useWatchlist();
  const { activeVehicle } = useGarage();
  const { links, listingHref } = useCategoryLinks(categories);
  const [browsing, setBrowsing] = useState(false);
  const t = useT();

  useEffect(() => setBrowsing(false), [pathname]);

  if (pathname.startsWith("/checkout")) return null;
  const onPart = isPartPage(pathname);
  const onCart = pathname.startsWith("/cart");
  const hasPurchaseBar = onPart || (onCart && (itemCount > 0 || status === "loading"));

  const tab = (active: boolean) => cn(TAB, active ? "text-brand-700" : "text-graphite-700 hover:text-brand-700");
  const at = (path: string) => pathname === path || pathname.startsWith(`${path}/`);

  return (
    <>
      {/* Room for the bar, so it never covers the end of a page. */}
      <div aria-hidden="true" className={cn("h-[calc(4.25rem+env(safe-area-inset-bottom,0px))]", onPart ? "" : "lg:hidden")} />

      {!hasPurchaseBar && (
        <nav aria-label={t("tabs.nav")} className="fixed inset-x-0 bottom-0 z-sticky border-t border-slate-300 bg-canvas-raised px-safe pb-safe lg:hidden print:hidden">
          <div className="mx-auto flex max-w-xl">
            <Link href="/" className={tab(pathname === "/")} aria-current={pathname === "/" ? "page" : undefined}>
              <TabFace icon={<HomeIcon className="h-6 w-6" />} label={t("tabs.home")} />
            </Link>
            <button type="button" onClick={() => setBrowsing(true)} aria-haspopup="dialog" aria-expanded={browsing} className={tab(isListingPage(pathname))}>
              <TabFace icon={<GridIcon className="h-6 w-6" />} label={t("tabs.browse")} />
            </button>
            <Link href="/garage" className={tab(at("/garage"))} aria-current={at("/garage") ? "page" : undefined} aria-label={activeVehicle ? t("tabs.garageChosen") : undefined}>
              <TabFace icon={<CarIcon className="h-6 w-6" />} label={t("tabs.garage")} />
              {activeVehicle && <span aria-hidden="true" className="absolute start-1/2 top-2 ms-3 h-2 w-2 rounded-full bg-brand-600" />}
            </Link>
            <Link href="/watchlist" className={tab(at("/watchlist"))} aria-current={at("/watchlist") ? "page" : undefined} aria-label={savedCount ? t("tabs.savedCount", { count: savedCount }) : undefined}>
              <TabFace icon={<HeartIcon className="h-6 w-6" />} label={t("common.saved")} badge={savedCount} />
            </Link>
            <a href={whatsappHref()} target="_blank" rel="noopener noreferrer" data-pb-ad="whatsapp" className={tab(false)} aria-label={t("tabs.whatsappLabel")}>
              <TabFace icon={<WhatsAppGlyph className="h-6 w-6 text-[#128c4b]" />} label={t("tabs.whatsapp")} />
            </a>
          </div>
        </nav>
      )}

      <Sheet open={browsing} onClose={() => setBrowsing(false)} side="bottom" title={t("tabs.browseParts")}>
        <Link href={listingHref("/search")} className="flex min-h-12 items-center border-b border-slate-200 font-semibold text-graphite-950">{t("common.allParts")}</Link>
        <ul className="grid grid-cols-1 xs:grid-cols-2 xs:gap-x-6">
          {links.map((link) => (
            <li key={link.name}>
              <Link href={link.href} className="flex min-h-12 items-center justify-between gap-3 border-b border-slate-200 text-graphite-950">
                {groupLabel(t, link.name)}
                {link.count !== null && <span className="text-sm tabular-nums text-graphite-600">{count.format(link.count)}</span>}
              </Link>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  );
}
