import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { partTypeFromLegacy } from "@repo/catalog-contracts";
import { buttonClasses } from "@repo/ui/button";
import { ResultList } from "@/components/ListingLayout";
import { EnquiryForm } from "@/components/luxury/EnquiryForm";
import { LuxuryClickTracker } from "@/components/luxury/LuxuryClickTracker";
import { WhatsAppGlyph } from "@/components/luxury/WhatsAppGlyph";
import { SearchBox } from "@/components/SearchBox";
import { INTERNAL_API_URL } from "@/lib/api";
import { buyerVisibleOffers } from "@/lib/format";
import {
  COLLECTION_PART_IDS,
  LUXURY_BRANDS,
  LUXURY_PART_CATEGORIES,
  luxurySearchHref,
  luxuryWhatsAppHref,
  type LuxuryBrand,
} from "@/lib/luxury-campaign";
import { photoSrc } from "@/lib/part-photos";
import {
  TAXONOMY_PAGE_SIZE,
  getTaxonomy,
  getTaxonomyListings,
  resolveTaxonomyNode,
  type TaxonomyNode,
} from "@/lib/taxonomy";
import type { Part } from "@/lib/types";

/**
 * /luxury: landing page for paid social campaigns that name luxury brands.
 *
 * noindex: the /vehicles/<make> pages are the indexable versions of the same
 * stock. Counts, prices and listings are live. `?brand=<make-slug>` leads with
 * one make, so each ad group can link to its own.
 */
export const metadata: Metadata = {
  title: "Parts for Bentley, Maserati, Cadillac, Audi & Mini | PartsBazar360",
  description:
    "Parts for Bentley, Maserati, Cadillac, Audi and Mini, held in Sharjah and delivered across the GCC and worldwide.",
  robots: { index: false, follow: true },
  alternates: { canonical: null },
};

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

interface LoadedBrand extends LuxuryBrand {
  name: string;
  total: number;
  /** Curated showcase parts first, then the newest listings with a photo. */
  photos: Part[];
  parts: Part[];
}

/** A seller photo, not the generated SVG spec card hoisted to the front. */
function photoOf(part: Part) {
  return part.imageUrls?.find(
    (url) => url !== part.infographicUrl && !/\.svg(\?|$)/i.test(url),
  );
}

/**
 * Automatic picks (fallback stills, "Recently arrived") are genuine parts
 * only: this page's promise is genuine OEM, and the newest aftermarket
 * listings often carry catalogue diagrams instead of photographs.
 */
function isGenuine(part: Part) {
  const type = partTypeFromLegacy(part.partSource, part.partType);
  return type === "SALVAGE_OEM" || type === "GENUINE_OEM";
}

/**
 * A hand-picked showcase part, or null once it has sold, been removed, or
 * lost its photo — the caller then falls back to the newest listings.
 */
