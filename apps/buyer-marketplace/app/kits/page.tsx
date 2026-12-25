import type { Metadata } from "next";
import Link from "next/link";
import { absoluteUrl } from "@repo/catalog-contracts";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { getT } from "@/lib/i18n/server";
import { KIT_JOBS } from "@/lib/kits";

export const metadata: Metadata = {
  title: "Parts for one job | PartsBazar360",
  description: "Lists of the new parts one repair uses: suspension refresh, brake service, engine service, cooling and drive belt. Choose your make and model to see what is in stock.",
  alternates: { canonical: absoluteUrl("/kits/") },
};

/** Every job list — /kits. */
export default async function KitsPage() {
  const t = await getT();
  return (
    <div className="mx-auto max-w-wide gutter pb-16 pt-0 sm:pt-2 lg:pt-4">
      <Breadcrumbs crumbs={[{ href: "/", label: t("listing.home") }, { label: t("listing.kitsCrumb") }]} />
      <h1 className="page-title sm:mt-2">{t("listing.kitsHeading")}</h1>
      <p className="mt-1 max-w-[62ch] text-graphite-700">
        {t("listing.kitsIntro")}
      </p>
      <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">
        {KIT_JOBS.map((job) => (
          <li key={job.slug} className="panel group relative p-4 hover:border-slate-400 sm:p-5">
            <h2 className="text-lg font-semibold">
              <Link href={`/kits/${job.slug}`} className="after:absolute after:inset-0 group-hover:text-brand-700">{t(job.nameKey)}</Link>
            </h2>
            <p className="mt-1 text-graphite-700">{t(job.summaryKey)}</p>
            <p className="mt-2 text-sm text-graphite-600">{job.roles.map((role) => t(role.nameKey)).join(" · ")}</p>
          </li>
        ))}
      </ul>
      <p className="mt-8 max-w-[62ch] text-graphite-700">
        {t("listing.kitsNotAKit")}{" "}
        <Link href="/blog/parts-for-a-job" className="text-link">{t("listing.kitsHowTheyWork")}</Link>
      </p>
    </div>
  );
}
