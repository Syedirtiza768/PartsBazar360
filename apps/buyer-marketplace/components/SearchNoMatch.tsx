import Link from "next/link";
import { buttonClasses } from "@repo/ui/button";
import { EmptyState } from "@repo/ui/empty-state";
import { CarIcon, SearchIcon } from "@repo/ui/icons";
import {
  buildHref,
  conditionLabel,
  type SearchParamsShape,
} from "@/lib/filter-params";
import type {
  BrandReading,
  BrowseRelaxation,
  VehicleReading,
} from "@/lib/types";

function quoteList(words: string[]): string {
  const quoted = words.map((word) => `“${word}”`);
  if (quoted.length <= 1) return quoted.join("");
  return `${quoted.slice(0, -1).join(", ")} or ${quoted[quoted.length - 1]}`;
}

function partsLabel(total: number): string {
  return `${total.toLocaleString()} ${total === 1 ? "part" : "parts"}`;
}

/**
 * Results are being shown for an adjusted query. Says what was typed, what is
 * shown instead and why, and lets the buyer make the adjusted query the search.
 */
export function SearchAdjustedNotice({
  typed,
  relaxation,
  params,
}: {
  typed: string;
  relaxation: BrowseRelaxation;
  params: SearchParamsShape;
}) {
  const applied = relaxation.applied;
  if (!applied) return null;
  const reason =
    applied.kind === "dropped" && applied.dropped?.length
      ? `No listing mentions ${quoteList(applied.dropped)}.`
      : `No listing matches “${typed}”.`;
  return (
    <p
      role="status"
      className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
    >
      {reason} Showing results for{" "}
      <Link
        href={buildHref(params, { q: applied.query })}
        rel="nofollow"
        className="font-semibold underline underline-offset-2"
      >
        “{applied.query}”
      </Link>{" "}
      instead.
    </p>
  );
}

/**
 * A part number matched nothing, but listed numbers start with it. Offered as
 * choices with their counts; a partial number is never completed for the
 * buyer, because several parts can share its first digits.
 */
