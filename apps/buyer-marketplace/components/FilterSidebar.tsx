import Link from "next/link";
import { XIcon } from "@repo/ui/icons";
import {
  buildHref,
  csvList,
  toggleCsv,
  countActiveFilters,
  clearFiltersHref,
  priceFilterLabel,
  displayLabelFor,
  MULTI_SELECT_FIELDS,
  type SearchParamsShape,
} from "@/lib/filter-params";
import { getT } from "@/lib/i18n/server";

/**
 * Server-rendered pieces of the filter UI: the "applied filters" chip row
 * and the shared param helpers. These act on the CURRENTLY APPLIED state (the
 * URL) so an immediate navigation on click is correct here — removing one
 * applied filter is a deliberate, single action, not part of the multi-select
 * staging flow.
 *
 * The actual checkbox/facet UI (category, brand, price, etc.) is a
 * client component — see FilterSectionsClient.tsx — so buyers can tick
 * multiple options with zero navigation and commit them all at once via its
 * sticky "Apply filters" bar.
 */

export type { SearchParamsShape } from "@/lib/filter-params";
export {
  buildHref,
  countActiveFilters,
  clearFiltersHref,
} from "@/lib/filter-params";

export async function ActiveFilterChips({
  params,
  path = "/search",
  vehicleReading,
  brandReading,
}: {
  params: SearchParamsShape;
  path?: string;
  /**
   * A vehicle the search read out of the typed text. The one search chip then
   * becomes two, the vehicle and the part, each removable on its own.
   */
  vehicleReading?: { label: string; text: string; words: string[] };
  /** A product brand read out of the typed text: one more chip of its own. */
  brandReading?: { label: string; text: string; part: string; words: string[] };
}) {
  const t = await getT();
  const chips: Array<{ field: string; value: string; label: string }> = [];
  const refinementCount = countActiveFilters(params);
  // The words that were read, and the part that is left once they are out.
  const readWords = [
    ...(vehicleReading?.words ?? []),
    ...(brandReading?.words ?? []),
  ].join(" ");
  const part = brandReading ? brandReading.part : (vehicleReading?.text ?? "");
  if (params.q && (vehicleReading || brandReading)) {
    if (vehicleReading)
      chips.push({ field: "vehicle", value: "", label: vehicleReading.label });
    if (brandReading)
      chips.push({ field: "readBrand", value: "", label: brandReading.label });
    if (part) chips.push({ field: "part", value: "", label: `“${part}”` });
  } else if (params.q) {
    chips.push({ field: "q", value: "", label: `“${params.q}”` });
  }
  for (const field of MULTI_SELECT_FIELDS) {
    for (const value of csvList(params[field])) {
      chips.push({
        field,
        value,
        label: displayLabelFor(field, value, t),
      });
    }
  }
  if (params.includeInterchange === "false") {
    chips.push({
      field: "includeInterchange",
      value: "false",
      label: t("listing.exactNumberOnly"),
    });
  }
  const priceLabel = priceFilterLabel(params, t);
  if (priceLabel) {
    chips.push({ field: "price", value: "", label: priceLabel });
  }
  // The search field already shows the words; a lone chip would repeat them.
  if (chips.length === 0 || (chips.length === 1 && chips[0]?.field === "q")) return null;
  const visibleChips = chips.slice(0, 5);
  const overflowChips = chips.slice(5);

  const chipHref = (chip: { field: string; value: string }) =>
    chip.field === "q"
      ? buildHref(params, { q: undefined }, path)
      : chip.field === "vehicle"
        ? // Without the vehicle: the part, and the brand if one was read.
          buildHref(params, { q: vehicleReading?.text }, path)
        : chip.field === "readBrand"
          ? // Without the brand: the part, and the vehicle if one was read.
            buildHref(params, { q: brandReading?.text || undefined }, path)
          : chip.field === "part"
          ? // Without the part: the words that were read, alone.
            buildHref(params, { q: readWords }, path)
          : chip.field === "includeInterchange"
        ? buildHref(params, { includeInterchange: undefined }, path)
        : chip.field === "price"
          ? buildHref(
              params,
              {
                minPrice: undefined,
                maxPrice: undefined,
                priceCurrency: undefined,
              },
              path,
            )
          : buildHref(
              params,
              {
                [chip.field]: toggleCsv(params[chip.field], chip.value),
              },
              path,
            );

  return (
    <div className="scrollbar-thin -mx-1 flex flex-nowrap items-center gap-2 overflow-x-auto px-1 pb-1 sm:mx-0 sm:overflow-visible sm:px-0 sm:pb-0">
      {visibleChips.map((chip) => (
        <Link
          key={`${chip.field}:${chip.value}`}
          href={chipHref(chip)}
          rel="nofollow"
          className="inline-flex min-h-11 max-w-full shrink-0 items-center gap-2 rounded-lg border border-slate-300 bg-white ps-3 pe-2.5 text-sm font-medium text-graphite-950 hover:border-graphite-600 lg:min-h-9"
        >
          <span className="min-w-0 truncate">{chip.label}</span>
          <XIcon className="h-3.5 w-3.5 shrink-0" />
          <span className="sr-only">{t("common.remove")}</span>
        </Link>
      ))}
      {overflowChips.length > 0 && (
        <details className="relative shrink-0">
          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium lg:min-h-9 [&::-webkit-details-marker]:hidden">
            {t("listing.chipsMore", { n: overflowChips.length })}
          </summary>
          <div className="absolute start-0 top-11 z-40 flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-overlay">
            {overflowChips.map((chip) => (
              <Link
                key={`${chip.field}:${chip.value}`}
                href={chipHref(chip)}
                rel="nofollow"
                className="inline-flex min-h-11 items-center justify-between gap-2 rounded-lg border border-slate-300 px-3 text-sm font-medium hover:border-graphite-600"
              >
                <span className="min-w-0 truncate">{chip.label}</span>
                <XIcon className="h-3.5 w-3.5 shrink-0" />
              </Link>
            ))}
          </div>
        </details>
      )}
      {refinementCount > 0 && (
        <Link
          href={params.q ? clearFiltersHref(params, path) : path}
          rel="nofollow"
          className="text-link inline-flex min-h-11 shrink-0 items-center px-1 text-sm lg:min-h-9"
        >
          {params.q ? t("listing.clearFilters") : t("listing.clearAll")}
        </Link>
      )}
    </div>
  );
}
