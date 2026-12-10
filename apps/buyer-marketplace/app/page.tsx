import type { Metadata } from "next";
import Link from "next/link";
import {
  absoluteUrl,
  brandPath,
  categoryGroupPath,
  isMeaningfulBrand,
  isVehicleMakeName,
  makePath,
  partTypeFromLegacy,
} from "@repo/catalog-contracts";
import { buttonClasses } from "@repo/ui/button";
import { INTERNAL_API_URL } from "@/lib/api";
import { getTaxonomy } from "@/lib/taxonomy";
import { CINEMA } from "@/lib/luxury-campaign";
import { Arrow } from "@/components/luxury/Arrow";
import { EbayStoreLink } from "@/components/EbayStoreLink";
import { HeroSearch } from "@/components/HeroSearch";
import { ProductCard } from "@/components/ProductCard";
import { RecentlyViewed } from "@/components/RecentlyViewed";
import {
  VehiclePicker,
  type VehicleMakeOption,
} from "@/components/VehiclePicker";
import type { BrowseResponse, FacetsResponse, Part } from "@/lib/types";
import s from "@/components/atelier/atelier.module.css";

// Keep the route dynamic so Docker/CI builds do not require a live API, while
// still caching featured listings and facets in the Next.js Data Cache.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: { canonical: absoluteUrl("/") },
};

const IMG_PROXY_BASE = process.env.NEXT_PUBLIC_IMG_PROXY_BASE || "/img-proxy/";
const number = new Intl.NumberFormat("en-US");

/**
 * The newest listings, over-fetched so the feed can lead with genuine parts
 * that have a real photograph (Atelier: the first screenful of product sets
 * the tone; catalogue diagrams and logo tiles go to the back).
 */
async function getFeaturedParts(): Promise<BrowseResponse | null> {
  try {
    const response = await fetch(`${INTERNAL_API_URL}/search/parts?sort=newest&limit=24`, {
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(8_000),
    });
    return response.ok ? response.json() : null;
  } catch {
    return null;
  }
}

function presentable(part: Part) {
  const photo = part.imageUrls?.[0];
  return Boolean(photo && !/\.svg(\?|$)/i.test(photo));
}

function genuine(part: Part) {
  const type = partTypeFromLegacy(
    part.partSource || part.offers?.[0]?.partSource,
    part.offers?.[0]?.partType || part.partType,
  );
  return type === "GENUINE_OEM" || type === "SALVAGE_OEM";
}

async function getFacets(): Promise<FacetsResponse> {
  try {
    const response = await fetch(`${INTERNAL_API_URL}/search/facets`, {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(8_000),
    });
    return response.ok
      ? response.json()
      : { brands: [], categories: [], categoryGroups: [], makes: [], partTypes: [], conditions: [], sourceTags: [] };
  } catch {
    return { brands: [], categories: [], categoryGroups: [], makes: [], partTypes: [], conditions: [], sourceTags: [] };
  }
}

/** Prefetch picker makes during SSR so Make is populated on first paint.
 *  Short timeout: a cold Prisma filter must not stall the whole homepage —
 *  the client picker falls back to its own fetch with a loading state. */
