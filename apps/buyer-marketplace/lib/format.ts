import { translator, type T } from "./i18n";

/**
 * Storefront locale. Drives currency symbol placement and digit grouping —
 * an AED price formatted as en-US reads "AED 1,234.00" rather than the
 * "AED 1,234.00" / "د.إ ١٬٢٣٤٫٠٠" a Gulf buyer expects. Kept as a single
 * constant so the Arabic/RTL locale segment has one place to hook into.
 */
export const STOREFRONT_LOCALE = "en-AE";

export function formatPrice(
  price: number | null | undefined,
  currency?: string | null,
  locale: string = STOREFRONT_LOCALE,
): string {
  if (price === null || price === undefined || Number.isNaN(price)) return "—";
  // Older search-index documents carry no currency. Formatting the number
  // without asserting a (possibly wrong) symbol is more honest than a "$"
  // fallback that contradicts the product page.
  if (!currency) {
    return new Intl.NumberFormat(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(price);
  }
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency }).format(price);
  } catch {
    return `${currency} ${price.toFixed(2)}`;
  }
}

const HIDDEN_SELLER_IDS = new Set(["seed-febest-inventory-supplier"]);
const HIDDEN_SELLER_NAME_RE = /febest\s+inventory\s+supplier/i;

// Superior takes priority: a part's Blackline/Salvage offers are hidden when it
// has a Superior offer. Mirrors applySuperiorPriority in
// apps/api/src/modules/search/buyer-visible-offers.util.ts, which also enforces
// this at index time so price sort and facets agree with the card.
const SUPERIOR_SELLER_ID = "seller-superior-auto-parts";
const SUPERIOR_SELLER_NAME_RE = /superior\s+auto\s+parts/i;
// Matched by name as well as ID: importer-created sellers get a UUID rather
// than the seed slug, so production Blackline offers carry a UUID sellerId.
const SUPERFLOUS_SELLER_IDS = new Set([
  "seller-blackline-auto-parts",
  "seller-salvage-auto-parts",
  "21924d3c-b345-4dcd-900c-b4bcf92b01c0", // Blackline Auto Parts (production)
]);
const SUPERFLOUS_SELLER_NAME_RE = /\b(?:blackline|salvage)\s+auto\s+parts\b/i;

/** Buyer-visible offers only — drops legacy/suspended sellers from card/PDP payloads. */
export function buyerVisibleOffers<T extends {
  id?: string;
  price?: number;
  sellerId?: string | null;
  sellerName?: string | null;
  status?: string | null;
  seller?: { name?: string | null; onboardingStatus?: string | null } | null;
}>(offers?: T[] | null): T[] {
  const filtered = (offers || [])
    .filter((offer) => {
      if (!offer) return false;
      if (offer.sellerId && HIDDEN_SELLER_IDS.has(offer.sellerId)) return false;
      const name = offer.sellerName || offer.seller?.name || "";
      if (HIDDEN_SELLER_NAME_RE.test(name)) return false;
      if (offer.status && offer.status !== "ACTIVE") return false;
      if (offer.seller?.onboardingStatus && offer.seller.onboardingStatus !== "ACTIVE") return false;
      if (offer.price === null || offer.price === undefined || Number(offer.price) <= 0) return false;
      // The buyer API deliberately removes seller identity. An eligible offer
      // therefore remains visible by its public offer id after server filtering.
      return Boolean(offer.sellerId || name || offer.id);
    });

  const nameOf = (o: T) => o.sellerName || o.seller?.name || "";
  const hasSuperior = filtered.some(
    (o) => o.sellerId === SUPERIOR_SELLER_ID || SUPERIOR_SELLER_NAME_RE.test(nameOf(o)),
  );
  return (hasSuperior
    ? filtered.filter(
        (o) =>
          !SUPERFLOUS_SELLER_IDS.has(o.sellerId ?? "") &&
          !SUPERFLOUS_SELLER_NAME_RE.test(nameOf(o)),
      )
    : filtered
  )
    .slice()
    .sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
}

export function lowestOfferPrice(offers?: { price: number }[]): number | null {
  const visible = buyerVisibleOffers(offers);
  if (visible.length === 0) return null;
  return Math.min(...visible.map((o) => o.price as number));
}

/** Currency shared by the offers, or null when the data doesn't say. */
export function offerCurrency(
  offers?: Array<{
    currency?: string | null;
    price?: number;
    sellerId?: string | null;
    sellerName?: string | null;
    status?: string | null;
    seller?: { name?: string | null; onboardingStatus?: string | null } | null;
  }>,
): string | null {
  return buyerVisibleOffers(offers).find((o) => o.currency)?.currency ?? null;
}

/** Human label for enum-ish values: "FOR_PARTS" -> "For parts". */
export function humanize(value?: string | null): string {
  if (!value) return "";
  const spaced = value.replace(/_/g, " ").toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/**
 * "02 to 04 Business Days" as people write it: "2 to 4 business days".
 *
 * The courier's wording arrives in English. The two shapes it normally takes
 * are put into the reader's language; any other wording is shown as it came.
 */
export function leadTimeText(value: string | null | undefined, t: T = translator("en")): string | null {
  const text = value?.trim();
  if (!text) return null;
  const plain = text.replace(/\b0+(?=\d)/g, "").toLowerCase();
  const range = /^(\d+) to (\d+) business days$/.exec(plain);
  if (range) return t("part.leadTimeRange", { from: range[1]!, to: range[2]! });
  const days = /^(\d+) business days$/.exec(plain);
  if (days) return t("part.leadTimeDays", { count: days[1]! });
  return plain;
}
