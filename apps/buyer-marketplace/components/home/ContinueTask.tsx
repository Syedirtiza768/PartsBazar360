"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CartIcon, ChevronRightIcon, SearchIcon } from "@repo/ui/icons";
import { useCart } from "@/lib/cart-context";
import { getRecentSearches } from "@/lib/recent";
import { useT } from "@/lib/i18n/client";

/** Picks up what this device was doing. Draws nothing for a first visit. */
export function ContinueTask() {
  const { itemCount } = useCart();
  const [search, setSearch] = useState<string | null>(null);
  const t = useT();

  useEffect(() => setSearch(getRecentSearches()[0] ?? null), []);

  if (!itemCount && !search) return null;
  const row = "flex min-h-14 min-w-0 flex-1 items-center gap-3 px-4 transition-colors hover:text-brand-700";

  return (
    <section aria-label={t("home.continueTask")} className="mx-auto max-w-wide gutter pt-6">
      <div className="panel flex flex-col divide-y divide-slate-200 sm:flex-row sm:divide-x sm:divide-y-0 rtl:sm:divide-x-reverse">
        {itemCount > 0 && (
          <Link href="/cart" className={row}>
            <CartIcon className="h-5 w-5 shrink-0 text-graphite-600" />
            <span className="min-w-0 flex-1 font-semibold">
              {itemCount === 1 ? t("home.cartOne") : t("home.cartMany", { count: itemCount })}
            </span>
            <ChevronRightIcon className="h-4 w-4 shrink-0 text-graphite-600 rtl:rotate-180" />
          </Link>
        )}
        {search && (
          <Link href={`/search?q=${encodeURIComponent(search)}`} className={row}>
            <SearchIcon className="h-5 w-5 shrink-0 text-graphite-600" />
            <span className="min-w-0 flex-1 truncate">
              {t("home.backTo")} <strong className="font-semibold text-graphite-950">{search}</strong>
            </span>
            <ChevronRightIcon className="h-4 w-4 shrink-0 text-graphite-600 rtl:rotate-180" />
          </Link>
        )}
      </div>
    </section>
  );
}
