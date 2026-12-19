/**
 * What to do when a descriptive buyer query matches nothing.
 *
 * The old rule retried the query requiring half of its words. For a
 * three-word query that meant ONE word, so "iphone 15 case" returned 490
 * "related" parts and "tesla cybertruck windshield" returned 607 Tesla
 * fenders, with no word about what had been dropped.
 *
 * The rule here is stated to the buyer at every step:
 *
 *  1. Fix a spelling the catalogue does not know ("hedlight" -> "headlight")
 *     when the corrected query has results. Shown as "showing results for".
 *  2. Leave out words no listing mentions ("cybertruck"), but only when no
 *     spelling fix was on offer for them, the words that remain are the
 *     larger part of the query, and they still match together. Shown as
 *     "no listing mentions ...".
 *  3. Otherwise show nothing, and offer the closest shorter searches with
 *     their counts so the buyer chooses what to give up.
 *
 * Nothing in this file talks to the index. The service supplies counts and
 * spelling options and asks these functions what they mean.
 */

/** Words that carry no search meaning of their own. */
export const STOP_WORDS: ReadonlySet<string> = new Set([
  'a',
  'an',
  'and',
  'for',
  'in',
  'of',
  'on',
  'the',
  'to',
  'with',
]);

/** A query longer than this is analysed on its first terms only. */
export const MAX_RELAXATION_TERMS = 8;
/** At or below this many listings a word is rare enough to be a typo. */
const RARE_TERM_COUNT = 5;
const MIN_SPELLING_SCORE = 0.75;
const MIN_SPELLING_FREQ = 20;
const MIN_SPELLING_LENGTH = 4;
export const MAX_ALTERNATIVES = 3;

export interface SpellingOption {
  text: string;
  freq: number;
  score: number;
}

export interface Correction {
  from: string;
  to: string;
}

export interface RelaxationCandidate {
  query: string;
  /** Words of the typed query this candidate leaves out. */
  dropped: string[];
}

export interface RelaxationAlternative extends RelaxationCandidate {
  total: number;
}

export interface AppliedRelaxation {
  kind: 'spelling' | 'dropped';
  /** The query the shown results are for. */
  query: string;
  corrections?: Correction[];
  dropped?: string[];
}

/**
 * The query as the index sees it: lower-cased words split on anything that
 * is not a letter or digit, in order, without repeats or filler words.
 */
export function queryTerms(q: string): string[] {
  const seen = new Set<string>();
  const terms: string[] = [];
  for (const raw of String(q ?? '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)) {
    if (!raw || STOP_WORDS.has(raw) || seen.has(raw)) continue;
    seen.add(raw);
    terms.push(raw);
    if (terms.length >= MAX_RELAXATION_TERMS) break;
  }
  return terms;
}

export function isNumericTerm(term: string): boolean {
  return /^\p{N}+$/u.test(term);
}

/**
 * Spelling fixes worth offering. A word qualifies only when the catalogue
 * barely knows it and a near spelling is common: "mercedez" appears in one
 * listing (a seller's own typo) and "mercedes" in 8,445.
 */
export function pickCorrections(
  terms: string[],
  counts: Map<string, number>,
  options: Map<string, SpellingOption[]>,
): Correction[] {
  const corrections: Correction[] = [];
  for (const term of terms) {
    if (term.length < MIN_SPELLING_LENGTH || isNumericTerm(term)) continue;
    const count = counts.get(term) ?? 0;
    if (count > RARE_TERM_COUNT) continue;
    const best = (options.get(term) ?? []).find(
      (option) =>
        option.text !== term &&
        option.score >= MIN_SPELLING_SCORE &&
        option.freq >= Math.max(MIN_SPELLING_FREQ, count * MIN_SPELLING_FREQ),
    );
    if (best) corrections.push({ from: term, to: best.text });
  }
  return corrections;
}

export function applyCorrections(
  terms: string[],
  corrections: Correction[],
): string {
  const map = new Map(corrections.map((c) => [c.from, c.to]));
  return terms.map((term) => map.get(term) ?? term).join(' ');
}

/** Every way of leaving `dropCount` words out of `terms`, order kept. */
export function dropVariants(
  terms: string[],
  dropCount: number,
): RelaxationCandidate[] {
  const keep = terms.length - dropCount;
  if (dropCount < 1 || keep < 1) return [];
  const variants: RelaxationCandidate[] = [];
  const walk = (start: number, picked: number[]) => {
    if (picked.length === keep) {
      const kept = new Set(picked);
      variants.push({
        query: picked.map((i) => terms[i]).join(' '),
        dropped: terms.filter((_, i) => !kept.has(i)),
      });
      return;
    }
    for (let i = start; i < terms.length; i++) walk(i + 1, [...picked, i]);
  };
  walk(0, []);
  return variants;
}

/**
 * Whether leaving out the unknown words still answers the question asked.
 * Numbers (years, sizes) do not count either way: "iphone 15 case" is not
 * mostly understood just because "15" and "case" appear somewhere.
 */
export function knownWordsCarryTheQuery(
  terms: string[],
  unknown: string[],
): boolean {
  const unknownSet = new Set(unknown);
  const words = terms.filter((term) => !isNumericTerm(term));
  const unknownWords = words.filter((term) => unknownSet.has(term)).length;
  const knownWords = words.length - unknownWords;
  return knownWords > unknownWords;
}

/**
 * The shorter searches to offer, best first: giving up a number (a year)
 * costs the buyer least, then whichever search finds the most.
 */
export function rankAlternatives(
  candidates: RelaxationAlternative[],
  limit = MAX_ALTERNATIVES,
): RelaxationAlternative[] {
  const seen = new Set<string>();
  return candidates
    .filter(
      (candidate) =>
        candidate.total > 0 &&
        // A bare number ("15", "2018") is not a search worth offering.
        candidate.query.split(' ').some((term) => term && !isNumericTerm(term)),
    )
    .sort((a, b) => {
      const aNumeric = a.dropped.length > 0 && a.dropped.every(isNumericTerm);
      const bNumeric = b.dropped.length > 0 && b.dropped.every(isNumericTerm);
      if (aNumeric !== bNumeric) return aNumeric ? -1 : 1;
      return (
        a.dropped.length - b.dropped.length ||
        b.total - a.total ||
        a.query.localeCompare(b.query)
      );
    })
    .filter((candidate) => {
      if (seen.has(candidate.query)) return false;
      seen.add(candidate.query);
      return true;
    })
    .slice(0, limit);
}
