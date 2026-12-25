import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  absoluteUrl,
  brandPath,
  categoryGroupPath,
  isMeaningfulBrand,
  isVehicleMakeName,
  makePath,
} from "@repo/catalog-contracts";
import { buttonClasses } from "@repo/ui/button";
import { ChevronRightIcon, GridIcon } from "@repo/ui/icons";
import { ContinueTask } from "@/components/home/ContinueTask";
import { HomeSearch } from "@/components/home/HomeSearch";
import { WhatsAppGlyph } from "@/components/luxury/WhatsAppGlyph";
import { ProductCard } from "@/components/ProductCard";
import { RecentlyViewed } from "@/components/RecentlyViewed";
import type { VehicleMakeOption } from "@/components/VehiclePicker";
import { INTERNAL_API_URL } from "@/lib/api";
import { WHATSAPP_NUMBER } from "@/lib/luxury-campaign";
import { CATEGORY_PHOTOS, photoSrc } from "@/lib/part-photos";
import { describeOffer, publicLabel, readsAsEnglish } from "@/lib/part-view";
import { getTaxonomy } from "@/lib/taxonomy";
import type { BrowseResponse, FacetsResponse, Part } from "@/lib/types";

// Dynamic, so builds do not need a live API; the data itself is cached.
import { numberLocale, translator, type MessageKey } from "@/lib/i18n";
import { groupLabel } from "@/lib/i18n/groups";
import { getLang } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: { canonical: absoluteUrl("/") },
};


async function read<T>(path: string, revalidate: number, timeout = 8_000): Promise<T | null> {
  try {
    const response = await fetch(`${INTERNAL_API_URL}${path}`, {
      next: { revalidate },
      signal: AbortSignal.timeout(timeout),
    });
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    return null;
  }
}

/** A listing fit for the front page: a photo, an English name we can stand behind, no contradiction. */
function presentable(part: Part) {
  const photo = part.imageUrls?.[0];
  const offer = part.offers?.[0];
  return Boolean(photo && !/\.svg(\?|$)/i.test(photo) && offer && readsAsEnglish(part) && !describeOffer(part, offer).conflict);
}

const CONDITION_PATHS: Array<{ query: string; name: MessageKey; text: MessageKey }> = [
  { query: "condition=USED", name: "home.usedName", text: "home.usedText" },
  { query: "condition=NEW&partType=GENUINE_OEM", name: "home.genuineName", text: "home.genuineText" },
  { query: "condition=NEW&partType=AFTERMARKET", name: "home.aftermarketName", text: "home.aftermarketText" },
];

