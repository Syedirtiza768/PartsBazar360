/**
 * Browse search with the vehicle read out of the typed query.
 *
 * `readVehicleQuery` splits "nissan sunny door handle" into the vehicle and
 * the part. This runs the search for the part inside the vehicle's scope and
 * decides what to say when that finds nothing.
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
 */

import type { BrowseResult, OpenSearchService } from './opensearch.service';
import {
  readVehicleQuery,
  type VehicleLexicon,
  type VehicleReading,
} from './query/vehicle-reading.util';

type BrowseOptions = Parameters<OpenSearchService['browseParts']>[0];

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
  wider?: Array<{ label: string; query: string; total: number }>;
}

export function summariseReading(
  reading: VehicleReading,
  wider?: VehicleReadingSummary['wider'],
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

/**
 * Shorter searches and corrected spellings are worked out for the part text.
 * The buyer is shown them as whole searches, so the vehicle words go back on:
 * "oil filter" found inside Toyota is offered as "toyota oil filter", which
 * reads back to the same scope and the same count.
 */
function withVehicleWords<T extends BrowseResult>(
  result: T,
  reading: VehicleReading,
): T {
  const relaxation = result.relaxation;
  if (!relaxation) return result;
  const prefix = reading.words.join(' ');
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

export async function browsePartsReadingVehicle(
  search: Pick<OpenSearchService, 'browseParts'>,
  options: BrowseOptions,
  /** Null when the vehicle catalogue is not available: nothing is read. */
  lexicon: VehicleLexicon | null,
): Promise<BrowseResult & { vehicleReading?: VehicleReadingSummary }> {
  const typed = String(options.q ?? '').trim();
  const reading =
    typed &&
    lexicon &&
    // "Use my exact words" switches the reading off with the synonyms.
    options.includeSynonyms !== false &&
    // A vehicle chosen in the picker is already the scope.
    !String(options.vehicleConfigId ?? '').trim()
      ? readVehicleQuery(typed, lexicon)
      : null;
  if (!reading) return search.browseParts(options);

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
      ...withVehicleWords(strict, reading),
      vehicleReading: summariseReading(reading),
    };
  }

  // A make alone, and shorter searches inside it have results: offer those.
  // They keep the make, which is more use than leaving it.
  if (makeAlone && strict.relaxation?.alternatives?.length) {
    return {
      ...withVehicleWords(strict, reading),
      vehicleReading: summariseReading(reading),
    };
  }

  const countOf = async (extra: Partial<BrowseOptions>) => {
    const result = await search.browseParts({
      ...options,
      q: reading.text,
      ...extra,
      relaxOnNoMatch: false,
      includeFacets: false,
      page: 1,
      limit: 1,
    });
    return result.searchFailed ? 0 : result.total;
  };
  const wider: NonNullable<VehicleReadingSummary['wider']> = [];
  if (reading.makeOnly) {
    const total = await countOf({ vehicleScope: reading.makeOnly.scope });
    if (total > 0) {
      wider.push({
        label: reading.makeOnly.label,
        query: reading.makeOnly.query,
        total,
      });
    }
  }
  const anyVehicle = await countOf({ vehicleScope: undefined });
  if (anyVehicle > 0) {
    wider.push({
      label: 'any vehicle',
      query: reading.text,
      total: anyVehicle,
    });
  }
  if (wider.length) {
    return {
      ...withVehicleWords(strict, reading),
      vehicleReading: summariseReading(reading, wider),
    };
  }

  // The part is not listed for any vehicle under these words.
  const helped = makeAlone ? strict : await search.browseParts(scoped);
  return {
    ...withVehicleWords(helped, reading),
    vehicleReading: summariseReading(reading),
  };
}
