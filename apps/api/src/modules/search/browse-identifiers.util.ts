/**
 * Identifier handling for the buyer browse route (`GET /search/parts`).
 *
 * Why this exists: the route used to normalise the WHOLE query string and probe
 * one field with it. That only worked when the buyer typed a bare number, and
 * only on documents that carry `normalizedPartNumbers` — about a quarter of the
 * live `canonical_parts` index on 2026-12-10. Live results before this file:
 *
 *   5211960481        -> the part
 *   52119-60481       -> nothing
 *   OEM 5211960481    -> nothing
 *   a 212 820 01 39   -> six other Mercedes numbers
 *   ZZ99-000-XX1      -> 170 "related" parts for a number that does not exist
 *
 * The fix is query-side so it needs no reindex: find the identifiers inside
 * the query, then probe the fields every document does carry (`oeNumbers`,
 * `manufacturerPartNumber.keyword`) in a separator-insensitive way.
 *
 * Matching stays exact apart from separators and case. Identifiers are never
 * fuzzy-matched (docs/MOTOR_PARTS_CATALOG_ARCHITECTURE.md §7.3).
 */

import { CHASSIS_CODES, MODEL_LOOKUP } from './query/automotive-vocabulary';
import {
  extractPartNumberCandidatesDetailed,
  normalizePartNumber,
  partNumberVariants,
} from './query/part-number.util';

/**
 * Words buyers put around a number that say nothing about the part. They are
 * ignored when deciding whether a query is "just a number", so "OEM
 * 5211960481" and "part no 5211960481" behave like the bare number.
 */
const IDENTIFIER_FILLER = new Set([
  'oem',
  'oe',
  'genuine',
  'original',
  'part',
  'parts',
  'no',
  'no.',
  'number',
  'num',
  'pn',
  'p/n',
  'ref',
  'sku',
  'code',
  '#',
]);

/**
 * A candidate shorter than this is as likely to be a model or trim ("RAV4",
 * "LX570", "C200", "320i") as a part number. Short candidates are still
 * probed, but they never switch the query into identifier-only mode.
 */
const STRONG_IDENTIFIER_LENGTH = 6;

/** Longest identifier we build a separator-insensitive pattern for. */
const MAX_PATTERN_LENGTH = 24;

export interface BrowseIdentifiers {
  /** Normalised candidates found in the query, in the order typed. */
  partNumbers: string[];
  /** Every normalised form worth an exact probe (candidates + variants). */
  probes: string[];
  /**
   * True when the query is identifiers and filler words only. The caller
   * requires every descriptive token and does not relax, so an unknown number
   * returns a clean zero instead of loosely related parts.
   */
  identifierOnly: boolean;
}

function isVehicleToken(token: string): boolean {
  const key = token.toLowerCase();
  return Boolean(CHASSIS_CODES[key]) || MODEL_LOOKUP.has(key);
}

export function analyseBrowseIdentifiers(raw: string): BrowseIdentifiers {
  const text = String(raw ?? '').trim();
  const partNumbers: string[] = [];
  let unclaimedTokens = 0;

  // A pasted list ("5211960481, A2128200139") is several lookups. Splitting on
  // list separators first stops two adjacent numbers being joined into one.
  for (const segment of text.split(/[,;\n\r\t]+/)) {
    const tokens = segment.trim().split(/\s+/).filter(Boolean);
    if (!tokens.length) continue;

    const candidates = extractPartNumberCandidatesDetailed(segment).filter(
      (candidate) =>
        // "W221", "F-150" and "911" have part-number shape but name a vehicle.
        !(
          candidate.tokenIndices.length === 1 &&
          isVehicleToken(tokens[candidate.tokenIndices[0]] ?? '')
        ),
    );

    const consumed = new Set<number>();
    for (const candidate of candidates) {
      if (!partNumbers.includes(candidate.value)) {
        partNumbers.push(candidate.value);
      }
      for (const index of candidate.tokenIndices) consumed.add(index);
    }
    tokens.forEach((token, index) => {
      if (consumed.has(index)) return;
      if (IDENTIFIER_FILLER.has(token.toLowerCase().replace(/[:#]+$/, ''))) {
        return;
      }
      unclaimedTokens++;
    });
  }

  const probes: string[] = [];
  for (const number of partNumbers) {
    for (const variant of partNumberVariants(number)) {
      if (!probes.includes(variant)) probes.push(variant);
    }
  }

  const hasStrongIdentifier = partNumbers.some(
    (number) => number.length >= STRONG_IDENTIFIER_LENGTH,
  );

  return {
    partNumbers,
    probes,
    identifierOnly: hasStrongIdentifier && unclaimedTokens === 0,
  };
}

/**
 * Lucene regular expression matching `normalized` with any run of separators
 * between its characters, for `keyword` fields that store the number as the
 * seller wrote it ("52119-0K510", "A 212 737 01 16", "02.31.265").
 *
 * Returns null for values too short to be distinctive or too long to be a
 * part number, so the caller simply omits the clause.
 */
export function separatorInsensitivePattern(normalized: string): string | null {
  const value = normalizePartNumber(normalized);
  if (
    value.length < STRONG_IDENTIFIER_LENGTH ||
    value.length > MAX_PATTERN_LENGTH
  ) {
    return null;
  }
  // `value` is A-Z0-9 only, so only the separator class needs escaping.
  return value.split('').join('[ \\._/\\-]*');
}
