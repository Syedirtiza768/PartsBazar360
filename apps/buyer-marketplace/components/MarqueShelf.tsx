import Link from "next/link";
import { groupLabel } from "@/lib/i18n/groups";
import { modelPath, titleCase } from "@repo/catalog-contracts";
import { ProductCard } from "@/components/ProductCard";
import { numberLocale, translator } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { conditionSplit, getArrivals, getMakeModels, shelfGroups } from "@/lib/marque";
import type { TaxonomyNode } from "@/lib/taxonomy";
import type { FacetsResponse } from "@/lib/types";

const MODELS_SHOWN = 12;

function ModelLink({ make, model, count }: { make: string; model: TaxonomyNode; count: Intl.NumberFormat }) {
  return (
    <Link href={modelPath(make, model.name)} className="flex min-h-touch items-center justify-between gap-3 border-b border-slate-200 text-graphite-800 hover:text-brand-700">
      <span className="break-anywhere">{titleCase(model.name)}</span>
      <span className="text-sm tabular-nums text-graphite-600">{count.format(model.productCount)}</span>
    </Link>
  );
}

/**
 * The top of a make or model page: its models, the parts of the car we hold
 * for it, new against used, and the latest arrivals. Shown on the first,
 * unfiltered page only; the full list with its filters follows.
 */
export async function MarqueShelf({ node, facets, basePath }: {
  node: TaxonomyNode;
  facets: FacetsResponse;
  /** The page's own address, without filters. */
  basePath: string;
}) {
  const isMake = node.kind === "make";
  const make = isMake ? node.name : (node.parents?.find((parent) => parent.kind === "make")?.name ?? "");
  const [models, arrivals] = await Promise.all([
    isMake ? getMakeModels(node.name).catch(() => []) : Promise.resolve([]),
    getArrivals(node).catch(() => []),
  ]);
  const groups = shelfGroups(facets);
  const { fresh, used } = conditionSplit(facets);
  const name = isMake ? titleCase(node.name) : `${titleCase(make)} ${titleCase(node.name)}`.trim();
  const filtered = (key: string, value: string) => `${basePath}?${key}=${encodeURIComponent(value)}`;
  if (!models.length && !groups.length && !arrivals.length) return null;
  const lang = await getLang();
  const t = translator(lang);
  // "en-US" in English, as before; Western digits in Arabic.
  const count = new Intl.NumberFormat(numberLocale(lang));

  return (
    <div className="mt-4 space-y-8 lg:mt-6 lg:space-y-10" data-marque-shelf>
      {models.length > 0 && (
        <section aria-labelledby="marque-models">
          <h2 id="marque-models" className="section-title">{t("listing.marqueModels", { name })}</h2>
          <ul className="mt-2 grid grid-cols-2 gap-x-6 sm:grid-cols-3 lg:grid-cols-4">
            {models.slice(0, MODELS_SHOWN).map((model) => <li key={model.slug}><ModelLink make={node.name} model={model} count={count} /></li>)}
          </ul>
          {models.length > MODELS_SHOWN && (
            <details className="mt-1">
              <summary className="text-link inline-flex min-h-touch cursor-pointer items-center">{t("listing.marqueAllModels", { n: models.length })}</summary>
              <ul className="grid grid-cols-2 gap-x-6 sm:grid-cols-3 lg:grid-cols-4">
                {models.slice(MODELS_SHOWN).map((model) => <li key={model.slug}><ModelLink make={node.name} model={model} count={count} /></li>)}
              </ul>
            </details>
          )}
        </section>
      )}

      {groups.length > 0 && (
        <section aria-labelledby="marque-groups">
          <h2 id="marque-groups" className="section-title">{t("listing.marqueByArea", { name })}</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {groups.map((group) => (
              <li key={group.name}>
                <Link href={filtered("categoryGroup", group.name)} rel="nofollow" className="inline-flex min-h-touch items-center gap-2 rounded-full border border-slate-300 bg-white px-4 text-graphite-900 hover:border-slate-500">
                  {groupLabel(t, group.name)}<span className="text-sm tabular-nums text-graphite-600">{count.format(group.count)}</span>
                </Link>
              </li>
            ))}
          </ul>
          {(fresh > 0 || used > 0) && (
            <p className="mt-3 flex flex-wrap gap-x-6 text-graphite-700">
              {fresh > 0 && <Link href={filtered("condition", "NEW")} rel="nofollow" className="text-link inline-flex min-h-touch items-center">{t("listing.marqueNew", { n: count.format(fresh) })}</Link>}
              {used > 0 && <Link href={filtered("condition", "USED")} rel="nofollow" className="text-link inline-flex min-h-touch items-center">{t("listing.marqueUsed", { n: count.format(used) })}</Link>}
            </p>
          )}
        </section>
      )}

      {arrivals.length > 0 && (
        <section aria-labelledby="marque-arrivals">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="marque-arrivals" className="section-title">{t("listing.marqueJustAdded", { name })}</h2>
            <Link href={filtered("sort", "newest")} rel="nofollow" className="text-link min-h-touch content-center">{t("listing.seeMore")}</Link>
          </div>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4 lg:gap-6">
            {arrivals.map((part, index) => (
              <li key={part.id} className={index > 1 ? "hidden sm:block" : undefined}><ProductCard part={part} heading="h3" /></li>
            ))}
          </ul>
        </section>
      )}

      <h2 className="section-title">{t("listing.allNamedParts", { name })}</h2>
    </div>
  );
}