async function getShowcasePart(id: string): Promise<Part | null> {
  try {
    const res = await fetch(`${INTERNAL_API_URL}/search/parts/${id}`, {
      next: { revalidate: 900, tags: [`part:${id}`] },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const part = (await res.json()) as Part;
    if (!photoOf(part) || buyerVisibleOffers(part.offers).length === 0) return null;
    return part;
  } catch {
    return null;
  }
}

async function loadBrand(
  config: LuxuryBrand,
  models: TaxonomyNode[],
): Promise<LoadedBrand | null> {
  const node = await resolveTaxonomyNode("make", config.slug).catch(() => null);
  if (!node) return null;
  // Same request as page 1 of /vehicles/<make>, so Next serves both from
  // one cached fetch and the counts can't disagree.
  const [listings, showcase] = await Promise.all([
    getTaxonomyListings(node, { page: 1, pageSize: TAXONOMY_PAGE_SIZE }).catch(() => null),
    Promise.all(config.showcase.map(getShowcasePart)),
  ]);
  const parts = listings?.items ?? [];
  const curated = showcase.filter((part): part is Part => Boolean(part));
  const curatedIds = new Set(curated.map((part) => part.id));
  const known = new Set(
    models
      .filter((model) =>
        model.parents?.some(
          (parent) =>
            parent.kind === "make" &&
            parent.name.toLowerCase() === node.name.toLowerCase(),
        ),
      )
      .map((model) => model.slug),
  );
  return {
    ...config,
    name: node.name,
    total: listings?.total ?? node.productCount,
    parts,
    photos: [
      ...curated,
      ...parts.filter((part) => photoOf(part) && isGenuine(part) && !curatedIds.has(part.id)),
    ],
    models: config.models.filter((model) => known.has(model.slug)),
  };
}

const number = new Intl.NumberFormat("en-US");

export default async function LuxuryLandingPage({ searchParams }: PageProps) {
  const query = await searchParams;
  const requested = typeof query.brand === "string" ? query.brand.toLowerCase() : "";

  const models = await getTaxonomy({ kind: "model" });
  const loaded = (
    await Promise.all(LUXURY_BRANDS.map((brand) => loadBrand(brand, models)))
  ).filter((brand): brand is LoadedBrand => Boolean(brand && brand.total > 0));

  const featured = loaded.find((brand) => brand.slug === requested);
  const ordered = featured ? [featured, ...loaded.filter((brand) => brand !== featured)] : loaded;
  const primaryNames = ordered.filter((brand) => brand.tier === "primary").map((brand) => brand.name);

  // One make when the ad named one; otherwise the hand-picked parts, then one
  // from each make in turn so no single make fills the page.
  const picks = new Map<string, Part>();
  const add = (part: Part | undefined) => {
    if (part && picks.size < 9) picks.set(part.id, part);
  };
  if (featured) featured.photos.forEach(add);
  else {
    const all = loaded.flatMap((brand) => brand.photos);
    COLLECTION_PART_IDS.forEach((id) => add(all.find((part) => part.id === id)));
    for (let i = 0; i < 6; i++) loaded.forEach((brand) => add(brand.photos[i]));
  }

  const whatsappHref = luxuryWhatsAppHref({ brand: featured?.name });
  const names = primaryNames.length > 1 ? `${primaryNames.slice(0, -1).join(", ")} and ${primaryNames.at(-1)}` : primaryNames[0];

  return (
    <>
      <LuxuryClickTracker />
      <section className="border-b border-slate-200 bg-canvas-raised">
        <div className="mx-auto grid max-w-wide items-center gutter lg:grid-cols-12 lg:gap-6">
          <div className="min-w-0 pb-5 pt-7 lg:col-span-6 lg:py-16">
            <h1 className="text-display-lg">{featured ? `Parts for your ${featured.name}` : names ? `Parts for ${names}` : "Parts for luxury cars"}</h1>
            <p className="mt-3 max-w-[48ch] text-graphite-700 lg:text-lg">Held in Sharjah. Delivered across the GCC and worldwide.</p>
            <div className="mt-5 lg:mt-7" data-lp-click="hero:search"><SearchBox size="hero" /></div>
            <a href={whatsappHref} target="_blank" rel="noopener noreferrer" data-pb-ad="whatsapp" data-lp-click={`hero:whatsapp:${featured?.slug ?? ""}`} className="text-link mt-3 inline-flex min-h-touch items-center gap-2">
              <WhatsAppGlyph className="h-5 w-5 text-[#128c4b]" />Ask on WhatsApp
            </a>
          </div>
          <div className="relative -mx-4 h-44 overflow-hidden sm:-mx-6 sm:h-64 lg:col-span-6 lg:mx-0 lg:h-[27rem]">
            <Image src={photoSrc("hero-headlight-front-1200")} alt="Used Rolls-Royce Cullinan headlamp" fill priority unoptimized sizes="(max-width: 1023px) 100vw, 660px" className="object-cover object-center mix-blend-multiply" />
          </div>
        </div>
      </section>

      <section id="makes" aria-labelledby="makes-title" className="mx-auto max-w-wide lg:scroll-mt-32 gutter pt-10 lg:pt-14">
        <h2 id="makes-title" className="section-title">Choose your car</h2>
        <ul className="panel mt-4 divide-y divide-slate-200">
          {ordered.map((brand) => (
            <li key={brand.slug} className="grid gap-x-8 px-4 py-3 sm:px-5 lg:grid-cols-[16rem_minmax(0,1fr)] lg:items-center">
              <Link href={`/vehicles/${brand.slug}`} data-lp-click={`marque:${brand.slug}`} className="flex min-h-touch items-baseline justify-between gap-3 content-center text-lg font-semibold text-graphite-950 hover:text-brand-700 lg:justify-start">
                {brand.name}<span className="text-sm font-normal tabular-nums text-graphite-600">{number.format(brand.total)} parts</span>
              </Link>
              {brand.models.length > 0 && (
                <ul className="flex flex-wrap gap-x-5">
                  {brand.models.map((model) => (
                    <li key={model.slug}><Link href={`/vehicles/${brand.slug}/${model.slug}`} data-lp-click={`model:${brand.slug}:${model.slug}`} className="text-link inline-flex min-h-touch min-w-6 items-center">{model.label}</Link></li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
        {ordered.length === 0 && <p className="mt-4">These parts aren&apos;t loading right now. <Link href="/search" className="text-link">Browse all parts</Link></p>}
      </section>

      {featured && (
        <section aria-labelledby="kinds" className="mx-auto max-w-wide gutter pt-10 lg:pt-14">
          <h2 id="kinds" className="section-title">Which {featured.name} part?</h2>
          <ul className="mt-2 flex flex-wrap gap-x-6">
            {LUXURY_PART_CATEGORIES.map((kind) => (
              <li key={kind.label}><Link href={luxurySearchHref(featured.name, kind.query)} rel="nofollow" data-lp-click={`category:${featured.slug}:${kind.query}`} className="text-link inline-flex min-h-touch items-center">{kind.label}</Link></li>
            ))}
          </ul>
        </section>
      )}

      {picks.size > 0 && (
        <section aria-labelledby="picks" data-lp-click={`collection:${featured?.slug ?? ""}`} className="mx-auto max-w-wide gutter pt-10 lg:pt-14">
          <div className="mb-4 flex items-baseline justify-between gap-4">
            <h2 id="picks" className="section-title">{featured ? `${featured.name} parts in stock` : "In stock now"}</h2>
            {featured && <Link href={`/vehicles/${featured.slug}`} className="text-link min-h-touch content-center">See all</Link>}
          </div>
          <ResultList items={[...picks.values()]} heading="h3" />
        </section>
      )}

      <section id="enquire" aria-labelledby="enquire-title" className="mx-auto max-w-wide lg:scroll-mt-32 gutter py-10 lg:py-16">
        <div className="panel grid gap-6 p-5 sm:p-8 lg:grid-cols-2 lg:gap-12">
          <div>
            <h2 id="enquire-title" className="section-title">Can&apos;t find your part?</h2>
            <p className="mt-2 max-w-[48ch] text-graphite-700">Not everything we hold is on the site. Tell us what you need and we&apos;ll look in the yard.</p>
            <Link href="/return-policy" className="text-link mt-3 hidden min-h-touch items-center lg:inline-flex">Returns policy</Link>
          </div>
          <EnquiryForm marques={ordered.map((brand) => ({ slug: brand.slug, name: brand.name, models: brand.models.map((model) => model.label) }))} initialSlug={featured?.slug} buttonClass={buttonClasses({ size: "lg" })} />
        </div>
      </section>
    </>
  );
}
