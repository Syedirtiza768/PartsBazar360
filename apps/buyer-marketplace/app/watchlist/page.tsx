"use client";

import Link from "next/link";
import { buttonClasses } from "@repo/ui/button";
import { HeartIcon } from "@repo/ui/icons";
import { EmptyState } from "@repo/ui/empty-state";
import { Skeleton } from "@repo/ui/skeleton";
import { ResultList } from "@/components/ListingLayout";
import { useAuth } from "@/lib/auth-context";
import { useWatchlist } from "@/lib/watchlist-context";

export default function WatchlistPage() {
  const { items, ready } = useWatchlist();
  const { isAuthenticated } = useAuth();

  return (
    <div className="mx-auto max-w-wide gutter pb-16 pt-6 lg:pt-10">
      <h1 className="page-title">Saved parts</h1>
      {!ready ? (
        <div role="status" aria-label="Opening your saved parts" className="mt-5"><Skeleton className="h-36 w-full rounded-xl" /></div>
      ) : items.length === 0 ? (
        <div className="mt-5">
          <EmptyState heading="h2" variant="page" icon={<HeartIcon />} title="Nothing saved yet" description={isAuthenticated ? "Press the heart on a part to keep it here, on your account." : "Press the heart on a part to keep it here. Sign in and your saved parts follow you to any device."}>
            <Link href="/search" className={buttonClasses()}>Browse parts</Link>
          </EmptyState>
        </div>
      ) : (
        <>
          <p className="mt-1 text-graphite-700">
            {items.length} {isAuthenticated ? "on your account" : "on this device"}. Prices may have changed since you saved them.
            {!isAuthenticated && <> <Link href="/login?next=/watchlist" className="text-link">Sign in</Link> to keep them on any device.</>}
          </p>
          <div className="mt-5"><ResultList items={items} /></div>
        </>
      )}
    </div>
  );
}
