import { ProductCard } from "@/components/ProductCard";
import type { Part } from "@/lib/types";

/** Related parts from the shared scorer. Never padded with unrelated stock. */
export function RelatedParts({ items }: { items: Part[] }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby="related-heading" className="mt-12">
      <h2 id="related-heading" className="section-title">Related parts</h2>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 lg:gap-6">
        {items.map((part, index) => <li key={part.id} className={index > 3 ? "hidden sm:block" : undefined}><ProductCard part={part} /></li>)}
      </ul>
    </section>
  );
}
