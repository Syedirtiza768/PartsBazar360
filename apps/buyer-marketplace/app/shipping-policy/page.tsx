import type { Metadata } from "next";
import Link from "next/link";
import { absoluteUrl } from "@repo/catalog-contracts";
import { getShippingPolicy } from "@/lib/content";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  alternates: { canonical: absoluteUrl("/shipping-policy/") },
  title: "Shipping Policy | PartsBazar360",
  description:
    "Shipping policy with the order cutoff, handling time, carriers, and international delivery terms.",
};

export default async function ShippingPolicyPage() {
  const policy = await getShippingPolicy();
  return (
    <div className="mx-auto max-w-3xl gutter pb-16 pt-6 lg:pt-10">
      <header>
        <h1 className="page-title">
          Shipping Policy
        </h1>
        <p className="mt-2 text-graphite-700">
          Shipping information for PartsBazar360 marketplace orders.
        </p>
      </header>
      <dl className="panel mt-6 divide-y divide-slate-200 sm:grid sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {[
          ["Order before", policy.cutoffTime, policy.timezone],
          ["We hand it over in", policy.handling.label, "Then the carrier's delivery time"],
          ["We send orders", policy.fulfillmentDays, "Not on public holidays"],
        ].map(([label, value, note]) => (
          <div key={label} className="p-4 sm:p-5">
            <dt className="text-sm">{label}</dt>
            <dd className="mt-0.5 text-lg font-semibold text-graphite-950">{value}</dd>
            <dd className="text-sm text-graphite-700">{note}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-8 max-w-[68ch] space-y-8 break-words text-graphite-800">
        <section>
          <h2 className="text-xl font-semibold text-graphite-950">
            1. Processing and handling
          </h2>
          <p className="mt-3">
            Orders placed before {policy.cutoffTime} {policy.timezone} are
            queued for the current fulfillment day when the seller is operating.
            Orders after the cutoff, on a non-fulfillment day, or on a public
            holiday may begin processing on the next available fulfillment day.
          </p>
          <p className="mt-3">
            The handling time shown above is an estimate. It covers seller preparation and handover to the carrier;
            it is separate from transit time.
          </p>
        </section>
        <section>
          <h2 className="text-xl font-semibold text-graphite-950">
            2. Delivery coverage and carriers
          </h2>
          <p className="mt-3">
            {policy.delivery.regions}. We use reputed carriers such as{" "}
            {policy.delivery.carriers.join(", ")} when available. Carrier,
            service level, tracking, and final estimate may vary by seller, item
            dimensions, destination, and customs requirements.
          </p>
          <p className="mt-3">{policy.delivery.note}</p>
        </section>
        <section>
          <h2 className="text-xl font-semibold text-graphite-950">
            3. International orders and destination charges
          </h2>
          <p className="mt-3">
            {policy.duties} The buyer is responsible for accurate delivery
            information and destination-country import requirements. Customs
            delays are outside the carrier&apos;s standard transit estimate.
          </p>
        </section>
        <section>
          <h2 className="text-xl font-semibold text-graphite-950">
            4. Delivery issues
          </h2>
          <p className="mt-3">
            If tracking shows a problem, an item is damaged, or a package
            appears missing, contact support promptly with the order number and
            photographs. Do not discard damaged packaging before the carrier or
            seller reviews the claim.
          </p>
        </section>
        <section>
          <h2 className="text-xl font-semibold text-graphite-950">
            5. Related terms
          </h2>
          <p className="mt-3">
            Shipping does not change the{" "}
            <Link
              href="/return-policy"
              className="text-link"
            >
              Return Policy
            </Link>
            . For order questions, use{" "}
            <Link
              href="/support"
              className="text-link"
            >
              Customer Support
            </Link>
            .
          </p>
        </section>
      </div>
    </div>
  );
}
