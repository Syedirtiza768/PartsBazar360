import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { Suspense } from "react";
import { CompatibilitySection } from "@/components/CompatibilitySection";
import { PartDetailLive } from "@/components/PartDetailLive";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { RecentlyViewed } from "@/components/RecentlyViewed";
import {
  RelatedPartsSection,
  RelatedPartsSkeleton,
  SamePartSummary,
} from "@/components/RelatedPartsSection";
import { SeoLinkCloud } from "@/components/SeoLinkCloud";
import { SalvagePanel } from "@/components/SalvagePanel";
import { isCatalogHidden, partPath } from "@repo/catalog-contracts";
import { descriptionParagraphs } from "@/lib/description-text";
import { buyerVisibleOffers } from "@/lib/format";
import { getT } from "@/lib/i18n/server";
import { describeOffer, partHeading, referenceNumbers } from "@/lib/part-view";
import { getPartById, resolvePartSegment } from "@/lib/part-resolve";
import { partSeo, toMetadata } from "@/lib/seo";
import { productSpecifications } from "@/lib/product-specs";
import type { Part } from "@/lib/types";

// Short ISR window: PDPs are mostly catalog data. Merchant edits trigger
// on-demand revalidateTag(`part:${id}`) via /api/revalidate when configured.
// Worst-case staleness without a purge is REVALIDATE_SECONDS.
export const revalidate = 45;

interface PartPageProps {
  params: Promise<{ slug: string }>;
}

/**
 * Resolve a URL segment to a part, redirecting when the segment is not the
 * part's current canonical slug.
 *
 * This one function is what preserves every URL the site has ever published:
 * a retired slug, a legacy `/part/<uuid>`, and a merged-away part all arrive
 * here and leave as a single 301 to the current canonical URL. `metadataOnly`
 * suppresses the redirect during `generateMetadata`, because throwing a
 * redirect from there would discard the page render's own redirect and can
 * produce a confusing double navigation.
 */
async function loadPart(
  segment: string,
  options: { metadataOnly?: boolean } = {},
): Promise<Part | null> {
  const resolved = await resolvePartSegment(segment);
  if (!resolved) return null;

  if (resolved.redirectToSlug && resolved.redirectToSlug !== segment) {
    if (options.metadataOnly) return null;
    permanentRedirect(partPath(resolved.redirectToSlug));
  }

  const part = await getPartById(resolved.id);
  if (!part) return null;
  // Catalog-hidden parts are internal operational items. They may still exist
  // for backend payment verification, but they must never render as a public
  // buyer-facing product page, even when someone knows the exact URL.
  if (isCatalogHidden({
    itemSpecifics: part.itemSpecifics as Record<string, unknown> | null,
  })) {
    return null;
  }
  // The API's part payload predates slugs on some paths; the resolver is
  // authoritative, so stamp the canonical slug on before SEO generation.
  return { ...part, slug: part.slug ?? resolved.slug };
}

export async function generateMetadata({ params }: PartPageProps): Promise<Metadata> {
  const { slug } = await params;
  const part = await loadPart(slug, { metadataOnly: true });
  // A redirecting or missing segment gets noindex metadata; the page render
  // then issues the real 301 or 404.
  if (!part) {
    return {
      title: "Part not found | PartsBazar360",
      robots: { index: false, follow: true },
    };
  }
  return toMetadata(partSeo(part));
}

const DETAIL = "border-t border-slate-200 py-7";

export default async function ProductDetailsPage({ params }: PartPageProps) {
  const { slug } = await params;
  const part = await loadPart(slug);
  if (!part) notFound();

  const t = await getT();
  const seo = partSeo(part);
  // One name everywhere on the page; an editor's own heading wins.
  const heading = part.seo?.h1?.trim() || partHeading(part, t);
  const specifications = productSpecifications(part, t);
  const description = descriptionParagraphs(part.description, part.title);
  const references = referenceNumbers(part);
  const isUsed = describeOffer(part, buyerVisibleOffers(part.offers)[0]).isUsed;
  const report = `/support?partId=${part.id}&category=GENERAL&subject=${encodeURIComponent(`Problem with a listing: ${part.title}`)}`;

  return (
    <article className="mx-auto max-w-wide gutter pb-10 pt-0 sm:pt-2 lg:pt-4">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(seo.structuredData) }} />
      <Breadcrumbs
        crumbs={seo.breadcrumbs.map((crumb, index) => ({
          ...(index < seo.breadcrumbs.length - 1 ? { href: crumb.path } : {}),
          label: crumb.name,
        }))}
      />

      <PartDetailLive
        part={part}
        imageAlt={seo.primaryImage?.alt}
        isUsed={isUsed}
        heading={heading}
        aside={<Suspense fallback={null}><SamePartSummary part={part} /></Suspense>}
      >
        {isUsed && <SalvagePanel units={part.salvageUnits ?? []} className={DETAIL} />}

        <section aria-labelledby="details" className={DETAIL}>
          <h2 id="details" className="section-title">{t("part.detailsHeading")}</h2>
          <dl className="mt-3">
            {specifications.map((spec) => (
              <div key={spec.label} className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-x-4 border-b border-slate-200 py-2.5 last:border-0 sm:grid-cols-[14rem_minmax(0,1fr)]">
                <dt className="text-graphite-600">{spec.label}</dt>
                <dd className="break-words text-graphite-950">
                  {spec.href ? <Link href={spec.href} className="text-link">{spec.value}</Link>
                    : spec.isNumber ? <span className="part-number ltr-isolate break-anywhere">{spec.value}</span>
                    : spec.value}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        {references.length > 0 && (
          <section id="numbers" aria-labelledby="numbers-heading" className={`${DETAIL} lg:scroll-mt-32`}>
            <h2 id="numbers-heading" className="section-title">{t("part.otherNumbersHeading")}</h2>
            <p className="mt-1 text-graphite-700">{t("part.otherNumbersNote")}</p>
            <ul className="mt-3 grid gap-x-6 gap-y-1 sm:grid-cols-2">
              {references.map((value) => (
                <li key={value} className="part-number ltr-isolate break-anywhere py-1 text-graphite-950">{value}</li>
              ))}
            </ul>
          </section>
        )}

        <CompatibilitySection
          partId={part.id}
          title={part.title}
          rows={part.compatibilityTable ?? part.compatibility ?? []}
          compatibleVehicles={part.compatibleVehicles ?? []}
          className={DETAIL}
        />

        {description.length > 0 && (
          <section aria-labelledby="description" className={DETAIL}>
            <h2 id="description" className="section-title">{t("part.fromSellerHeading")}</h2>
            <div className="mt-3 max-w-[68ch] space-y-3 break-words" dir="auto">
              {description.slice(0, 12).map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
            </div>
          </section>
        )}

        <p className={DETAIL}>
          {t("part.somethingWrong")} <Link href={report} className="text-link">{t("part.tellUs")}</Link>
        </p>
      </PartDetailLive>

      <Suspense fallback={<RelatedPartsSkeleton />}>
        <RelatedPartsSection part={part} />
      </Suspense>
      <div className="mt-12 empty:hidden"><RecentlyViewed excludeId={part.id} /></div>
      <SeoLinkCloud heading={t("part.browseMore")} links={seo.internalLinks} className="mt-12" />
    </article>
  );
}
