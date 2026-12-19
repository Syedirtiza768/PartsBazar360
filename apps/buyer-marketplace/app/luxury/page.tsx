import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { partTypeFromLegacy, partTypeLabel } from "@repo/catalog-contracts";
import { PartImage } from "@/components/PartImage";
import { Price } from "@/components/Price";
import { Arrow } from "@/components/luxury/Arrow";
import { EnquiryForm } from "@/components/luxury/EnquiryForm";
import { LuxuryClickTracker } from "@/components/luxury/LuxuryClickTracker";
import { MarqueIndex, type MarqueEntry } from "@/components/luxury/MarqueIndex";
import { PartTypeFinder } from "@/components/luxury/PartTypeFinder";
import { WhatsAppGlyph } from "@/components/luxury/WhatsAppGlyph";
import { INTERNAL_API_URL } from "@/lib/api";
import { buyerVisibleOffers, lowestOfferPrice, offerCurrency } from "@/lib/format";
import {
  CINEMA,
  COLLECTION_PART_IDS,
  HERO_PART_ID,
  LUXURY_BRANDS,
  SAVING_FACT,
  WHATSAPP_DISPLAY,
  captionTitle,
  largePhoto,
  luxuryWhatsAppHref,
  type LuxuryBrand,
} from "@/lib/luxury-campaign";
import { partHref } from "@/lib/seo";
import {
  TAXONOMY_PAGE_SIZE,
  getTaxonomy,
  getTaxonomyListings,
  resolveTaxonomyNode,
  type TaxonomyNode,
} from "@/lib/taxonomy";
import type { Part } from "@/lib/types";
import s from "@/components/atelier/atelier.module.css";

/**
 * /luxury — landing page for the TikTok luxury-brands campaign.
 *
 * "Atelier" design system: docs/brand/luxury-landing-design-system.md.
 * Paid-traffic page: noindex (the /vehicles/<make> pages are the indexable
 * versions of the same inventory). Every count, price and product photo is
 * live catalog data; the two full-bleed photographs are cars in our yard.
 * `?brand=<make-slug>` leads with that marque throughout, so each ad group
 * can deep-link its own brand.
 */
