/**
 * Browse search with the vehicle and the brand read out of the typed query.
 *
 * `readVehicleQuery` splits "nissan sunny door handle" into the vehicle and
 * the part; `readBrandQuery` does the same for "brembo brake pads". This runs
 * the search for the part inside what was read and decides what to say when
 * that finds nothing.
 *
 * The order matters. A buyer who named a car wants parts for that car, so the
 * vehicle is the last thing given up and it is never given up silently:
 *
 *  1. the part, for the vehicle. Anything found is the answer.
 *  2. nothing found: is the part listed for the make, or for any vehicle? If
 *     so the page says nothing is listed for the vehicle and offers those,
 *     with their counts. No other vehicle's parts are shown in their place.
 *  3. not listed anywhere either: the wording is the problem, so the usual
 *     spelling and shorter-search help runs, still inside the vehicle.
 *
 * When only a make was read the order of 2 and 3 is reversed. A make covers
 * thousands of listings, so an empty result there is a problem with the
 * words ("genuine toyota oil filter": no title says "genuine"), and the
 * stated shorter search inside the make is more use than leaving the make.
 *
 * A brand follows the same three steps. Nothing under the brand: the page
 * says so and offers the part under any brand (and, with a vehicle, the brand
 * for any vehicle), each with its count. Another brand's parts are never
 * shown in its place.
 */

import type { BrowseResult, OpenSearchService } from './opensearch.service';
import { readBrandQuery, type BrandReading } from './query/brand-reading.util';
import {
  readVehicleQuery,
  type VehicleLexicon,
  type VehicleReading,
} from './query/vehicle-reading.util';

type BrowseOptions = Parameters<OpenSearchService['browseParts']>[0];

/** A wider search offered when nothing matches, with the count it returns. */
export interface WiderSearch {
  label: string;
  query: string;
  total: number;
}

/** What the buyer is told about the reading. The search clause stays here. */
export interface VehicleReadingSummary {
  typed: string;
  /** The part, as searched. Also the search with the vehicle removed. */
  text: string;
  label: string;
  make: string;
  model?: string;
  chassis?: string;
  year?: number;
  /** The typed words read as the vehicle. */
  words: string[];
  /** True when the typed year only orders the results. */
  yearIsPreference: boolean;
  /** Typed words that only order the results ("oem", "genuine"). */
  preferredWords?: string[];
  /**
   * Present when nothing is listed for the vehicle: the same part for the
   * make, and for any vehicle, each with the count a search for it returns.
   */
  wider?: WiderSearch[];
}

export interface BrandReadingSummary {
  /** The search as typed. */
  typed: string;
  /** The search with the brand removed: the vehicle words and the part. */
  text: string;
  /** The part alone, with the vehicle and the brand removed. May be empty. */
  part: string;
  /** "Brembo", or "Bosch or Brembo". */
  label: string;
  brands: string[];
  /** The typed words read as the brand. */
  words: string[];
  /** Typed words that only order the results ("oem", "genuine"). */
  preferredWords?: string[];
  /**
   * Present when nothing is listed under the brand: the same part under any
   * brand, and the brand for any vehicle, each with the count it returns.
   */
  wider?: WiderSearch[];
}

type ReadResult = BrowseResult & {
  vehicleReading?: VehicleReadingSummary;
  brandReading?: BrandReadingSummary;
};

export function summariseReading(
  reading: VehicleReading,
  wider?: WiderSearch[],
): VehicleReadingSummary {
  return {
    typed: reading.typed,
    text: reading.text,
    label: reading.label,
    make: reading.make,
    ...(reading.model ? { model: reading.model } : {}),
    ...(reading.chassis ? { chassis: reading.chassis } : {}),
    ...(reading.year != null ? { year: reading.year } : {}),
    words: reading.words,
    yearIsPreference: reading.yearIsPreference,
    ...(reading.preferredWords.length
      ? { preferredWords: reading.preferredWords }
      : {}),
    ...(wider?.length ? { wider } : {}),
  };
}