export default async function Home() {
  const lang = await getLang();
  const t = translator(lang);
  const count = new Intl.NumberFormat(numberLocale(lang));
  const [recent, facets, vehicleMakes, makeNodes, ...conditionCounts] = await Promise.all([
    read<BrowseResponse>("/search/parts?sort=newest&limit=24", 60),
    read<FacetsResponse>("/search/facets", 300),
    // Short timeout: the picker loads its own list if this one is slow.
    read<VehicleMakeOption[]>("/vehicles/makes", 300, 3_000),
    getTaxonomy({ kind: "make", indexableOnly: true }),
    ...CONDITION_PATHS.map((path) => read<{ total: number }>(`/search/parts?${path.query}&countOnly=true`, 300)),
  ]);

  const groups = (facets?.categoryGroups ?? []).filter((group) => publicLabel(group.name) && group.count >= 50);
  const withPhoto = groups.filter((group) => CATEGORY_PHOTOS[group.name]).sort((a, b) => b.count - a.count).slice(0, 8);
  const others = groups.filter((group) => !withPhoto.includes(group)).sort((a, b) => b.count - a.count);
  const paths = CONDITION_PATHS.map((path, index) => ({ ...path, total: conditionCounts[index]?.total ?? null }))
    .filter((path) => path.total !== 0);
  const feed = (recent?.items ?? []).filter(presentable).slice(0, 8);
  const makes = [...makeNodes]
    .filter((node) => node.productCount > 0)
    .sort((a, b) => b.productCount - a.productCount || a.name.localeCompare(b.name))
    .slice(0, 16);
  const brands = (facets?.brands ?? [])
    .filter(({ name }) =>
      isMeaningfulBrand(name) && /[a-z]/i.test(name) && !isVehicleMakeName(name) &&
      !name.split(/\s+/).some((word) => isVehicleMakeName(word)))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 8);

  return (
    <>
      <section className="border-b border-slate-200 bg-canvas-raised">
        <div className="mx-auto grid max-w-wide items-center gutter lg:grid-cols-12 lg:gap-6">
          <div className="min-w-0 pb-3 pt-5 sm:pb-6 sm:pt-7 lg:col-span-6 lg:py-16">
            <h1 className="text-display-lg">{t("home.title")}</h1>
            <p className="mt-2 max-w-[46ch] text-graphite-700 lg:mt-3 lg:text-lg">
              {t("home.lead")}
            </p>
            <div className="mt-4 lg:mt-7">
              <HomeSearch makes={vehicleMakes?.length ? vehicleMakes : undefined} />
            </div>
          </div>
          {/* The connector side: the side a buyer compares with the old part.
              Desktop only, and phones do not download it: there the search,
              the vehicle and the categories fill the first screen. */}
          <picture className="relative hidden h-[29rem] overflow-hidden lg:col-span-6 lg:block">
            <source media="(min-width: 1024px)" srcSet={photoSrc("hero-headlight-1200")} />
            <img
              src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=="
              alt={t("home.heroAlt")}
              fetchPriority="high"
              className="absolute inset-0 h-full w-full object-cover object-center mix-blend-multiply"
            />
          </picture>
        </div>
      </section>

      <ContinueTask />

      <section aria-labelledby="by-part" className="mx-auto max-w-wide gutter pt-5 sm:pt-10 lg:pt-16">
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="by-part" className="section-title">{t("common.browseByPart")}</h2>
          <Link href="/search" className="text-link min-h-touch content-center">{t("common.allParts")}</Link>
        </div>
        {withPhoto.length ? (
          <>
            <ul className="mt-2 grid grid-cols-3 gap-2 sm:mt-3 sm:gap-4 md:grid-cols-4 lg:gap-6">
              {withPhoto.map((group) => (
                <li key={group.name}>
                  <Link href={categoryGroupPath(group.name)} className="group flex h-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition-colors hover:border-slate-400">
                    <span className="relative block aspect-[4/3] bg-canvas-raised">
                      <Image src={photoSrc(CATEGORY_PHOTOS[group.name]!)} alt="" fill unoptimized sizes="(max-width: 767px) 50vw, 25vw" className="object-contain p-2 mix-blend-multiply sm:p-3" />
                    </span>
                    <span className="flex flex-1 flex-wrap items-baseline justify-between gap-x-2 px-2 py-2 max-sm:justify-center max-sm:text-center sm:px-4 sm:py-3">
                      <span className="font-semibold text-graphite-950 group-hover:text-brand-700 max-sm:text-sm">{groupLabel(t, group.name)}</span>
                      <span className="hidden text-sm tabular-nums text-graphite-600 sm:inline">{count.format(group.count)}</span>
                    </span>
                  </Link>
                </li>
              ))}
              {/* The ninth tile, where the tiles are three across. */}
              <li className="md:hidden">
                <Link href="/search" className="flex h-full flex-col items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white p-2 text-sm font-semibold text-graphite-950 hover:border-slate-400">
                  <GridIcon className="h-7 w-7 text-brand-600" />{t("common.allParts")}
                </Link>
              </li>
            </ul>
            {others.length > 0 && (
              <ul className="mt-4 flex flex-wrap gap-x-6">
                {others.map((group) => (
                  <li key={group.name}>
                    <Link href={categoryGroupPath(group.name)} className="text-link inline-flex min-h-touch items-center gap-1.5">
                      {groupLabel(t, group.name)}<span className="text-sm font-normal tabular-nums text-graphite-600">{count.format(group.count)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <p className="mt-3 text-graphite-700">{t("home.categoriesDown")}</p>
        )}
      </section>

      <section aria-labelledby="by-condition" className="mx-auto max-w-wide gutter pt-10 lg:pt-16">
        <h2 id="by-condition" className="section-title">{t("home.newOrUsed")}</h2>
        <ul className="panel mt-4 grid divide-y divide-slate-200 lg:grid-cols-3 lg:divide-x lg:divide-y-0 rtl:lg:divide-x-reverse">
          {paths.map((path) => (
            <li key={path.query}>
              <Link href={`/search?${path.query}`} rel="nofollow" className="group flex h-full items-center gap-4 p-4 sm:p-5">
                <span className="min-w-0 flex-1">
                  <span className="font-semibold text-graphite-950 group-hover:text-brand-700">{t(path.name)}</span>
                  {path.total !== null && <span className="ms-2 text-sm tabular-nums text-graphite-600">{count.format(path.total)}</span>}
                  <span className="mt-0.5 block text-sm text-graphite-600">{t(path.text)}</span>
                </span>
                <ChevronRightIcon className="h-4 w-4 shrink-0 text-graphite-600 rtl:rotate-180" />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="new-in" className="mx-auto max-w-wide gutter pt-10 lg:pt-16">
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="new-in" className="section-title">{t("home.justAdded")}</h2>
          <Link href="/search?sort=newest" rel="nofollow" className="text-link min-h-touch content-center">{t("home.seeMore")}</Link>
        </div>
        {feed.length ? (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 lg:gap-6">
            {feed.map((part, index) => (
              <li key={part.id} className={index > 3 ? "hidden sm:block" : undefined}>
                <ProductCard part={part} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-graphite-700">{t("home.feedDown")} <Link href="/search" className="text-link">{t("home.openAll")}</Link></p>
        )}
      </section>

      <div className="mx-auto max-w-wide gutter pt-10 empty:hidden lg:pt-16"><RecentlyViewed /></div>

      <section aria-labelledby="help" className="mx-auto max-w-wide gutter pt-10 lg:pt-16">
        <div className="grid overflow-hidden rounded-xl border border-slate-200 bg-white md:grid-cols-2 md:divide-x md:divide-slate-200 rtl:md:divide-x-reverse">
          <div className="p-5 sm:p-8">
            <h2 id="help" className="section-title">{t("home.cantName")}</h2>
            <p className="mt-2 max-w-[48ch] text-graphite-700">{t("home.cantNameText")}</p>
            <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2">
              <a href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(t("home.whatsappHello"))}`} target="_blank" rel="noopener noreferrer" data-pb-ad="whatsapp" className={buttonClasses({ variant: "outline" })}>
                <WhatsAppGlyph className="h-5 w-5 text-[#128c4b]" />{t("home.sendPhoto")}
              </a>
              <Link href="/support?category=FITMENT" className="text-link inline-flex min-h-touch items-center">{t("home.writeInstead")}</Link>
            </div>
          </div>
          <div className="border-t border-slate-200 p-5 sm:p-8 md:border-t-0">
            <h2 className="section-title">{t("home.workshopTitle")}</h2>
            <p className="mt-2 max-w-[48ch] text-graphite-700">{t("home.workshopText")}</p>
            <Link href="/support/parts-list" className={`${buttonClasses({ variant: "outline" })} mt-5`}>{t("home.sendList")}</Link>
            <p className="mt-3"><Link href="/account/trade" className="text-link inline-flex min-h-touch items-center">{t("home.openTrade")}</Link></p>
          </div>
        </div>
      </section>

      {(makes.length > 0 || brands.length > 0) && (
        <section aria-labelledby="by-make" className="mx-auto max-w-wide gutter py-10 lg:py-16">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="by-make" className="section-title">{t("home.byMake")}</h2>
            <Link href="/vehicles" className="text-link min-h-touch content-center">{t("home.allMakes")}</Link>
          </div>
          <ul className="mt-2 grid grid-cols-2 gap-x-6 sm:grid-cols-3 lg:grid-cols-4">
            {makes.map((make) => (
              <li key={make.slug}>
                <Link href={makePath(make.name)} className="flex min-h-touch items-center justify-between gap-3 border-b border-slate-200 text-graphite-800 hover:text-brand-700">
                  <span className="break-anywhere">{make.name}</span>
                  <span className="text-sm tabular-nums text-graphite-600">{count.format(make.productCount)}</span>
                </Link>
              </li>
            ))}
          </ul>
          {brands.length > 0 && (
            <>
              <h3 className="mt-8 font-semibold">{t("home.brands")}</h3>
              <ul className="flex flex-wrap gap-x-6">
                {brands.map((brand) => (
                  <li key={brand.name}><Link href={brandPath(brand.name)} className="text-link inline-flex min-h-touch items-center">{brand.name}</Link></li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </>
  );
}