export const metadata: Metadata = {
  title: "Genuine Parts for Bentley, Maserati, Cadillac, Audi & Mini | PartsBazar360",
  description:
    "Genuine OEM parts for Bentley, Maserati, Cadillac, Audi and Mini. Photographed as they are, held in Sharjah, delivered across the GCC and worldwide. Enquire on WhatsApp.",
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

const IMG_PROXY_BASE = process.env.NEXT_PUBLIC_IMG_PROXY_BASE || "/img-proxy/";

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
  const node = await resolveTaxonomyNode("make", config.slug);
  if (!node) return null;
  // Same request as page 1 of /vehicles/<make>, so Next serves both from
  // one cached fetch and the counts can't disagree.
  const [listings, showcase] = await Promise.all([
    getTaxonomyListings(node, { page: 1, pageSize: TAXONOMY_PAGE_SIZE }),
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

type Placed = { part: Part; brand: LoadedBrand };

export default async function LuxuryLandingPage({ searchParams }: PageProps) {
  const query = await searchParams;
  const requested = typeof query.brand === "string" ? query.brand.toLowerCase() : "";

  const models = await getTaxonomy({ kind: "model" });
  const loaded = (
    await Promise.all(LUXURY_BRANDS.map((brand) => loadBrand(brand, models)))
  ).filter((brand): brand is LoadedBrand => Boolean(brand && brand.total > 0));

  const featured = loaded.find((brand) => brand.slug === requested);
  const ordered = featured
    ? [featured, ...loaded.filter((brand) => brand !== featured)]
    : loaded;
  const primary = ordered.filter((brand) => brand.tier === "primary" || brand === featured);
  const totalParts = loaded.reduce((sum, brand) => sum + brand.total, 0);
  const primaryNames = primary.map((brand) => brand.name);

  const find = (id: string): Placed | undefined => {
    for (const brand of loaded) {
      const part = brand.photos.find((candidate) => candidate.id === id);
      if (part) return { part, brand };
    }
    return undefined;
  };

  // Hero still: the featured marque's best photo, else the Bentley dash.
  const firstOf = (brand: LoadedBrand | undefined): Placed | undefined =>
    brand?.photos[0] ? { part: brand.photos[0], brand } : undefined;
  const hero = featured ? firstOf(featured) : (find(HERO_PART_ID) ?? firstOf(primary[0]));
  const used = new Set<string>(hero ? [hero.part.id] : []);

  // Marque index: each marque's lead still, never repeating the hero.
  const marques: MarqueEntry[] = ordered.map((brand) => {
    const lead = brand.photos.find((part) => !used.has(part.id));
    const src = lead ? largePhoto(photoOf(lead)) : undefined;
    if (lead) used.add(lead.id);
    return {
      slug: brand.slug,
      name: brand.name,
      total: brand.total,
      tagline: brand.tagline,
      models: brand.models,
      lead:
        lead && src
          ? { src, alt: lead.title, caption: captionTitle(lead.title, brand.name) }
          : undefined,
    };
  });

  // The collection: five objects, the first shown large.
  const collection: Placed[] = [];
  const place = (item: Placed | undefined) => {
    if (!item || used.has(item.part.id) || collection.length >= 5) return;
    used.add(item.part.id);
    collection.push(item);
  };
  if (featured) {
    for (const part of featured.photos) place({ part, brand: featured });
  } else {
    for (const id of COLLECTION_PART_IDS) place(find(id));
  }
  for (let i = 0; collection.length < 5 && i < 8; i++) {
    for (const brand of primary) {
      const part = brand.photos[i];
      if (part) place({ part, brand });
    }
  }

  // "Further pieces": the hand-picked photos not used above, round-robin
  // across marques. The newest listings are not reliable enough here (seller
  // watermarks, catalogue diagrams); the featured marque tops up with them.
  const unused = (brand: LoadedBrand, curatedOnly: boolean) =>
    brand.photos.filter(
      (part) => !used.has(part.id) && (!curatedOnly || brand.showcase.includes(part.id)),
    );
  const arrivals: Placed[] = [];
  if (featured) {
    for (const part of unused(featured, false).slice(0, 8)) arrivals.push({ part, brand: featured });
  } else {
    const pools = ordered.map((brand) => ({ brand, parts: unused(brand, true) }));
    for (let i = 0; arrivals.length < 12 && i < 4; i++) {
      for (const { brand, parts } of pools) {
        const part = parts[i];
        if (part && arrivals.length < 12) arrivals.push({ part, brand });
      }
    }
  }

  const whatsappHref = luxuryWhatsAppHref({ brand: featured?.name });
  const heroName = featured?.name;
  const marqueList =
    primaryNames.length > 1
      ? `${primaryNames.slice(0, -1).join(", ")} and ${primaryNames.at(-1)}`
      : primaryNames.join("");

  return (
    <div className={s.root}>
      <LuxuryClickTracker />

      {/* ── Hero: a showroom, not a banner ─────────────────── */}
      <section className="relative">
        <div className={`mx-auto max-w-wide gutter lg:min-h-[calc(100svh-9rem)] ${s.goldenReverse} !gap-y-0`}>
          <div className="flex min-w-0 flex-col justify-center py-14 sm:py-20 lg:py-24">
            <p className={s.label}>
              {heroName ? `${heroName} · Genuine parts` : "Genuine parts · Distinguished marques"}
            </p>
            <h1 className={`${s.display} mt-6`}>
              {heroName ? `Original parts for your ${heroName}.` : "Original parts for exceptional cars."}
            </h1>
            <p className={`${s.lead} mt-7`}>
              Genuine manufacturer parts for {marqueList}. Photographed as they
              are, held in Sharjah, delivered across the GCC and beyond.
            </p>

            <Form action="/search" className="mt-10 max-w-md">
              <label htmlFor="lx-hero-search" className={s.label}>
                Search by part or OE number
              </label>
              <div className="mt-1 flex items-end gap-4">
                <input
                  id="lx-hero-search"
                  name="q"
                  required
                  placeholder={heroName ? `${heroName} headlight, or an OE number` : "Headlight, steering wheel, or an OE number"}
                  autoComplete="off"
                  className={s.field}
                />
                <button
                  type="submit"
                  data-lp-click="hero:search"
                  className={`${s.button} shrink-0 px-5`}
                  aria-label="Search"
                >
                  <Arrow className="h-5 w-5" />
                </button>
              </div>
            </Form>

            <div className="mt-9 flex flex-wrap items-center gap-x-9 gap-y-3">
              <a href="#marques" data-lp-click="hero:marques" className={s.link}>
                Browse by marque <Arrow down className={s.arrow} />
              </a>
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                data-pb-ad="whatsapp"
                data-lp-click={`hero:whatsapp:${featured?.slug ?? ""}`}
                className={s.link}
              >
                <WhatsAppGlyph className="h-4 w-4 text-[#1f9d55]" />
                Speak to a specialist
              </a>
            </div>
          </div>

          {hero && (
            <figure className="relative -mx-4 min-w-0 sm:-mx-6 lg:mx-0 lg:-mr-6">
              <Link
                href={partHref(hero.part)}
                data-lp-click={`hero:part:${hero.brand.slug}`}
                className="block h-full"
              >
                <div className={`${s.still} relative aspect-square sm:aspect-[1.618/1] lg:aspect-auto lg:h-full`}>
                  <PartImage
                    src={largePhoto(photoOf(hero.part))}
                    alt={hero.part.title}
                    priority
                    imageSize={1600}
                    className="p-8 sm:p-14 lg:p-20"
                  />
                </div>
              </Link>
              <figcaption className={`${s.label} pointer-events-none absolute bottom-0 left-0 px-6 pb-6 sm:px-10 sm:pb-8`}>
                {hero.brand.name} · {captionTitle(hero.part.title, hero.brand.name)}
              </figcaption>
            </figure>
          )}
        </div>

        {/* Three quiet facts instead of a promotional banner. */}
        <div className={`border-y ${s.rule}`}>
          <dl className="mx-auto grid max-w-wide gutter sm:grid-cols-3">
            {[
              { value: number.format(totalParts), label: "genuine parts in stock today" },
              { value: SAVING_FACT.value, label: SAVING_FACT.label },
              { value: "GCC", label: "and worldwide delivery from Sharjah" },
            ].map((fact, index) => (
              <div
                key={fact.label}
                className={`flex items-baseline gap-4 py-6 sm:py-8 ${index > 0 ? `border-t sm:border-l sm:border-t-0 sm:pl-8 ${s.rule}` : ""}`}
              >
                <dt className={s.figure}>{fact.value}</dt>
                <dd className={`${s.muted} text-sm`}>{fact.label}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* ── I. Marques: a typographic index ──────────────── */}
      <section id="marques" className="scroll-mt-24">
        <div className={`mx-auto max-w-wide gutter ${s.section}`}>
          <SectionHead
            numeral="I"
            label="The marques"
            title="Choose your marque."
            body="Live stock for each, by model. Every listing names the vehicles it fits and shows the part itself."
          />
          <div className={s.afterHead}>
            <MarqueIndex marques={marques} initialSlug={featured?.slug} />
          </div>
        </div>
      </section>

      {/* ── II. The collection: parts as engineered objects ─ */}
      {collection.length > 0 && (
        <section className={`border-t ${s.rule}`}>
          <div className={`mx-auto max-w-wide gutter ${s.section}`}>
            <SectionHead
              numeral="II"
              label="The collection"
              title={featured ? `Selected for ${featured.name}.` : "Selected from current stock."}
              body="Pieces chosen from this week's stock. Each photograph is the actual item you will receive."
            />
            <div className={`${s.afterHead} grid grid-cols-1 gap-x-10 gap-y-16 lg:grid-cols-12`}>
              {collection.map((item, index) => (
                <PartFigure
                  key={item.part.id}
                  item={item}
                  large={index === 0}
                  className={
                    [
                      "lg:col-span-7",
                      "lg:col-span-5 lg:mt-40",
                      "lg:col-span-4",
                      "lg:col-span-4 lg:mt-20",
                      "lg:col-span-4",
                    ][index]
                  }
                />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ── III. Authenticity: the one dark chapter ──────── */}
      <section className={`${s.carbon} grid grid-cols-1 lg:grid-cols-[minmax(0,1.618fr)_minmax(0,1fr)]`}>
        <div className={`${s.cinema} min-h-[70svh] lg:min-h-[48rem]`}>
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
          <p className={s.label}>III — Condition &amp; authenticity</p>
          <h2 className={`${s.heading} mt-6`}>Genuine, documented, honestly described.</h2>
          <dl className="mt-12">
            {[
              {
                term: "Genuine OEM",
                text: "Made by the manufacturer for the vehicle, and removed from one. The OE part number is on the listing so you can match it to your own.",
              },
              {
                term: "Condition, shown",
                text: "Each listing states whether a part is used genuine, new genuine or aftermarket, and shows photographs of the actual item.",
              },
              {
                term: "Fitment, checked",
                text: "Compatible models are listed on every part. Send us your VIN and we will confirm the fit before you order.",
              },
            ].map((item, index) => (
              <div key={item.term} className={`grid grid-cols-[2.5rem_1fr] gap-x-4 border-t py-7 ${s.rule}`}>
                <span className={`${s.label} pt-1`}>{String(index + 1).padStart(2, "0")}</span>
                <div>
                  <dt className={`${s.ink} text-lg font-light`}>{item.term}</dt>
                  <dd className={`${s.muted} mt-2 max-w-[34em] leading-relaxed`}>{item.text}</dd>
                </div>
              </div>
            ))}
          </dl>
          <div className="mt-10">
            <Link href="/return-policy" className={s.link}>
              Returns policy <Arrow className={s.arrow} />
            </Link>
          </div>
        </div>
      </section>

      {/* ── IV. Find a part ──────────────────────────────── */}
      <section id="find" className="scroll-mt-24">
        <div className={`mx-auto max-w-wide gutter ${s.section}`}>
          <SectionHead numeral="IV" label="Find a part" title="From headlights to gearboxes." />
          <div className={s.afterHead}>
            <PartTypeFinder
              marques={ordered.map((brand) => ({ slug: brand.slug, name: brand.name }))}
              initialSlug={featured?.slug}
            />
          </div>
        </div>
      </section>

      {/* ── V. Further pieces ────────────────────────────── */}
      {arrivals.length > 0 && (
        <section className={`border-t ${s.rule}`}>
          <div className="mx-auto flex max-w-wide flex-wrap items-end justify-between gap-6 gutter pb-[var(--lx-s2)] pt-[var(--lx-section)]">
            <div>
              <p className={s.label}>V — From the collection</p>
              <h2 className={`${s.heading} mt-5`}>
                {featured ? `More for ${featured.name}.` : "Further pieces."}
              </h2>
            </div>
            <Link
              href={featured ? `/vehicles/${featured.slug}` : "#marques"}
              data-lp-click={`arrivals:all:${featured?.slug ?? ""}`}
              className={s.link}
            >
              {featured ? `All ${number.format(featured.total)} ${featured.name} parts` : "All marques"}
              <Arrow className={s.arrow} />
            </Link>
          </div>
          <div className="mx-auto max-w-wide">
            <div className="no-scrollbar flex snap-x scroll-px-4 gap-[var(--lx-s1)] overflow-x-auto gutter pb-[var(--lx-section)] sm:scroll-px-6">
              {arrivals.map((item) => (
                <PartFigure
                  key={item.part.id}
                  item={item}
                  compact
                  className="w-[68vw] max-w-[19rem] shrink-0 snap-start sm:w-72"
                />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ── VI. Enquiry, over the yard at sunset ─────────── */}
      <section id="enquire" className={`${s.cinema} ${s.onImage} scroll-mt-24`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- remote seller CDN through our image proxy, as PartImage does */}
        <img
          src={`${IMG_PROXY_BASE}?url=${CINEMA.yard.src}`}
          alt={CINEMA.yard.alt}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className={s.parallax}
        />
        <div className={s.scrim} />
        <div className={`relative mx-auto max-w-wide gutter ${s.section} ${s.goldenReverse}`}>
          <div className="min-w-0">
            <p className={s.label}>VI — Bespoke sourcing</p>
            <h2 className={`${s.heading} mt-6`}>Not listed? It may already be here.</h2>
            <p className="mt-6 max-w-[30em] leading-relaxed">
              Not every part we hold in Sharjah is listed online. Tell us what
              you need: our team will check the yard, photograph it and send
              you a price.
            </p>
            <p className={`${s.label} mt-10`}>Or call / WhatsApp</p>
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              data-pb-ad="whatsapp"
              data-lp-click="enquire:number"
              className="mt-2 inline-block text-2xl font-light tracking-wide text-[#f3f1ec] underline decoration-transparent underline-offset-8 transition-colors hover:decoration-current"
            >
              {WHATSAPP_DISPLAY}
            </a>
          </div>
          <div className="min-w-0">
            <EnquiryForm
              marques={ordered.map((brand) => ({
                slug: brand.slug,
                name: brand.name,
                models: brand.models.map((model) => model.label),
              }))}
              initialSlug={featured?.slug}
            />
          </div>
        </div>
      </section>

      {/* ── Service: plain facts, no icons ───────────────── */}
      <section>
        <dl className={`mx-auto grid max-w-wide grid-cols-1 gutter sm:grid-cols-2 lg:grid-cols-4 ${s.section}`}>
          {[
            {
              term: "Delivery",
              text: "Dispatched from Sharjah. Shipping to your country is priced at checkout.",
              href: "/shipping-policy",
              cta: "Shipping policy",
            },
            {
              term: "Payment",
              text: "Pay by card, or split eligible orders into four with Tamara.",
            },
            {
              term: "Returns",
              text: "Know where you stand before you buy. Our policy is published in full.",
              href: "/return-policy",
              cta: "Returns policy",
            },
            {
              term: "Assistance",
              text: "Our parts specialists answer on WhatsApp, with photographs on request.",
              href: whatsappHref,
              cta: "Message us",
              whatsapp: true,
            },
          ].map((item, index) => (
            <div
              key={item.term}
              className={`border-t py-8 sm:pr-8 ${index > 0 ? "lg:border-l lg:pl-8" : ""} ${s.rule}`}
            >
              <dt className={s.label}>{item.term}</dt>
              <dd className="mt-3 max-w-[26em] leading-relaxed">{item.text}</dd>
              {item.href && (
                <dd className="mt-4">
                  {item.whatsapp ? (
                    <a
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-pb-ad="whatsapp"
                      data-lp-click="service:whatsapp"
                      className={s.link}
                    >
                      {item.cta} <Arrow className={s.arrow} />
                    </a>
                  ) : (
                    <Link href={item.href} className={s.link}>
                      {item.cta} <Arrow className={s.arrow} />
                    </Link>
                  )}
                </dd>
              )}
            </div>
          ))}
        </dl>
      </section>

      {/* Mobile action bar: two quiet actions, no colour blocks. */}
      <div className="h-16 lg:hidden" aria-hidden="true" />
      <div
        className={`fixed inset-x-0 bottom-0 z-sticky grid grid-cols-2 border-t pb-safe-b lg:hidden ${s.rule}`}
        style={{ background: "rgb(243 241 236 / 0.96)", backdropFilter: "blur(8px)" }}
      >
        <a href="#marques" data-lp-click="sticky:shop" className={`${s.link} justify-center py-4 after:hidden`}>
          Shop parts
        </a>
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          data-pb-ad="whatsapp"
          data-lp-click="sticky:whatsapp"
          className={`${s.link} justify-center border-l py-4 after:hidden ${s.rule}`}
        >
          <WhatsAppGlyph className="h-4 w-4 text-[#1f9d55]" />
          WhatsApp
        </a>
      </div>
    </div>
  );
}

/** Section opening: roman numeral + label on the left, heading on the right. */
function SectionHead({
  numeral,
  label,
  title,
  body,
}: {
  numeral: string;
  label: string;
  title: string;
  body?: string;
}) {
  return (
    <div className={`${s.reveal} ${s.goldenReverse} !gap-y-6`}>
      <p className={`${s.label} pt-3`}>
        {numeral} — {label}
      </p>
      <div className="min-w-0">
        <h2 className={s.heading}>{title}</h2>
        {body && <p className={`${s.body} mt-5`}>{body}</p>}
      </div>
    </div>
  );
}

/** A part presented as an object: still, caption, condition, price. */
function PartFigure({
  item,
  large = false,
  compact = false,
  className = "",
}: {
  item: Placed;
  large?: boolean;
  compact?: boolean;
  className?: string;
}) {
  const { part, brand } = item;
  const offers = buyerVisibleOffers(part.offers);
  const price = lowestOfferPrice(offers);
  const currency = offerCurrency(offers);
  const type = partTypeLabel(partTypeFromLegacy(part.partSource, part.partType));
  const oe = part.oeNumbers?.[0] ?? part.manufacturerPartNumber;
  const src = compact ? photoOf(part) : largePhoto(photoOf(part));

  return (
    <figure className={`${s.reveal} ${className}`}>
      <Link
        href={partHref(part)}
        data-lp-click={`${compact ? "arrival" : "collection"}:${brand.slug}:${part.id}`}
        className="group block"
      >
        <div
          className={`${s.still} relative ${large ? "aspect-[5/4]" : compact ? "aspect-square" : "aspect-[4/5]"}`}
        >
          <PartImage
            src={src}
            alt={part.title}
            imageSize={compact ? 500 : 1600}
            className={large ? "p-10 sm:p-16" : compact ? "p-5" : "p-8 sm:p-10"}
          />
        </div>
        <figcaption className="mt-5 grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-6">
          <span className={s.label}>{brand.name}</span>
          <span className="[&_.price]:font-light [&_.price]:text-[color:var(--lx-ink)]">
            {price !== null && price !== undefined && (
              <Price amount={price} currency={currency} size={large ? "md" : "sm"} from={offers.length > 1} />
            )}
          </span>
          <span
            className={`${s.ink} col-span-2 mt-2 font-light leading-snug underline decoration-transparent underline-offset-4 transition-colors group-hover:decoration-current ${large ? "text-xl sm:text-2xl" : "text-[1.0625rem]"}`}
          >
            {captionTitle(part.title, brand.name)}
          </span>
          <span className={`${s.muted} col-span-2 mt-2 text-sm`}>
            {type}
            {oe ? ` · OE ${oe}` : ""}
          </span>
        </figcaption>
      </Link>
    </figure>
  );
}
