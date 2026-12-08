"use client";

import Form from "next/form";
import Link from "next/link";
import { useId, useState } from "react";
import { LUXURY_PART_CATEGORIES, luxurySearchHref } from "@/lib/luxury-campaign";
import { Arrow } from "@/components/luxury/Arrow";
import s from "@/components/atelier/atelier.module.css";

export interface FinderMarque {
  slug: string;
  name: string;
}

/**
 * Choose a marque once, then a part family — or skip both and search by the
 * OE number stamped on the old part. Each part family links to /search
 * scoped to the chosen make.
 */
export function PartTypeFinder({
  marques,
  initialSlug,
}: {
  marques: FinderMarque[];
  initialSlug?: string;
}) {
  const [slug, setSlug] = useState(
    marques.find((marque) => marque.slug === initialSlug)?.slug ?? marques[0]?.slug,
  );
  const marque = marques.find((candidate) => candidate.slug === slug);
  const id = useId();
  if (!marque) return null;

  return (
    <div className={s.golden}>
      <div className="min-w-0">
        <div
          role="radiogroup"
          aria-label="Marque"
          className="no-scrollbar -mx-4 flex gap-7 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:gap-x-9 sm:px-0"
        >
          {marques.map((candidate) => (
            <button
              key={candidate.slug}
              type="button"
              role="radio"
              aria-checked={candidate.slug === marque.slug}
              onClick={() => setSlug(candidate.slug)}
              className={`${s.tab} shrink-0`}
            >
              {candidate.name}
            </button>
          ))}
        </div>

        <ul className="mt-10 grid sm:grid-cols-2 sm:gap-x-10 xl:grid-cols-3">
          {LUXURY_PART_CATEGORIES.map((category) => (
            <li key={category.label} className={`border-t ${s.rule}`}>
              <Link
                href={luxurySearchHref(marque.name, category.query)}
                data-lp-click={`category:${marque.slug}:${category.query}`}
                className={`${s.row} group flex items-center justify-between py-4 text-[1.0625rem]`}
              >
                <span className={s.ink}>
                  {category.label}
                  <span className="sr-only"> for {marque.name}</span>
                </span>
                <Arrow className={`${s.arrow} ${s.muted} group-hover:text-[color:var(--lx-ink)]`} />
              </Link>
            </li>
          ))}
        </ul>
      </div>

      <div className="min-w-0">
        <p className={s.label}>Know the part number?</p>
        <p className={`${s.body} mt-3`}>
          The OE number is printed or stamped on most original parts. Search it
          directly to find exact matches across every marque.
        </p>
        <Form action="/search" className="mt-7">
          <label htmlFor={`${id}-oe`} className="sr-only">
            OE or part number
          </label>
          <input
            id={`${id}-oe`}
            name="q"
            required
            placeholder="e.g. 3W5920840G"
            autoComplete="off"
            className={`${s.field} font-mono uppercase tracking-wide`}
          />
          <button
            type="submit"
            data-lp-click="oe-search"
            className={`${s.buttonLine} mt-6 w-full sm:w-auto`}
          >
            Search part number
          </button>
        </Form>
      </div>
    </div>
  );
}
