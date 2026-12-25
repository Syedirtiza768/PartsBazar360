"use client";

import Link from "next/link";
import { buttonClasses } from "@repo/ui/button";
import { HeartIcon } from "@repo/ui/icons";
import { EmptyState } from "@repo/ui/empty-state";
import { Skeleton } from "@repo/ui/skeleton";
import { ResultList } from "@/components/ListingLayout";
import { useAuth } from "@/lib/auth-context";
import { useT } from "@/lib/i18n/client";
import { useWatchlist } from "@/lib/watchlist-context";

export default function WatchlistPage() {
  const { items, ready } = useWatchlist();
  const { isAuthenticated } = useAuth();
  const t = useT();

  return (
    <div className="mx-auto max-w-wide gutter pb-16 pt-6 lg:pt-10">
      <h1 className="page-title">{t("listing.savedParts")}</h1>
      {!ready ? (
        <div role="status" aria-label={t("listing.savedOpening")} className="mt-5"><Skeleton className="h-36 w-full rounded-xl" /></div>
      ) : items.length === 0 ? (
        <div className="mt-5">
          <EmptyState heading="h2" variant="page" icon={<HeartIcon />} title={t("listing.savedEmpty")} description={isAuthenticated ? t("listing.savedEmptyHelpAccount") : t("listing.savedEmptyHelpDevice")}>
            <Link href="/search" className={buttonClasses()}>{t("listing.browseParts")}</Link>
          </EmptyState>
        </div>
      ) : (
        <>
          <p className="mt-1 text-graphite-700">
            {t(isAuthenticated ? "listing.savedOnAccount" : "listing.savedOnDevice", { n: items.length })}
            {!isAuthenticated && <> <Link href="/login?next=/watchlist" className="text-link">{t("common.signIn")}</Link> {t("listing.savedSignInAfter")}</>}
          </p>
          <div className="mt-5"><ResultList items={items} /></div>
        </>
      )}
    </div>
  );
}