const joined = (...parts: Array<string | undefined>) =>
  parts
    .map((part) => String(part ?? '').trim())
    .filter(Boolean)
    .join(' ');

function summariseBrand(
  typed: string,
  brand: BrandReading,
  vehicle: VehicleReading | null,
  wider?: WiderSearch[],
): BrandReadingSummary {
  return {
    typed,
    text: joined(vehicle?.words.join(' '), brand.text),
    part: brand.text,
    label: brand.label,
    brands: brand.brands,
    words: brand.words,
    ...(brand.preferredWords.length
      ? { preferredWords: brand.preferredWords }
      : {}),
    ...(wider?.length ? { wider } : {}),
  };
}

/**
 * Shorter searches and corrected spellings are worked out for the part text.
 * The buyer is shown them as whole searches, so the words that were read go
 * back on: "oil filter" found inside Toyota is offered as "toyota oil
 * filter", which reads back to the same scope and the same count.
 */
function withReadWords<T extends BrowseResult>(result: T, prefix: string): T {
  const relaxation = result.relaxation;
  if (!relaxation) return result;
  const whole = (query: string) => `${prefix} ${query}`.trim();
  return {
    ...result,
    relaxation: {
      ...relaxation,
      ...(relaxation.applied
        ? {
            applied: {
              ...relaxation.applied,
              query: whole(relaxation.applied.query),
            },
          }
        : {}),
      alternatives: relaxation.alternatives.map((alternative) => ({
        ...alternative,
        query: whole(alternative.query),
      })),
    },
  };
}

/** A count, with no spelling help: what a search for exactly this returns. */
async function countOf(
  search: Pick<OpenSearchService, 'browseParts'>,
  options: BrowseOptions,
): Promise<number> {
  const result = await search.browseParts({
    ...options,
    relaxOnNoMatch: false,
    includeFacets: false,
    page: 1,
    limit: 1,
  });
  return result.searchFailed ? 0 : result.total;
}

function chosen(value: string | string[] | undefined): boolean {
  return (Array.isArray(value) ? value : [value]).some((entry) =>
    String(entry ?? '').trim(),
  );
}

export async function browsePartsReadingQuery(
  search: Pick<OpenSearchService, 'browseParts'>,
  options: BrowseOptions,
  /** Null when the vehicle catalogue is not available: no vehicle is read. */
  lexicon: VehicleLexicon | null,
): Promise<ReadResult> {
  const typed = String(options.q ?? '').trim();
  // "Use my exact words" switches the reading off with the synonyms.
  const reads = !!typed && options.includeSynonyms !== false;
  const vehicle =
    reads &&
    lexicon &&
    // A vehicle chosen in the picker is already the scope.
    !String(options.vehicleConfigId ?? '').trim()
      ? readVehicleQuery(typed, lexicon)
      : null;
  const brand =
    reads &&
    // A brand chosen in the filters is already the scope.
    !chosen(options.brand)
      ? readBrandQuery(vehicle ? vehicle.text : typed)
      : null;

  if (brand) {
    const withBrand = await browseBrand(search, options, typed, vehicle, brand);
    if (withBrand) return withBrand;
  }
  if (vehicle) return browseVehicle(search, options, vehicle);
  return search.browseParts(options);
}

