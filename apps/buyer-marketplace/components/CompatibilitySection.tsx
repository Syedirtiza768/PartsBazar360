"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { TableScroller } from "@repo/ui/data-table";
import { useGarage } from "@/lib/garage-context";
import { useT } from "@/lib/i18n/client";
import { publicLabel } from "@/lib/part-view";
import { orderVehicleRows } from "@/lib/vehicle-rows";
import type { CompatibilityRow, CompatibleVehicle } from "@/lib/types";

const FIRST = 8;
const cell = (value: unknown) => publicLabel(String(value ?? "")) ?? "–";

/**
 * Vehicles on the listing. Confirmed ones are named as such; the rest are
 * what the listing says, and the page says to check them.
 */
export function CompatibilitySection({ partId, title, rows, compatibleVehicles, className }: {
  partId: string;
  title: string;
  rows: CompatibilityRow[];
  compatibleVehicles: CompatibleVehicle[];
  className?: string;
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const confirmed = compatibleVehicles.filter((vehicle) => vehicle.verified);

  const { activeVehicle, ready } = useGarage();
  // The buyer's vehicle leads once the garage has been read; until then, and
  // on the server, the order depends on the listing alone.
  const vehicle = ready ? activeVehicle : null;

  const table = useMemo<CompatibilityRow[]>(() => {
    const listed = rows.length ? rows : compatibleVehicles.filter((v) => !v.verified).map((v) => ({
      year: v.startYear && v.endYear && v.startYear !== v.endYear ? `${v.startYear}–${v.endYear}` : (v.startYear ?? v.endYear ?? ""),
      make: v.make,
      model: v.model,
    }));
    return orderVehicleRows(listed, { vehicle, title });
  }, [rows, compatibleVehicles, vehicle, title]);

  const matches = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return table.filter((row) => {
      const text = [row.year, row.make, row.model, row.trim, row.engine].join(" ").toLowerCase();
      return words.every((word) => text.includes(word));
    });
  }, [table, query]);
  const visible = showAll ? matches : matches.slice(0, FIRST);
  const columns = (["trim", "engine"] as const).filter((key) => table.some((row) => cell(row[key]) !== "–"));
  const ask = `/support?partId=${partId}&category=FITMENT&subject=${encodeURIComponent(`Does this fit? ${title}`)}`;

  return (
    <section aria-labelledby="vehicles" className={className}>
      <h2 id="vehicles" className="section-title">{t("part.vehiclesHeading")}</h2>
      {confirmed.length > 0 && (
        <div className="mt-3">
          <h3 className="font-semibold text-emerald-800">{t("part.confirmedToFit")}</h3>
          <ul className="mt-1">{confirmed.map((vehicle, i) => <li key={`${vehicle.label}-${i}`} className="py-1">{vehicle.label}</li>)}</ul>
        </div>
      )}
      {table.length > 0 ? (
        <div className="mt-3">
          <p className="max-w-[60ch] text-graphite-700">
            {t("part.listingNamesVehicles")}
          </p>
          {table.length > FIRST && (
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("part.findYourVehicle")}
              aria-label={t("part.findYourVehicleInList")}
              className="mt-3 h-11 w-full rounded-lg border border-slate-400 bg-white px-3 text-base placeholder:text-graphite-600 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/25 sm:max-w-sm"
            />
          )}
          <TableScroller label={t("part.vehiclesNamedInListing")} className="mt-3 rounded-lg">
            <table className="min-w-full text-start">
              <thead className="bg-slate-100 text-sm text-graphite-700">
                <tr>{[t("part.colYear"), t("part.colMake"), t("part.colModel"), ...columns.map((c) => (c === "trim" ? t("part.colTrim") : t("part.colEngine")))].map((h) => <th key={h} scope="col" className="whitespace-nowrap px-3 py-2 text-start font-semibold">{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {visible.map((row, i) => (
                  <tr key={i}>
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums">{cell(row.year)}</td>
                    <td className="px-3 py-2">{cell(row.make)}</td>
                    <td className="px-3 py-2">{cell(row.model)}</td>
                    {columns.map((key) => <td key={key} className="px-3 py-2 text-graphite-700">{cell(row[key])}</td>)}
                  </tr>
                ))}
                {!visible.length && <tr><td colSpan={5} className="px-3 py-6">{t("part.noVehicleMatches", { query })}</td></tr>}
              </tbody>
            </table>
          </TableScroller>
          {matches.length > FIRST && (
            <button type="button" onClick={() => setShowAll((value) => !value)} className="text-link mt-1 min-h-touch">
              {showAll ? t("part.showFewer") : t("part.showAllVehicles", { count: matches.length })}
            </button>
          )}
        </div>
      ) : confirmed.length === 0 && (
        <p className="mt-2 max-w-[60ch] text-graphite-700">
          {t("part.noVehiclesNamedBefore")}<Link href={ask} className="text-link">{t("part.noVehiclesNamedLink")}</Link>.
        </p>
      )}
    </section>
  );
}
