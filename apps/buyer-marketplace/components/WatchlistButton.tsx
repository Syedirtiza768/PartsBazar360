"use client";

import { randomId } from "@/lib/uuid";
import { HeartIcon } from "@repo/ui/icons";
import { cn } from "@repo/ui/cn";
import { useAuth } from "@/lib/auth-context";
import { useT } from "@/lib/i18n/client";
import { useWatchlist } from "@/lib/watchlist-context";
import { useToast } from "@/lib/toast-context";
import type { Part } from "@/lib/types";
import { buyerVisibleOffers } from "@/lib/format";
import { trackAdvertising } from "@/lib/advertising";

export function WatchlistButton({
  part,
  compact = false,
  className,
}: {
  part: Part;
  compact?: boolean;
  className?: string;
}) {
  const t = useT();
  const { isWatched, toggle, ready } = useWatchlist();
  const { isAuthenticated } = useAuth();
  const { push } = useToast();
  const watched = ready && isWatched(part.id);

  return (
    <button
      type="button"
      aria-pressed={watched}
      aria-label={watched ? t("part.removeFromSaved") : t("part.saveThisPart")}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        const added = toggle(part);
        if (added) {
          const offer = buyerVisibleOffers(part.offers)[0];
          if (offer?.currency) {
            const price = Number(offer.price);
            trackAdvertising({
              name: "AddToWishlist", id: randomId(),
              currency: offer.currency.toUpperCase(), value: price,
              items: [{ partId: part.id, offerId: offer.id, name: part.title, price, quantity: 1 }],
            });
          }
        }
        push({
          title: added ? t("part.partSaved") : t("part.removedFromSaved"),
          description: added ? (isAuthenticated ? t("part.savedAnyDevice") : t("part.savedThisDevice")) : undefined,
          tone: added ? "success" : "info",
        });
      }}
      className={cn(
        "inline-flex min-h-touch items-center justify-center gap-2 font-medium transition-colors",
        compact && "h-11 w-11 rounded-full bg-white/90",
        watched ? "text-brand-700" : "text-graphite-700 hover:text-brand-700",
        className,
      )}
    >
      <HeartIcon className={cn("h-[18px] w-[18px]", watched && "fill-current")} />
      {!compact && (watched ? t("part.savedState") : t("common.save"))}
    </button>
  );
}
