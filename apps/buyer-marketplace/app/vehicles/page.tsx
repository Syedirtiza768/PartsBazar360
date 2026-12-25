import type { Metadata } from "next";
import Link from "next/link";
import { absoluteUrl, makePath, modelPath, titleCase } from "@repo/catalog-contracts";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { numberLocale, translator } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { getMarques, modelsOfMake } from "@/lib/marque";
import { getTaxonomy } from "@/lib/taxonomy";

/**
 * Every make we hold parts for — /vehicles.
 *
 * The ten fullest makes each show their fullest models, so a buyer who knows
 * the car reaches its page in two taps. The rest follow as a plain list.
 * Counts are live listings; the list comes from the fitment records, so a
 * make is here exactly when parts are recorded against it.
 */
// Dynamic, so a build needs no live API; the lists themselves are cached.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Car parts by make and model | PartsBazar360",
  description: "Browse new and used car parts by vehicle make and model: Audi, BMW, Volkswagen, Mercedes-Benz, Jaguar, Bentley and more.",
  alternates: { canonical: absoluteUrl("/vehicles/") },
};

const FEATURED = 10;
const MODELS_EACH = 6;

export default async function VehiclesPage() {
  const [makes, models] = await Promise.all([
    getMarques(),
    getTaxonomy({ kind: "model", indexableOnly: true }),
  ]);
  const listed = makes.filter((make) => make.indexable);
  const featured = listed.slice(0, FEATURED);
  const rest = listed.slice(FEATURED).sort((a, b) => a.name.localeCompare(b.name));
  const lang = await getLang();
  const t = translator(lang);
  // "en-US" in English, as before; Western digits in Arabic.
  const count = new Intl.NumberFormat(numberLocale(lang));

  return (
    <div className="mx-auto max-w-wide gutter pb-16 pt-0 sm:pt-2 lg:pt-4">
      <Breadcrumbs crumbs={[{ href: "/", label: t("listing.home") }, { label: t("listing.makes") }]} />
      <h1 className="page-title sm:mt-2">{t("listing.vehiclesHeading")}</h1>
      <p className="mt-1 max-w-[60ch] text-graphite-700">{t("listing.vehiclesIntro")}</p>

      {listed.length === 0 ? (
        <p className="mt-6">{t("listing.makesNotLoading")} <Link href="/search" className="text-link">{t("listing.searchEveryPart")}</Link></p>
      ) : (
        <>
          <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">
            {featured.map((make) => {
              const top = modelsOfMake(models, make.name).slice(0, MODELS_EACH);
              return (
                <li key={make.slug} className="panel p-4 sm:p-5">
                  <h2 className="flex items-baseline justify-between gap-3 text-lg font-semibold">
                    <Link href={makePath(make.name)} className="hover:text-brand-700">{titleCase(make.name)}</Link>
                    <span className="text-sm font-normal tabular-nums text-graphite-600">{t("listing.partsCountMany", { n: count.format(make.productCount) })}</span>
                  </h2>
                  {top.length > 0 && (
                    <ul className="mt-1 flex flex-wrap gap-x-5">
                      {top.map((model) => (
                        <li key={model.slug}>
                          <Link href={modelPath(make.name, model.name)} className="text-link inline-flex min-h-touch items-center">{titleCase(model.name)}</Link>
                        </li>
                      ))}
                    </ul>
                  )}
                  <p><Link href={makePath(make.name)} className="text-link inline-flex min-h-touch items-center">{t("listing.allNamedParts", { name: titleCase(make.name) })}</Link></p>
                </li>
              );
            })}
          </ul>

          {rest.length > 0 && (
            <section aria-labelledby="more-makes" className="mt-10">
              <h2 id="more-makes" className="section-title">{t("listing.moreMakes")}</h2>
              <ul className="mt-2 grid grid-cols-2 gap-x-6 sm:grid-cols-3 lg:grid-cols-4">
                {rest.map((make) => (
                  <li key={make.slug}>
                    <Link href={makePath(make.name)} className="flex min-h-touch items-center justify-between gap-3 border-b border-slate-200 text-graphite-800 hover:text-brand-700">
                      <span className="break-anywhere">{titleCase(make.name)}</span>
                      <span className="text-sm tabular-nums text-graphite-600">{count.format(make.productCount)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
