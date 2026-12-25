"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { CarIcon, CartIcon, ChevronRightIcon, HeartIcon, MenuIcon, UserIcon } from "@repo/ui/icons";
import { cn } from "@repo/ui/cn";
import { Sheet } from "@repo/ui/sheet";
import { ConditionControl } from "@/components/ConditionControl";
import { DeliveryControl } from "@/components/DeliveryControl";
import { SearchBox } from "@/components/SearchBox";
import { useAuth } from "@/lib/auth-context";
import { useCart } from "@/lib/cart-context";
import { useCategoryLinks, type NavCategory } from "@/lib/category-links";
import { useGarage, vehicleShortLabel } from "@/lib/garage-context";
import { useSearchDraft } from "@/lib/search-draft";
import { isListingPage, isPartPage } from "@/lib/page-kind";
import { useWatchlist } from "@/lib/watchlist-context";
import { useLang, useT } from "@/lib/i18n/client";
import { groupLabel } from "@/lib/i18n/groups";
import { LanguageSwitch } from "@/components/LanguageSwitch";

function IconLink({ href, label, icon, count, className }: {
  href: string; label: string; icon: ReactNode; count?: number; className?: string;
}) {
  const t = useT();
  return (
    <Link
      href={href}
      aria-label={count ? t("header.countLabel", { label, count }) : label}
      className={cn(
        "relative flex min-h-touch min-w-touch flex-col items-center justify-center gap-0.5 rounded-md px-1.5 text-graphite-800 transition-colors hover:text-brand-700",
        className,
      )}
    >
      {icon}
      <span className="hidden text-xs font-medium lg:block" aria-hidden="true">{label}</span>
      {count ? (
        <span aria-hidden="true" className="absolute end-0 top-0 flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-600 px-1 text-xs font-semibold tabular-nums text-white">
          {count > 99 ? "99+" : count}
        </span>
      ) : null}
    </Link>
  );
}

function MenuLink({ href, children, external }: { href: string; children: ReactNode; external?: boolean }) {
  const className = "flex min-h-12 items-center justify-between gap-3 border-b border-slate-200 text-graphite-950";
  const body = <>{children}<ChevronRightIcon className="h-4 w-4 shrink-0 text-slate-400 rtl:rotate-180" /></>;
  return external ? <a href={href} className={className}>{body}</a> : <Link href={href} className={className}>{body}</Link>;
}

