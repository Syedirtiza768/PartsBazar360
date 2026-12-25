import Link from "next/link";
import { AlertButton } from "@/components/AlertButton";
import { buttonClasses } from "@repo/ui/button";
import { EmptyState } from "@repo/ui/empty-state";
import { CarIcon, SearchIcon } from "@repo/ui/icons";
import {
  buildHref,
  conditionLabel,
  type SearchParamsShape,
} from "@/lib/filter-params";
import { numberLocale, translator, type Lang, type T } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import type {
  BrandReading,
  BrowseRelaxation,
  VehicleReading,
} from "@/lib/types";

function quoteList(words: string[], t: T): string {
  const quoted = words.map((word) => `“${word}”`);
  if (quoted.length <= 1) return quoted.join("");
  return t("listing.listOr", {
    items: quoted.slice(0, -1).join(t("listing.listSeparator")),
    last: quoted.at(-1) ?? "",
  });
}

/** Counts read as they did in English; Arabic keeps Western digits. */
function countText(total: number, lang: Lang): string {
  return lang === "en" ? total.toLocaleString() : total.toLocaleString(numberLocale(lang));
}

function partsLabel(total: number, t: T, lang: Lang): string {
  return t(total === 1 ? "listing.partsCountOne" : "listing.partsCountMany", { n: countText(total, lang) });
}

/**
 * Results are being shown for an adjusted query. Says what was typed, what is
 * shown instead and why, and lets the buyer make the adjusted query the search.
 */