async function getVehicleMakes(): Promise<VehicleMakeOption[]> {
  try {
    const response = await fetch(`${INTERNAL_API_URL}/vehicles/makes`, {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(3_000),
    });
    if (!response.ok) return [];
    const data = await response.json();
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

/** Section opening: numeral + label left, light heading right (Atelier). */
function SectionHead({
  numeral,
  label,
  title,
  id,
  description,
  action,
}: {
  numeral: string;
  label: string;
  title: string;
  id?: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className={`${s.reveal} ${s.goldenReverse} !gap-y-6`}>
      <p className={`${s.label} pt-3`}>
        {numeral} — {label}
      </p>
      <div className="flex min-w-0 flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <h2 id={id} className={s.heading}>
            {title}
          </h2>
          {description && <p className={`${s.body} mt-4`}>{description}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
    </div>
  );
}

/** Where a workshop or trade buyer sends a parts list. There is no trade
 *  account yet, so this is an enquiry to the same support desk. */
const TRADE_ENQUIRY_HREF = `/support?category=GENERAL&subject=${encodeURIComponent("Trade enquiry: parts list")}`;

export default async function Home() {
  const [featured, facets, vehicleMakes, makeNodes] = await Promise.all([
    getFeaturedParts(),
    getFacets(),
    getVehicleMakes(),
    // Vehicle makes that have a landing page, so every link below resolves.
    getTaxonomy({ kind: "make", indexableOnly: true }),
  ]);

  // Largest first. The list used to be the first sixteen brand names in
  // alphabetical order, which opened with stray values such as "1623703186".
  const shopMakes = [...makeNodes]
    .filter((node) => node.productCount > 0)
    .sort((a, b) => b.productCount - a.productCount || a.name.localeCompare(b.name))
    .slice(0, 16);
  // Parts brands: named brands that are not vehicle manufacturers and do not
  // merely repeat one ("GMC ACADIA"), largest first.
  const partsBrands = facets.brands
    .filter(
      (brand) =>
        isMeaningfulBrand(brand.name) &&
        /[a-z]/i.test(brand.name) &&
        !isVehicleMakeName(brand.name) &&
        !brand.name.split(/\s+/).some((word) => isVehicleMakeName(word)),
    )
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 8);

  const feed = featured
    ? [
        ...featured.items.filter((part) => presentable(part) && genuine(part)),
        ...featured.items.filter((part) => presentable(part) && !genuine(part)),
      ].slice(0, 8)
    : [];

  return (
    <div className={s.root}>
      {/* ── Hero: search and vehicle, nothing else ───────── */}
      <section className="relative">
        <div className={`mx-auto max-w-wide gutter ${s.golden} !gap-y-0`}>
          <div className="min-w-0 py-14 sm:py-20 lg:py-28">
            <p className={s.label}>PartsBazar360 · Motor parts marketplace</p>
            <h1 className={`${s.display} mt-6 max-w-[14ch]`}>
              Genuine parts, precisely matched.
            </h1>
            <p className={`${s.lead} mt-7`}>
              Search real inventory by OE number, part name or vehicle. Condition,
              fitment evidence and seller terms are shown before you buy.
            </p>
            <div className="mt-10 max-w-2xl">
              <HeroSearch />
              <p className={`${s.muted} mt-3 text-sm leading-relaxed`}>
                Have a part number? Type it with or without dashes and spaces,
                or paste several separated by commas.
              </p>
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-4">
              <Link href="/luxury" className={s.link}>
                The luxury collection <Arrow className={s.arrow} />
              </Link>
              <EbayStoreLink variant="prominent" className="max-w-full" />
            </div>
          </div>

          <div className="min-w-0 border-t border-stone-300 py-10 lg:border-l lg:border-t-0 lg:py-28 lg:pl-[var(--lx-s2)]">
            <p className={s.label}>Your vehicle</p>
            <h2 className={`${s.heading} mt-4 !text-[clamp(1.6rem,1.2rem+1.2vw,2.2rem)]`}>
              Set it once. See what is listed for it.
            </h2>
            <div className="mt-8">
              <VehiclePicker
                variant="hero"
                initialMakes={vehicleMakes.length > 0 ? vehicleMakes : undefined}
              />
            </div>
          </div>
        </div>

        <div className={`border-y ${s.rule}`} aria-label="Marketplace assurances">
          <dl className="mx-auto grid max-w-wide grid-cols-1 gutter sm:grid-cols-3">
            {[
              ["Fitment, carried through", "Your vehicle follows search, listings, cart and checkout."],
              ["Condition, stated", "New, used, remanufactured, genuine and aftermarket stay distinct."],
              ["Seller terms, visible", "Dispatch, returns and warranty are shown before purchase."],
            ].map(([term, text], index) => (
              <div
                key={term}
                className={`py-6 sm:py-8 ${index > 0 ? `border-t sm:border-l sm:border-t-0 sm:pl-8 ${s.rule}` : "sm:pr-8"}`}
              >
                <dt className={`${s.ink} font-light`}>{term}</dt>
                <dd className={`${s.muted} mt-1 text-sm`}>{text}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* ── The luxury collection: one cinematic moment ──── */}
      <section className={`${s.carbon} grid grid-cols-1 lg:grid-cols-[minmax(0,1.618fr)_minmax(0,1fr)]`}>
        <div className={`${s.cinema} min-h-[60svh] lg:min-h-[40rem]`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- remote seller CDN through our image proxy, as PartImage does */}
          <img
            src={`${IMG_PROXY_BASE}?url=${CINEMA.interior.src}`}
            alt={CINEMA.interior.alt}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className={s.parallax}
          />
        </div>
        <div className={`flex min-w-0 flex-col justify-center gutter ${s.section} lg:px-[var(--lx-s2)] xl:px-[var(--lx-s3)]`}>
          <p className={s.label}>The luxury collection</p>
          <h2 className={`${s.heading} mt-6`}>
            Genuine parts for Bentley, Maserati, Cadillac, Audi and Mini.
          </h2>
          <p className={`${s.muted} mt-6 max-w-[34em] leading-relaxed`}>
            Photographed as they are and held in our Sharjah yard, with our
            specialists on WhatsApp to confirm the fit.
          </p>
          <div className="mt-10">
            <Link href="/luxury" className={s.buttonLine}>
              Enter the collection <Arrow className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* ── I. Vehicle systems: a typographic index ──────── */}
      <section className={`mx-auto max-w-wide gutter ${s.section}`} aria-labelledby="systems-heading">
        <SectionHead
          numeral="I"
          label="By vehicle system"
          title="Shop by system."
          id="systems-heading"
          action={
            <Link href="/search" className={s.link}>
              All categories <Arrow className={s.arrow} />
            </Link>
          }
        />
        {facets.categoryGroups.length ? (
          <ul className={`${s.afterHead} grid grid-cols-1 sm:grid-cols-2 sm:gap-x-10 lg:grid-cols-3`}>
            {facets.categoryGroups.slice(0, 12).map((category, index) => (
              <li key={category.name} className={`border-t ${s.rule}`}>
                <Link
                  href={categoryGroupPath(category.name)}
                  className={`${s.row} group grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-baseline gap-x-3 py-5`}
                >
                  <span className={`${s.label} ${s.rowIndex}`}>{String(index + 1).padStart(2, "0")}</span>
                  <span className={`${s.ink} text-lg font-light`}>{category.name}</span>
                  <span className={`${s.muted} flex items-center gap-3 text-sm tabular-nums`}>
                    {category.count.toLocaleString()}
                    <Arrow className={s.arrow} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className={`${s.body} ${s.afterHead}`}>
            Categories will return when the catalog connection is available. You can still search
            all parts.
          </p>
        )}
      </section>

      {/* ── II. Recently listed ──────────────────────────── */}
      <section className={`border-t ${s.rule}`}>
        <div className={`mx-auto max-w-wide gutter ${s.section}`}>
          <SectionHead
            numeral="II"
            label="Marketplace feed"
            title="Recently listed."
            description="Current inventory from marketplace sellers, genuine parts first."
            action={
              featured && (
                <Link href="/search" className={s.link}>
                  Browse {number.format(featured.total)} parts <Arrow className={s.arrow} />
                </Link>
              )
            }
          />
          {featured === null ? (
            <div className={s.afterHead}>
              <p className={s.body}>The latest listings could not be loaded.</p>
              <Link href="/search" className={`${buttonClasses({ variant: "outline" })} mt-6`}>
                Open the catalog
              </Link>
            </div>
          ) : feed.length ? (
            <div className={`${s.afterHead} grid grid-cols-2 gap-px bg-stone-300 md:grid-cols-3 lg:grid-cols-4`}>
              {feed.map((part) => (
                <ProductCard key={part.id} part={part} />
              ))}
            </div>
          ) : (
            <p className={`${s.body} ${s.afterHead}`}>
              New seller inventory will appear here when listings are published.
            </p>
          )}
        </div>
      </section>

      <div className="mx-auto max-w-wide gutter">
        <RecentlyViewed />
      </div>

      {/* ── III. Vehicle makes, then parts brands ─────────── */}
      {(shopMakes.length > 0 || partsBrands.length > 0) && (
        <section className={`border-t ${s.rule}`} aria-labelledby="makes-heading">
          <div className={`mx-auto max-w-wide gutter ${s.section}`}>
            <SectionHead
              numeral="III"
              label="By vehicle make"
              title="Know the badge? Start there."
              id="makes-heading"
            />
            {shopMakes.length > 0 && (
              <ul className={`${s.afterHead} grid grid-cols-1 sm:grid-cols-2 sm:gap-x-10 lg:grid-cols-4`}>
                {shopMakes.map((make) => (
                  <li key={make.slug} className={`border-t ${s.rule}`}>
                    <Link
                      href={makePath(make.name)}
                      className="group flex min-w-0 items-baseline justify-between gap-3 py-4"
                    >
                      <span className={`${s.ink} min-w-0 break-anywhere font-light underline decoration-transparent underline-offset-4 transition-colors group-hover:decoration-current`}>
                        {make.name}
                      </span>
                      <span className={`${s.muted} shrink-0 text-xs tabular-nums`}>
                        {make.productCount.toLocaleString()}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {partsBrands.length > 0 && (
              <div className="mt-[var(--lx-s2)]">
                <p className={s.label}>By parts brand</p>
                <ul className="mt-4 flex flex-wrap gap-x-8 gap-y-3">
                  {partsBrands.map((brand) => (
                    <li key={brand.name}>
                      <Link
                        href={brandPath(brand.name)}
                        className="group inline-flex items-baseline gap-2"
                      >
                        <span className={`${s.ink} font-light underline decoration-transparent underline-offset-4 transition-colors group-hover:decoration-current`}>
                          {brand.name}
                        </span>
                        <span className={`${s.muted} text-xs tabular-nums`}>
                          {brand.count.toLocaleString()}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      )}

      {/* ── IV. How buying works ─────────────────────────── */}
      <section className={`border-t ${s.rule}`}>
        <div className={`mx-auto max-w-wide gutter ${s.section} ${s.goldenReverse}`}>
          <div className="min-w-0">
            <p className={s.label}>IV — The buying loop</p>
            <h2 className={`${s.heading} mt-6`}>Search once. Carry the fit through checkout.</h2>
          </div>
          <ol className="min-w-0">
            {[
              ["Save a vehicle", "Choose make, model, year and engine. Switch vehicles without losing your search."],
              ["Compare compatible listings", "Filter the catalog, inspect condition and part numbers, then compare seller terms."],
              ["Verify before purchase", "Fitment status follows the item into cart and checkout, including uncertainty warnings."],
              ["Manage each seller order", "Seller shipments stay separate, with support, returns and issue reporting tied to the purchase."],
            ].map(([title, text], index) => (
              <li
                key={title}
                className={`grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-4 border-t py-7 last:border-b ${s.rule}`}
              >
                <span className={`${s.label} pt-1`}>{String(index + 1).padStart(2, "0")}</span>
                <div>
                  <p className={`${s.ink} text-lg font-light`}>{title}</p>
                  <p className={`${s.muted} mt-2 max-w-[38em] leading-relaxed`}>{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ── V. Workshops and trade buyers ─────────────────── */}
      <section className={`border-t ${s.rule}`} aria-labelledby="trade-heading">
        <div className={`mx-auto max-w-wide gutter ${s.section}`}>
          <SectionHead
            numeral="V"
            label="Workshops and trade"
            title="Buying for a workshop? Send us the list."
            id="trade-heading"
            description="Send part numbers, or the vehicle and what it needs, and our team replies with what is in stock. There is no separate trade account yet: you check out the same way as any buyer."
            action={
              <Link href={TRADE_ENQUIRY_HREF} className={s.buttonLine}>
                Send a parts list <Arrow className="h-4 w-4" />
              </Link>
            }
          />
        </div>
      </section>
    </div>
  );
}