async function browseVehicle(
  search: Pick<OpenSearchService, 'browseParts'>,
  options: BrowseOptions,
  reading: VehicleReading,
): Promise<ReadResult> {
  const prefix = reading.words.join(' ');
  const scoped: BrowseOptions = {
    ...options,
    q: reading.text,
    vehicleScope: reading.scope,
  };
  // A make alone: spelling and shorter-search help first, inside the make.
  const makeAlone = !reading.makeOnly;
  const strict = await search.browseParts({
    ...scoped,
    ...(makeAlone ? {} : { relaxOnNoMatch: false }),
  });
  // A failed search is reported as it is, not explained.
  if (strict.total > 0 || strict.searchFailed) {
    return {
      ...withReadWords(strict, prefix),
      vehicleReading: summariseReading(reading),
    };
  }

  // A make alone, and shorter searches inside it have results: offer those.
  // They keep the make, which is more use than leaving it.
  if (makeAlone && strict.relaxation?.alternatives?.length) {
    return {
      ...withReadWords(strict, prefix),
      vehicleReading: summariseReading(reading),
    };
  }

  const wider: WiderSearch[] = [];
  if (reading.makeOnly) {
    const total = await countOf(search, {
      ...options,
      q: reading.text,
      vehicleScope: reading.makeOnly.scope,
    });
    if (total > 0) {
      wider.push({
        label: reading.makeOnly.label,
        query: reading.makeOnly.query,
        total,
      });
    }
  }
  const anyVehicle = await countOf(search, { ...options, q: reading.text });
  if (anyVehicle > 0) {
    wider.push({
      label: 'any vehicle',
      query: reading.text,
      total: anyVehicle,
    });
  }
  if (wider.length) {
    return {
      ...withReadWords(strict, prefix),
      vehicleReading: summariseReading(reading, wider),
    };
  }

  // The part is not listed for any vehicle under these words.
  const helped = makeAlone ? strict : await search.browseParts(scoped);
  return {
    ...withReadWords(helped, prefix),
    vehicleReading: summariseReading(reading),
  };
}

/**
 * The search with a brand read out of it, and a vehicle too when one was
 * typed. Returns null when the brand should not be read after all: the buyer
 * typed nothing but a brand and nothing is listed under it, so its name is
 * searched as words, as it was before brands were read.
 */
async function browseBrand(
  search: Pick<OpenSearchService, 'browseParts'>,
  options: BrowseOptions,
  typed: string,
  vehicle: VehicleReading | null,
  brand: BrandReading,
): Promise<ReadResult | null> {
  const part = brand.text;
  const vehicleWords = vehicle?.words.join(' ');
  const brandWords = brand.words.join(' ');
  const prefix = joined(vehicleWords, brandWords);
  const vehicleScope = vehicle
    ? {
        filter: vehicle.scope.filter,
        boosts: [...vehicle.scope.boosts, ...brand.scope.boosts],
      }
    : undefined;
  const scoped: BrowseOptions = {
    ...options,
    q: part || undefined,
    vehicleScope,
    brandScope: brand.scope,
  };
  const readings = (wider?: WiderSearch[]) => ({
    ...(vehicle ? { vehicleReading: summariseReading(vehicle) } : {}),
    brandReading: summariseBrand(typed, brand, vehicle, wider),
  });

  const strict = await search.browseParts({ ...scoped, relaxOnNoMatch: false });
  if (strict.total > 0 || strict.searchFailed) {
    return { ...withReadWords(strict, prefix), ...readings() };
  }
  if (!part && !vehicle) return null;

  // Nothing under the brand. What is listed if one thing is given up?
  const wider: WiderSearch[] = [];
  const offer = async (
    label: string,
    query: string,
    scopes: Pick<BrowseOptions, 'vehicleScope' | 'brandScope'>,
  ) => {
    const total = await countOf(search, {
      ...options,
      q: part || undefined,
      ...scopes,
    });
    if (total > 0) wider.push({ label, query, total });
  };
  if (vehicle && part) {
    await offer(`Any brand, for ${vehicle.label}`, joined(vehicleWords, part), {
      vehicleScope: vehicle.scope,
    });
  }
  if (vehicle) {
    await offer(`${brand.label}, for any vehicle`, joined(brandWords, part), {
      brandScope: brand.scope,
    });
  }
  if (part) {
    await offer(vehicle ? 'Any brand, for any vehicle' : 'Any brand', part, {});
  }
  if (wider.length) {
    return { ...withReadWords(strict, prefix), ...readings(wider) };
  }
  // A vehicle and a brand with no part, and nothing under the brand at all.
  if (!part) return null;

  // The part is not listed under any brand with these words: the wording is
  // the problem, so the spelling and shorter-search help runs, inside what
  // was read.
  const helped = await search.browseParts(scoped);
  return { ...withReadWords(helped, prefix), ...readings() };
}
