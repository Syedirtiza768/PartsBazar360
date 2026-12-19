"use client";

import Link from "next/link";
import { useState } from "react";
import { PartImage } from "@/components/PartImage";
import { Arrow } from "@/components/luxury/Arrow";
import s from "@/components/atelier/atelier.module.css";

export interface MarqueEntry {
  slug: string;
  name: string;
  total: number;
  tagline: string;
  models: Array<{ label: string; slug: string }>;
  lead?: { src: string; alt: string; caption: string };
}

const number = new Intl.NumberFormat("en-US");

/**
 * A typographic table of contents instead of a grid of brand cards. On wide
 * screens, hovering or focusing a marque crossfades its lead still in the
 * sticky panel beside the list; on phones each row carries its own still.
 */
export function MarqueIndex({
  marques,
  initialSlug,
}: {
  marques: MarqueEntry[];
  initialSlug?: string;
}) {
  const [active, setActive] = useState(initialSlug ?? marques[0]?.slug);
  const current = marques.find((marque) => marque.slug === active) ?? marques[0];

  return (
    <div className={s.golden}>
      <ol className="min-w-0" aria-label="Marques">
        {marques.map((marque, index) => {
          const isActive = marque.slug === current?.slug;
          return (
            <li
              key={marque.slug}
              data-active={isActive}
              onMouseEnter={() => setActive(marque.slug)}
              onFocus={() => setActive(marque.slug)}
              className={`${s.row} border-t ${s.rule} last:border-b`}
            >
              <div className="grid grid-cols-[2.25rem_minmax(0,1fr)_4.5rem] items-start gap-x-4 py-6 sm:grid-cols-[3rem_minmax(0,1fr)_auto] lg:py-8">
                <span className={`${s.label} ${s.rowIndex} pt-2`}>
                  {String(index + 1).padStart(2, "0")}
                </span>

                <div className="min-w-0">
                  <h3 className={s.marque}>
                    <Link
                      href={`/vehicles/${marque.slug}`}
                      data-lp-click={`brand:${marque.slug}`}
                      className={`${s.rowName} block after:absolute after:inset-0 after:content-['']`}
                    >
                      {marque.name}
                    </Link>
                  </h3>
                  <p className={`${s.muted} mt-2 text-sm`}>{marque.tagline}</p>
                  {marque.models.length > 0 && (
                    <ul
                      className="relative z-[1] mt-4 flex flex-wrap gap-x-5 gap-y-2"
                      aria-label={`${marque.name} models`}
                    >
                      {marque.models.map((model) => (
                        <li key={model.slug}>
                          <Link
                            href={`/vehicles/${marque.slug}/${model.slug}`}
                            data-lp-click={`model:${marque.slug}:${model.slug}`}
                            className={`${s.ink} inline-block py-1 text-sm underline decoration-transparent underline-offset-4 transition-colors hover:decoration-current`}
                          >
                            {model.label}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Phones: the row's own still. Wide screens: count + arrow. */}
                <div className="flex flex-col items-end gap-3">
                  {marque.lead && (
                    <div className={`${s.still} relative h-[4.5rem] w-[4.5rem] sm:hidden`}>
                      <PartImage src={marque.lead.src} alt="" imageSize={300} className="p-1.5" />
                    </div>
                  )}
                  <p className={`${s.label} hidden items-center gap-3 whitespace-nowrap pt-2 sm:flex`}>
                    {number.format(marque.total)} parts
                    <Arrow className={`${s.arrow} ${s.ink}`} />
                  </p>
                  <p className={`${s.label} sm:hidden`}>{number.format(marque.total)}</p>
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      <div className="hidden min-w-0 lg:block">
        <div className="sticky top-28">
          <div className={`${s.still} relative aspect-[1/1.272]`}>
            {marques.map((marque) =>
              marque.lead ? (
                <div
                  key={marque.slug}
                  data-active={marque.slug === current?.slug}
                  className={`${s.panelImage} absolute inset-0`}
                  aria-hidden={marque.slug !== current?.slug}
                >
                  <PartImage
                    src={marque.lead.src}
                    alt={marque.lead.alt}
                    imageSize={1600}
                    className="p-10"
                  />
                </div>
              ) : null,
            )}
          </div>
          {current?.lead && (
            <p className={`${s.label} mt-4`} aria-live="polite">
              {current.name} · {current.lead.caption}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
