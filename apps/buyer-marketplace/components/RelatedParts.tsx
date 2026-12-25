import { ProductCard } from "@/components/ProductCard";
import { getT } from "@/lib/i18n/server";
import type { Part } from "@/lib/types";

function Grid({ id, heading, note, items }: { id: string; heading: string; note?: string; items: Part[] }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby={id} className="mt-12">
      <h2 id={id} className="section-title scroll-mt-32">{heading}</h2>
      {note && <p className="mt-1 max-w-[60ch] text-graphite-700">{note}</p>}
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 lg:gap-6">
        {items.map((part, index) => <li key={part.id} className={index > 3 ? "hidden sm:block" : undefined}><ProductCard part={part} /></li>)}
      </ul>
    </section>
  );
}

/**
 * Other listings of the same part number first, then parts of the same kind
 * for the same vehicle. Both come from the shared scorer and are never padded
 * with unrelated stock: with nothing related, nothing is shown.
 */
export async function RelatedParts({ samePart = [], items }: { samePart?: Part[]; items: Part[] }) {
  const t = await getT();
  return (
    <>
      <Grid
        id="same-part-heading"
        heading={t("part.otherListingsHeading")}
        note={t("part.otherListingsNote")}
        items={samePart}
      />
      <Grid id="related-heading" heading={t("part.relatedParts")} items={items} />
    </>
  );
}