export function SearchNumberSuggestions({
  typed,
  suggestions,
  params,
}: {
  typed: string;
  suggestions: Array<{ number: string; total: number }>;
  params: SearchParamsShape;
}) {
  if (suggestions.length === 0) return null;
  return (
    <div className="flex w-full flex-col items-center gap-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-graphite-600">
        Listed numbers that start with {typed}
      </p>
      <ul className="flex flex-wrap items-center justify-center gap-2">
        {suggestions.map((suggestion) => (
          <li key={suggestion.number}>
            <Link
              href={buildHref(params, { q: suggestion.number })}
              rel="nofollow"
              className={buttonClasses({ variant: "outline" })}
            >
              <span className="part-number">{suggestion.number}</span>
              <span className="ml-2">· {partsLabel(suggestion.total)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * A condition word in the search ("used", "second hand", "new") was turned
 * into the Condition filter. Says so, and offers the search exactly as typed.
 * The filter itself is the ordinary chip above, which the buyer can remove.
 */
export function SearchReadAsFilter({
  typed,
  words,
  condition,
  params,
}: {
  typed: string;
  words: string;
  condition: string;
  params: SearchParamsShape;
}) {
  return (
    <p className="text-xs text-graphite-600">
      Read “{words}” as the{" "}
      <span className="font-semibold text-slate-900">
        {conditionLabel(condition)}
      </span>{" "}
      condition filter.{" "}
      <Link
        href={buildHref(params, {
          q: typed,
          condition: undefined,
          synonyms: "off",
        })}
        rel="nofollow"
        className="font-semibold text-brand-600 hover:text-brand-700"
      >
        Search for “{typed}” as typed
      </Link>
    </p>
  );
}

/**
 * The search read a vehicle out of the typed text. Says what it read and what
 * the results are (parts listed for that vehicle, not a fit check), and lets
 * the buyer search the words exactly as typed instead.
 */
export function SearchReadAsVehicle({
  reading,
  params,
  bestMatch,
  asTyped = true,
}: {
  reading: VehicleReading;
  params: SearchParamsShape;
  /** False when the buyer chose a price or newest order. */
  bestMatch: boolean;
  /** False when a brand note follows and carries the "as typed" link. */
  asTyped?: boolean;
}) {
  const first = bestMatch ? "come first" : "come first under Best match";
  return (
    <p className="text-xs text-graphite-600">
      Read “{reading.words.join(" ")}” as{" "}
      <span className="font-semibold text-slate-900">{reading.label}</span>.
      These are parts listed for it, by title or compatibility data; check the
      listing before ordering.
      {reading.yearIsPreference && reading.year
        ? ` Listings with ${reading.year} in the title or compatibility data ${first}; the rest are for other years of the model.`
        : ""}
      {reading.preferredWords?.length
        ? ` Listings that say ${quoteList(reading.preferredWords)} ${first}; the word is not required. Use the Genuine / Aftermarket filter to narrow by origin.`
        : ""}
      {asTyped && (
        <>
          {" "}
          <Link
            href={buildHref(params, { q: reading.typed, synonyms: "off" })}
            rel="nofollow"
            className="font-semibold text-brand-600 hover:text-brand-700"
          >
            Search for “{reading.typed}” as typed
          </Link>
        </>
      )}
    </p>
  );
}

/**
 * The search read a product brand out of the typed text. Says what it read and
 * what the results are (listings under that brand, or naming it in the title),
 * and lets the buyer search the words exactly as typed instead.
 */
export function SearchReadAsBrand({
  reading,
  params,
  bestMatch,
}: {
  reading: BrandReading;
  params: SearchParamsShape;
  /** False when the buyer chose a price or newest order. */
  bestMatch: boolean;
}) {
  const first = bestMatch ? "come first" : "come first under Best match";
  const several = reading.brands.length > 1;
  return (
    <p className="text-xs text-graphite-600">
      Read “{reading.words.join(" ")}” as the {several ? "brands" : "brand"}{" "}
      <span className="font-semibold text-slate-900">{reading.label}</span>.{" "}
      {several
        ? "These are parts listed under one of them, or naming one in the title."
        : "These are parts listed under it, or naming it in the title."}
      {reading.preferredWords?.length
        ? ` Listings that say ${quoteList(reading.preferredWords)} ${first}; the word is not required. Use the Genuine / Aftermarket filter to narrow by origin.`
        : ""}{" "}
      <Link
        href={buildHref(params, { q: reading.typed, synonyms: "off" })}
        rel="nofollow"
        className="font-semibold text-brand-600 hover:text-brand-700"
      >
        Search for “{reading.typed}” as typed
      </Link>
    </p>
  );
}

/**
 * Nothing is listed under the brand the buyer named. Says so, and offers what
 * is listed if one thing is given up (the brand, or the vehicle), each with
 * its count. Another brand's parts are never shown in their place.
 */
export function SearchNoBrandMatch({
  reading,
  vehicleLabel,
  params,
  sourceHref,
}: {
  reading: BrandReading;
  /** The vehicle read from the same search, when there is one. */
  vehicleLabel?: string;
  params: SearchParamsShape;
  sourceHref: string;
}) {
  const wider = reading.wider ?? [];
  const forVehicle = vehicleLabel ? ` for ${vehicleLabel}` : "";
  return (
    <EmptyState
      variant="page"
      icon={<SearchIcon />}
      title={
        reading.part
          ? `No “${reading.part}” listed under ${reading.label}${forVehicle}`
          : `No ${reading.label} parts listed${forVehicle}`
      }
      description="We looked at each listing's brand and title. This is what is listed more widely:"
    >
      {wider.map((option, index) => (
        <Link
          key={option.query}
          href={buildHref(params, { q: option.query })}
          rel="nofollow"
          className={buttonClasses({
            variant: index === 0 ? "primary" : "outline",
          })}
        >
          {option.label} · {partsLabel(option.total)}
        </Link>
      ))}
      <Link href={sourceHref} className={buttonClasses({ variant: "outline" })}>
        Ask us to source it from {reading.label}
      </Link>
    </EmptyState>
  );
}

/**
 * Nothing is listed for the vehicle the buyer named. Says so, and offers the
 * same part for the make and for any vehicle with their counts. Another
 * vehicle's parts are never shown in their place.
 */
export function SearchNoVehicleMatch({
  reading,
  params,
  sourceHref,
}: {
  reading: VehicleReading;
  params: SearchParamsShape;
  sourceHref: string;
}) {
  const wider = reading.wider ?? [];
  return (
    <EmptyState
      variant="page"
      icon={<CarIcon />}
      title={`No “${reading.text}” listed for ${reading.label}`}
      description="We looked in listing titles and compatibility data for this vehicle. The same part is listed more widely:"
    >
      {wider.map((option, index) => (
        <Link
          key={option.query}
          href={buildHref(params, { q: option.query })}
          rel="nofollow"
          className={buttonClasses({
            variant: index === 0 ? "primary" : "outline",
          })}
        >
          {option.label === "any vehicle"
            ? `Any vehicle · ${partsLabel(option.total)}`
            : `${option.label} · ${partsLabel(option.total)}`}
        </Link>
      ))}
      <Link href={sourceHref} className={buttonClasses({ variant: "outline" })}>
        Ask us to source it for {reading.label}
      </Link>
    </EmptyState>
  );
}

/**
 * Says which other names the search also covered, and lets the buyer switch
 * that off. Sellers name the same part differently ("headlamp", "head light"),
 * so these are searched by default; the buyer should still be able to see only
 * listings in their own words.
 */
export function SearchAlsoSearched({
  synonyms,
  off,
  params,
}: {
  synonyms: Array<{ term: string; also: string[] }>;
  off: boolean;
  params: SearchParamsShape;
}) {
  if (off) {
    return (
      <p className="text-xs text-graphite-600">
        Showing only listings that use your exact words.{" "}
        <Link
          href={buildHref(params, { synonyms: undefined })}
          rel="nofollow"
          className="font-semibold text-brand-600 hover:text-brand-700"
        >
          Include other names for the same part
        </Link>
      </p>
    );
  }
  if (synonyms.length === 0) return null;
  return (
    <p className="text-xs text-graphite-600">
      Also searched:{" "}
      {synonyms.map((entry, index) => (
        <span key={entry.term}>
          {index > 0 ? "; " : ""}
          <span className="font-semibold text-slate-900">
            {entry.also.slice(0, 4).join(", ")}
          </span>{" "}
          for “{entry.term}”
        </span>
      ))}
      .{" "}
      <Link
        href={buildHref(params, { synonyms: "off" })}
        rel="nofollow"
        className="font-semibold text-brand-600 hover:text-brand-700"
      >
        Use my exact words only
      </Link>
    </p>
  );
}

/**
 * A descriptive search that matched nothing. Nothing unrelated is shown in
 * its place: the page says which words no listing mentions (or that the words
 * never appear together) and offers the closest shorter searches, each with
 * the number of parts it finds, so the buyer chooses what to give up.
 */
export function SearchNoMatch({
  typed,
  relaxation,
  params,
  inVehicleMode,
}: {
  typed: string;
  relaxation: BrowseRelaxation;
  params: SearchParamsShape;
  inVehicleMode: boolean;
}) {
  const { unknownTerms, alternatives } = relaxation;
  const withoutVehicle = relaxation.withoutVehicle ?? 0;
  const withoutFilters = relaxation.withoutFilters ?? 0;

  // When the same words do match outside the vehicle or the filters, that is
  // the reason, and saying "the words never appear together" would be wrong.
  const reason =
    withoutVehicle > 0
      ? "No part with a compatibility entry for your vehicle matches. Many listings carry no fitment data, so the full catalog may still hold it."
      : withoutFilters > 0
        ? "Nothing matches inside your current filters."
        : unknownTerms.length
          ? `No listing mentions ${quoteList(unknownTerms)}.`
          : alternatives.length
            ? "Each word appears in listings, but no listing has all of them together."
            : "No listing has these words together.";
  const nextStep =
    withoutVehicle > 0 || withoutFilters > 0
      ? ""
      : alternatives.length > 0
        ? " Try one of the closest searches below, or ask us to source the part."
        : " Check the spelling, try a part number, or ask us to source the part.";

  return (
    <EmptyState
      variant="page"
      icon={inVehicleMode ? <CarIcon /> : <SearchIcon />}
      title={`No listing matches “${typed}”`}
      description={`${reason}${nextStep}`}
    >
      {withoutVehicle > 0 && (
        <Link
          href={buildHref(params, { vehicleConfigId: undefined })}
          rel="nofollow"
          className={buttonClasses()}
        >
          Show {partsLabel(withoutVehicle)} without your vehicle
        </Link>
      )}
      {withoutFilters > 0 && (
        <Link
          href={buildHref(
            {
              q: params.q,
              vehicleConfigId: params.vehicleConfigId,
              includeInterchange: params.includeInterchange,
              synonyms: params.synonyms,
            },
            {},
          )}
          rel="nofollow"
          className={buttonClasses({
            variant: withoutVehicle > 0 ? "outline" : "primary",
          })}
        >
          Show {partsLabel(withoutFilters)} without filters
        </Link>
      )}
      {alternatives.length > 0 && (
        <div className="flex w-full flex-col items-center gap-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-graphite-600">
            Closest searches
          </p>
          <ul className="flex flex-wrap items-center justify-center gap-2">
            {alternatives.map((alternative) => (
              <li key={alternative.query}>
                <Link
                  href={buildHref(params, { q: alternative.query })}
                  rel="nofollow"
                  className={buttonClasses({ variant: "outline" })}
                >
                  “{alternative.query}” · {partsLabel(alternative.total)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Link
        href={`/support?category=GENERAL&subject=${encodeURIComponent(`Source request: ${typed}`)}`}
        className={buttonClasses({ variant: "outline" })}
      >
        Ask us to source “{typed}”
      </Link>
      <Link href="/search" className={buttonClasses({ variant: "outline" })}>
        Clear search &amp; filters
      </Link>
    </EmptyState>
  );
}
