import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { absoluteUrl, titleCase } from "@repo/catalog-contracts";
import { buttonClasses } from "@repo/ui/button";
import { AlertButton } from "@/components/AlertButton";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { KitGarageLink } from "@/components/KitGarageLink";
import { ProductCard } from "@/components/ProductCard";
import { getKitParts, kitJob } from "@/lib/kits";
import { getMarques, modelsOfMake } from "@/lib/marque";
import { getTaxonomy } from "@/lib/taxonomy";

/**
 * One job list — /kits/<job>, then ?make= and ?model=.
 *
 * Three states of one page: choose a make, choose a model, then the parts.
 * The make and model are in the address so the list can be shared with a
 * workshop; only the bare address is indexed.
 */
export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ job: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)?.trim() || "";
const count = new Intl.NumberFormat("en-US");

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const [{ job: slug }, query] = await Promise.all([params, searchParams]);
  const job = kitJob(slug);
  if (!job) return { title: "Not found | PartsBazar360", robots: { index: false, follow: true } };
  const chosen = Boolean(one(query.make));
  return {
    title: `${job.name}: parts list | PartsBazar360`,
    description: `${job.summary} Choose your make and model to see the new parts in stock.`,
    alternates: { canonical: absoluteUrl(`/kits/${job.slug}/`) },
    ...(chosen ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function KitPage({ params, searchParams }: PageProps) {
  const [{ job: slug }, query] = await Promise.all([params, searchParams]);
  const job = kitJob(slug);
  if (!job) notFound();
  const path = `/kits/${job.slug}`;
  const makeParam = one(query.make);
  const modelParam = one(query.model);

  const makes = (await getMarques().catch(() => [])).filter((make) => make.indexable);
  // Only a make and model the catalogue knows are used; anything else in the
  // address is ignored and the buyer is asked to choose.
  const make = makes.find((node) => node.name.toLowerCase() === makeParam.toLowerCase()) ?? null;
  const models = make ? modelsOfMake(await getTaxonomy({ kind: "model", indexableOnly: true }), make.name) : [];
  const model = models.find((node) => node.name.toLowerCase() === modelParam.toLowerCase()) ?? null;
  const car = make && model ? `${titleCase(make.name)} ${titleCase(model.name)}` : null;
  const results = make && model ? await getKitParts(job, make.name, model.name) : [];
  const found = results.filter((result) => result.parts.length > 0).length;

  return (
    <div className="mx-auto max-w-wide gutter pb-16 pt-0 sm:pt-2 lg:pt-4">
      <Breadcrumbs crumbs={[{ href: "/", label: "Home" }, { href: "/kits", label: "Parts for a job" }, { label: job.name }]} />
      <h1 className="page-title sm:mt-2">{job.name}{car ? ` for ${car}` : ""}</h1>
      <p className="mt-1 max-w-[62ch] text-graphite-700">{job.summary}</p>

      {!make && (
        <section aria-labelledby="choose-make" className="mt-6">
          <h2 id="choose-make" className="section-title">Choose your make</h2>
          <KitGarageLink path={path} />
          {makes.length === 0 ? (
            <p className="mt-3">The list of makes isn&apos;t loading right now. <Link href="/search" className="text-link">Search every part</Link></p>
          ) : (
            <ul className="mt-2 grid grid-cols-2 gap-x-6 sm:grid-cols-3 lg:grid-cols-4">
              {makes.map((node) => (
                <li key={node.slug}>
                  <Link href={`${path}?${new URLSearchParams({ make: node.name })}`} rel="nofollow" className="flex min-h-touch items-center border-b border-slate-200 text-graphite-800 hover:text-brand-700">
                    {titleCase(node.name)}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <h2 className="section-title mt-8">What this job uses</h2>
          <ul className="mt-2 max-w-[62ch] divide-y divide-slate-200 border-y border-slate-200">
            {job.roles.map((role) => (
              <li key={role.key} className="py-3">
                <span className="font-semibold text-graphite-950">{role.name}</span>
                {role.note && <span className="block text-sm text-graphite-700">{role.note}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {make && !model && (
        <section aria-labelledby="choose-model" className="mt-6">
          <h2 id="choose-model" className="section-title">Choose your {titleCase(make.name)} model</h2>
          <p><Link href={path} className="text-link inline-flex min-h-touch items-center">Change make</Link></p>
          <KitGarageLink path={path} make={make.name} />
          {models.length === 0 ? (
            <p className="mt-3">We have no model list for {titleCase(make.name)}. <Link href={`/search?${new URLSearchParams({ make: make.name, condition: "NEW" })}`} className="text-link">See new {titleCase(make.name)} parts</Link></p>
          ) : (
            <ul className="mt-2 grid grid-cols-2 gap-x-6 sm:grid-cols-3 lg:grid-cols-4">
              {models.map((node) => (
                <li key={node.slug}>
                  <Link href={`${path}?${new URLSearchParams({ make: make.name, model: node.name })}`} rel="nofollow" className="flex min-h-touch items-center justify-between gap-3 border-b border-slate-200 text-graphite-800 hover:text-brand-700">
                    <span className="break-anywhere">{titleCase(node.name)}</span>
                    <span className="text-sm tabular-nums text-graphite-600">{count.format(node.productCount)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {make && model && car && (
        <>
          <p className="mt-2 flex flex-wrap gap-x-6">
            <Link href={`${path}?${new URLSearchParams({ make: make.name })}`} rel="nofollow" className="text-link inline-flex min-h-touch items-center">Change model</Link>
            <Link href={path} className="text-link inline-flex min-h-touch items-center">Change make</Link>
          </p>
          <p className="panel mt-3 max-w-[70ch] p-4 text-graphite-800" role="status">
            {found > 0
              ? `New parts in stock for ${found} of the ${results.length} parts of this job. `
              : `We have no new parts in stock for this job on the ${car} right now. `}
            These are listed for the {car} in the seller&apos;s records. Check each part number against your old part, or{" "}
            <Link href="/support?category=FITMENT" className="text-link">send us your chassis number</Link> and we will check the list before you pay.
          </p>

          <div className="mt-6 space-y-10">
            {results.map(({ role, parts, searchHref }) => (
              <section key={role.key} aria-labelledby={`role-${role.key}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <h2 id={`role-${role.key}`} className="section-title">{role.name}</h2>
                  {parts.length > 0 && <Link href={searchHref} rel="nofollow" className="text-link min-h-touch content-center">See all for this car</Link>}
                </div>
                {role.note && <p className="mt-1 text-sm text-graphite-700">{role.note}</p>}
                {parts.length > 0 ? (
                  <ul className="mt-3 grid gap-2 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4 lg:gap-6">
                    {parts.map((part) => <li key={part.id} className="min-w-0"><ProductCard part={part} heading="h3" /></li>)}
                  </ul>
                ) : (
                  <div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-2">
                    <p className="text-graphite-700">None in new stock for the {car}.</p>
                    <AlertButton query={`${car} ${role.name}`.toLowerCase()} />
                    <Link href={`/search?${new URLSearchParams({ make: make.name, q: `${model.name} ${role.search}` })}`} rel="nofollow" className="text-link inline-flex min-h-touch items-center">Look in used parts</Link>
                  </div>
                )}
              </section>
            ))}
          </div>

          <div className="mt-10 flex flex-wrap gap-3">
            <Link href="/support/parts-list" className={buttonClasses({ variant: "outline" })}>Send this as a parts list</Link>
            <Link href="/blog/parts-for-a-job" className="text-link inline-flex min-h-touch items-center">How job lists work</Link>
          </div>
        </>
      )}
    </div>
  );
}
