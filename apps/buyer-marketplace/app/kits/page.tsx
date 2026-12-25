import type { Metadata } from "next";
import Link from "next/link";
import { absoluteUrl } from "@repo/catalog-contracts";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { KIT_JOBS } from "@/lib/kits";

export const metadata: Metadata = {
  title: "Parts for one job | PartsBazar360",
  description: "Lists of the new parts one repair uses: suspension refresh, brake service, engine service, cooling and drive belt. Choose your make and model to see what is in stock.",
  alternates: { canonical: absoluteUrl("/kits/") },
};

/** Every job list — /kits. */
export default function KitsPage() {
  return (
    <div className="mx-auto max-w-wide gutter pb-16 pt-0 sm:pt-2 lg:pt-4">
      <Breadcrumbs crumbs={[{ href: "/", label: "Home" }, { label: "Parts for a job" }]} />
      <h1 className="page-title sm:mt-2">Parts for one job</h1>
      <p className="mt-1 max-w-[62ch] text-graphite-700">
        Choose a job, then your make and model. The list shows the new parts we have in stock for each part of the job.
      </p>
      <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">
        {KIT_JOBS.map((job) => (
          <li key={job.slug} className="panel group relative p-4 hover:border-slate-400 sm:p-5">
            <h2 className="text-lg font-semibold">
              <Link href={`/kits/${job.slug}`} className="after:absolute after:inset-0 group-hover:text-brand-700">{job.name}</Link>
            </h2>
            <p className="mt-1 text-graphite-700">{job.summary}</p>
            <p className="mt-2 text-sm text-graphite-600">{job.roles.map((role) => role.name).join(" · ")}</p>
          </li>
        ))}
      </ul>
      <p className="mt-8 max-w-[62ch] text-graphite-700">
        A job list helps you find the parts. It is not a packaged kit with one price, and it does not confirm that a part fits your car.{" "}
        <Link href="/blog/parts-for-a-job" className="text-link">How job lists work</Link>
      </p>
    </div>
  );
}