export function Header({ categories }: { categories: NavCategory[] }) {
  const pathname = usePathname();
  const { itemCount } = useCart();
  const { activeVehicle } = useGarage();
  const { links: allLinks, listingHref } = useCategoryLinks(categories);
  const links = allLinks.slice(0, 10);
  const { count: savedCount } = useWatchlist();
  const { ready: authReady, isAuthenticated, logout } = useAuth();
  const { heroInView } = useSearchDraft();
  const [menuOpen, setMenuOpen] = useState(false);
  const t = useT();
  const lang = useLang();

  useEffect(() => setMenuOpen(false), [pathname]);

  const isHome = pathname === "/";
  // On the home page the large field is the search field until it scrolls away.
  const showSearch = !isHome || !heroInView;
  const inCheckout = pathname.startsWith("/checkout");

  const account = isAuthenticated ? "/account" : "/login";

  return (
    <>
      {/* On a phone the logo row scrolls away and the search field stays. The
          row comes back when a keyboard reaches it, and nothing stays on a
          screen too short to share. */}
      <header className="print:hidden sticky -top-[2.625rem] z-header border-b border-slate-200 bg-canvas-raised pt-safe has-[[data-logo-row]_:focus-visible]:top-0 lg:top-0 [@media(max-height:30rem)_and_(max-width:1023px)]:static">
        <div className="mx-auto max-w-wide gutter">
          <div data-logo-row className="flex h-12 items-center gap-1 lg:h-[4.5rem] lg:gap-5">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label={t("header.openMenu")}
              aria-expanded={menuOpen}
              className="-ms-2.5 flex touch-target shrink-0 items-center justify-center rounded-md text-graphite-950 lg:hidden"
            >
              <MenuIcon className="h-6 w-6" />
            </button>
            <Link href="/" className="flex min-h-touch shrink-0 items-center" aria-label={t("header.home")}>
              <Image src="/buyer/brand/pb360-luxury-horizontal.svg" alt="" width={143} height={48} unoptimized priority className="h-9 w-auto lg:h-11" />
            </Link>
            <div className="hidden min-w-0 flex-1 lg:block">{showSearch && <SearchBox />}</div>
            <div className="ms-auto flex shrink-0 items-center gap-0.5 lg:gap-1">
              <DeliveryControl className="hidden lg:flex" />
              <IconLink href={account} label={authReady && isAuthenticated ? t("common.account") : t("common.signIn")} icon={<UserIcon className="h-6 w-6" />} />
              <IconLink href="/watchlist" label={t("common.saved")} count={savedCount} icon={<HeartIcon className="h-6 w-6" />} className="hidden lg:flex" />
              <IconLink href="/cart" label={t("common.cart")} count={itemCount} icon={<CartIcon className="h-6 w-6" />} />
            </div>
          </div>
        </div>
        {/* Below 1024 px the field has its own line. On the home page it drops
            over the content instead of pushing it, so nothing jumps. */}
        {showSearch && !inCheckout && (
          <div className={cn("gutter pb-1.5 lg:hidden", isHome && "absolute inset-x-0 top-full border-b border-slate-200 bg-canvas-raised")}>
            <SearchBox />
          </div>
        )}
      </header>

      {!inCheckout && (
        // On a phone only where it changes the list; the garage has its own tab.
        <section aria-label={t("header.contextBar")} className={cn("border-b border-slate-200 bg-canvas-raised", !isListingPage(pathname) && "hidden lg:block")}>
          <div className="mx-auto flex max-w-wide items-center gutter">
            <Link
              href="/garage"
              className={cn(
                "flex min-h-touch min-w-0 flex-1 items-center gap-2 pe-3 text-sm font-semibold text-graphite-950 transition-colors hover:text-brand-700 lg:flex-none",
                // The home page has its own, larger vehicle button.
                isHome && "lg:hidden",
              )}
            >
              <CarIcon className="h-5 w-5 shrink-0" />
              <span className="truncate">{activeVehicle ? vehicleShortLabel(activeVehicle) : t("common.chooseVehicle")}</span>
            </Link>
            <ConditionControl className={cn("border-slate-200 lg:border-e", isHome ? "lg:-ms-3 lg:pe-2" : "border-s ps-1 lg:px-2")} />
            <nav aria-label={t("header.categoriesNav")} className="hidden min-w-0 flex-1 lg:block">
              <div className="scroll-rail">
              {links.map((link) => (
                <Link key={link.name} href={link.href} className="flex min-h-touch shrink-0 items-center px-3 text-sm text-graphite-700 transition-colors hover:text-brand-700">
                  {groupLabel(t, link.name)}
                </Link>
              ))}
              <Link href={listingHref("/search")} className="flex min-h-touch shrink-0 items-center px-3 text-sm font-semibold text-brand-600 hover:text-brand-800">
                {t("common.allParts")}
              </Link>
              </div>
            </nav>
          </div>
        </section>
      )}

      {/* The catalogue is written in English. An Arabic reader is told once, where the parts are. */}
      {lang === "ar" && (isListingPage(pathname) || isPartPage(pathname)) && (
        <p data-part-names-note className="mx-auto max-w-wide gutter pt-2 text-sm text-graphite-600 print:hidden">{t("lang.partNamesNote")}</p>
      )}

      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} side={lang === "ar" ? "right" : "left"} size="md" title={t("header.menu")}>
        <DeliveryControl className="w-full rounded-lg border border-slate-200 px-3 py-2" />
        <nav aria-label={t("header.mainNav")} className="mt-3">
          <MenuLink href={listingHref("/search")}>{t("common.allParts")}</MenuLink>
          <MenuLink href="/garage">{t("common.myGarage")}</MenuLink>
          <MenuLink href="/account/purchases">{t("common.orders")}</MenuLink>
          <MenuLink href="/watchlist">{t("common.savedParts")}</MenuLink>
          <MenuLink href="/support">{t("header.help")}</MenuLink>
          <MenuLink href="/support/parts-list">{t("common.workshopList")}</MenuLink>
          {authReady && isAuthenticated ? (
            <>
              <MenuLink href="/account">{t("common.account")}</MenuLink>
              <button type="button" onClick={logout} className="flex min-h-12 w-full items-center border-b border-slate-200 text-graphite-950">{t("header.signOut")}</button>
            </>
          ) : (
            <MenuLink href="/login">{t("header.signInOrCreate")}</MenuLink>
          )}
        </nav>
        <h3 className="mt-6 font-semibold">{t("common.browseByPart")}</h3>
        <ul className="mt-1 grid grid-cols-2 gap-x-4">
          {links.map((link) => (
            <li key={link.name}>
              <Link href={link.href} className="flex min-h-touch items-center text-graphite-700 hover:text-brand-700">{groupLabel(t, link.name)}</Link>
            </li>
          ))}
        </ul>
        <LanguageSwitch className="mt-5" />
        <a href="/seller" className="mt-2 flex min-h-touch items-center text-sm text-graphite-600">{t("header.sell")}</a>
      </Sheet>
    </>
  );
}