export async function SearchAdjustedNotice({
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
  const t = translator(await getLang());
  const reason =
    applied.kind === "dropped" && applied.dropped?.length
      ? t("listing.noListingMentions", { words: quoteList(applied.dropped, t) })
      : t("listing.noListingMatchesSentence", { typed });
  return (
    <p
      role="status"
      className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
    >
      {reason} {t("listing.adjustedBefore")}{" "}
      <Link
        href={buildHref(params, { q: applied.query })}
        rel="nofollow"
        className="font-semibold underline underline-offset-2"
      >
        “{applied.query}”
      </Link>{" "}
      {t("listing.adjustedAfter")}
    </p>
  );
}

/**
 * A part number matched nothing, but listed numbers start with it. Offered as
 * choices with their counts; a partial number is never completed for the
 * buyer, because several parts can share its first digits.
 */
export async function SearchNumberSuggestions({
  typed,
  suggestions,
  params,
}: {
  typed: string;
  suggestions: Array<{ number: string; total: number }>;
  params: SearchParamsShape;
}) {
  if (suggestions.length === 0) return null;
  const lang = await getLang();
  const t = translator(lang);
  return (
    <div className="flex w-full flex-col items-center gap-2">
      <p className="text-sm text-graphite-700">
        {t("listing.numbersStartWith")} <span className="ltr-isolate">{typed}</span>
      </p>
      <ul className="flex flex-wrap items-center justify-center gap-2">
        {suggestions.map((suggestion) => (
          <li key={suggestion.number}>
            <Link
              href={buildHref(params, { q: suggestion.number })}
              rel="nofollow"
              className={buttonClasses({ variant: "outline" })}
            >
              <span className="part-number ltr-isolate">{suggestion.number}</span>
              <span className="ms-2">· {partsLabel(suggestion.total, t, lang)}</span>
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
export async function SearchReadAsFilter({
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
  const t = translator(await getLang());
  return (
    <p className="text-sm text-graphite-700">
      {t("listing.readAsFilterBefore", { words })}{" "}
      <span className="font-semibold text-slate-900">
        {conditionLabel(condition, t)}
      </span>{" "}
      {t("listing.readAsFilterAfter")}{" "}
      <Link
        href={buildHref(params, {
          q: typed,
          condition: undefined,
          synonyms: "off",
        })}
        rel="nofollow"
        className="text-link"
      >
        {t("listing.searchAsTyped", { typed })}
      </Link>
    </p>
  );
}

/**
 * The search read a vehicle out of the typed text. Says what it read and what
 * the results are (parts listed for that vehicle, not a fit check), and lets
 * the buyer search the words exactly as typed instead.
 */
export async function SearchReadAsVehicle({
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
  const t = translator(await getLang());
  return (
    <p className="text-sm text-graphite-700">
      {t("listing.readAsVehicleBefore", { words: reading.words.join(" ") })}{" "}
      <span className="font-semibold text-slate-900">{reading.label}</span>
      {t("listing.readAsVehicleAfter")}
      {reading.yearIsPreference && reading.year
        ? ` ${t(bestMatch ? "listing.readYearFirst" : "listing.readYearFirstBestMatch", { year: reading.year })}`
        : ""}
      {reading.preferredWords?.length
        ? ` ${t(bestMatch ? "listing.readWordsFirst" : "listing.readWordsFirstBestMatch", { words: quoteList(reading.preferredWords, t) })}`
        : ""}
      {asTyped && (
        <>
          {" "}
          <Link
            href={buildHref(params, { q: reading.typed, synonyms: "off" })}
            rel="nofollow"
            className="text-link"
          >
            {t("listing.searchAsTyped", { typed: reading.typed })}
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
export async function SearchReadAsBrand({
  reading,
  params,
  bestMatch,
}: {
  reading: BrandReading;
  params: SearchParamsShape;
  /** False when the buyer chose a price or newest order. */
  bestMatch: boolean;
}) {
  const t = translator(await getLang());
  const several = reading.brands.length > 1;
  return (
    <p className="text-sm text-graphite-700">
      {t(several ? "listing.readAsBrandMany" : "listing.readAsBrandOne", { words: reading.words.join(" ") })}{" "}
      <span className="font-semibold text-slate-900">{reading.label}</span>.{" "}
      {several ? t("listing.brandListedMany") : t("listing.brandListedOne")}
      {reading.preferredWords?.length
        ? ` ${t(bestMatch ? "listing.readWordsFirst" : "listing.readWordsFirstBestMatch", { words: quoteList(reading.preferredWords, t) })}`
        : ""}{" "}
      <Link
        href={buildHref(params, { q: reading.typed, synonyms: "off" })}
        rel="nofollow"
        className="text-link"
      >
        {t("listing.searchAsTyped", { typed: reading.typed })}
      </Link>
    </p>
  );
}

/**
 * Nothing is listed under the brand the buyer named. Says so, and offers what
 * is listed if one thing is given up (the brand, or the vehicle), each with
 * its count. Another brand's parts are never shown in their place.
 */
export async function SearchNoBrandMatch({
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
  const lang = await getLang();
  const t = translator(lang);
  const brand = reading.label;
  return (
    <EmptyState heading="h2"
      variant="page"
      icon={<SearchIcon />}
      title={
        reading.part
          ? vehicleLabel
            ? t("listing.noBrandPartVehicle", { part: reading.part, brand, vehicle: vehicleLabel })
            : t("listing.noBrandPart", { part: reading.part, brand })
          : vehicleLabel
            ? t("listing.noBrandPartsVehicle", { brand, vehicle: vehicleLabel })
            : t("listing.noBrandParts", { brand })
      }
      description={t("listing.noBrandHelp")}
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
          {option.label} · {partsLabel(option.total, t, lang)}
        </Link>
      ))}
      <Link href={sourceHref} className={buttonClasses({ variant: "outline" })}>
        {t("listing.askFindFromBrand", { brand })}
      </Link>
    </EmptyState>
  );
}

/**
 * Nothing is listed for the vehicle the buyer named. Says so, and offers the
 * same part for the make and for any vehicle with their counts. Another
 * vehicle's parts are never shown in their place.
 */
export async function SearchNoVehicleMatch({
  reading,
  params,
  sourceHref,
}: {
  reading: VehicleReading;
  params: SearchParamsShape;
  sourceHref: string;
}) {
  const wider = reading.wider ?? [];
  const lang = await getLang();
  const t = translator(lang);
  return (
    <EmptyState heading="h2"
      variant="page"
      icon={<CarIcon />}
      title={t("listing.noVehiclePart", { part: reading.text, vehicle: reading.label })}
      description={t("listing.noVehicleHelp")}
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
            ? `${t("listing.anyVehicle")} · ${partsLabel(option.total, t, lang)}`
            : `${option.label} · ${partsLabel(option.total, t, lang)}`}
        </Link>
      ))}
      <Link href={sourceHref} className={buttonClasses({ variant: "outline" })}>
        {t("listing.askFindForVehicle", { vehicle: reading.label })}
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
export async function SearchAlsoSearched({
  synonyms,
  off,
  params,
}: {
  synonyms: Array<{ term: string; also: string[] }>;
  off: boolean;
  params: SearchParamsShape;
}) {
  if (!off && synonyms.length === 0) return null;
  const t = translator(await getLang());
  if (off) {
    return (
      <p className="text-sm text-graphite-700">
        {t("listing.exactWordsOnly")}{" "}
        <Link
          href={buildHref(params, { synonyms: undefined })}
          rel="nofollow"
          className="text-link"
        >
          {t("listing.includeOtherNames")}
        </Link>
      </p>
    );
  }
  return (
    <p className="text-sm text-graphite-700">
      {t("listing.alsoSearched")}{" "}
      {synonyms.map((entry, index) => (
        <span key={entry.term}>
          {index > 0 ? "; " : ""}
          <span className="font-semibold text-slate-900">
            {entry.also.slice(0, 4).join(", ")}
          </span>{" "}
          {t("listing.alsoSearchedFor", { term: entry.term })}
        </span>
      ))}
      .{" "}
      <Link
        href={buildHref(params, { synonyms: "off" })}
        rel="nofollow"
        className="text-link"
      >
        {t("listing.useExactWords")}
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
export async function SearchNoMatch({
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
  const lang = await getLang();
  const t = translator(lang);

  // When the same words do match outside the vehicle or the filters, that is
  // the reason, and saying "the words never appear together" would be wrong.
  const reason =
    withoutVehicle > 0
      ? t("listing.noMatchReasonVehicle")
      : withoutFilters > 0
        ? t("listing.noMatchReasonFilters")
        : unknownTerms.length
          ? t("listing.noListingMentions", { words: quoteList(unknownTerms, t) })
          : alternatives.length
            ? t("listing.noMatchReasonTogether")
            : t("listing.noMatchReasonWords");
  const nextStep =
    withoutVehicle > 0 || withoutFilters > 0
      ? ""
      : alternatives.length > 0
        ? ` ${t("listing.noMatchNextCloser")}`
        : ` ${t("listing.noMatchNextSpelling")}`;

  return (
    <EmptyState heading="h2"
      variant="page"
      icon={inVehicleMode ? <CarIcon /> : <SearchIcon />}
      title={t("listing.noMatchTitle", { typed })}
      description={`${reason}${nextStep}`}
    >
      {withoutVehicle > 0 && (
        <Link
          href={buildHref(params, { vehicleConfigId: undefined })}
          rel="nofollow"
          className={buttonClasses()}
        >
          {t(withoutVehicle === 1 ? "listing.showWithoutVehicleOne" : "listing.showWithoutVehicleMany", { n: countText(withoutVehicle, lang) })}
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
          {t(withoutFilters === 1 ? "listing.showWithoutFiltersOne" : "listing.showWithoutFiltersMany", { n: countText(withoutFilters, lang) })}
        </Link>
      )}
      {alternatives.length > 0 && (
        <div className="flex w-full flex-col items-center gap-2">
          <p className="text-sm text-graphite-700">
            {t("listing.closestSearches")}
          </p>
          <ul className="flex flex-wrap items-center justify-center gap-2">
            {alternatives.map((alternative) => (
              <li key={alternative.query}>
                <Link
                  href={buildHref(params, { q: alternative.query })}
                  rel="nofollow"
                  className={buttonClasses({ variant: "outline" })}
                >
                  “{alternative.query}” · {partsLabel(alternative.total, t, lang)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Link
        href={`/support?category=GENERAL&subject=${encodeURIComponent(`Please find: ${typed}`)}`}
        className={buttonClasses({ variant: "outline" })}
      >
        {t("listing.askFindTyped", { typed })}
      </Link>
      <AlertButton query={typed} />
      <Link href="/search" className={buttonClasses({ variant: "outline" })}>
        {t("listing.browseAllParts")}
      </Link>
    </EmptyState>
  );
}
