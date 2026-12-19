/**
 * Query-time synonyms for the buyer browse search.
 *
 * Listings are written by many sellers: one says "headlamp", another "head
 * light"; a UK seller says "bonnet" and a US one "hood". The browse query
 * matched only the buyer's own words, so "number plate light" found nothing
 * while "license plate light" found 26 parts.
 *
 * The curated groups in `query/automotive-vocabulary.ts` were only used by
 * the newer `/v1/search` route. This reads them for the route the storefront
 * actually calls. Nothing is indexed differently: the buyer's phrase is
 * matched as typed, and listings that use an equivalent phrase are added.
 *
 * Also handles run-together words: "landcruiser" and "land cruiser",
 * "controlarm" and "control arm".
 */
import {
  MAKE_LOOKUP,
  MODEL_LOOKUP,
  SYNONYM_GROUPS,
} from './query/automotive-vocabulary';

export interface SynonymSegment {
  /** The buyer's own word or phrase, lower-cased. */
  term: string;
  /** Equivalent words or phrases, without the term itself. */
  variants: string[];
}

export interface SynonymAnalysis {
  segments: SynonymSegment[];
  /** The query's other words, in order. */
  rest: string[];
}

/**
 * Words that mean several things on their own. A buyer who types one gets
 * its equivalents ("damper" also finds shock absorbers), but a search for the
 * unambiguous name never pulls these in: "shock absorber" must not add every
 * tailgate strut and vibration damper, "fender" every wing mirror, "trunk"
 * every CV boot. Found by running the groups against the live index.
 */
const ONE_WAY_TERMS: ReadonlySet<string> = new Set([
  'boot',
  'cat',
  'damper',
  'guard',
  'indicator',
  'rotor',
  'steering',
  'strut',
  'wing',
]);

/** A query longer than this is not expanded. */
const MAX_TOKENS = 12;
/** At most this many phrases of a query are expanded. */
const MAX_SEGMENTS = 3;

/** Lower-cased words, split the way the index's analyzer splits them. */
function tokenise(text: string): string[] {
  return String(text ?? '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

const normalise = (text: string): string => tokenise(text).join(' ');

/** Phrase (normalised) → every equivalent phrase, itself included. */
const EQUIVALENTS: ReadonlyMap<string, readonly string[]> = (() => {
  const map = new Map<string, Set<string>>();
  const link = (members: string[]) => {
    const merged = new Set<string>();
    for (const member of members) {
      merged.add(member);
      for (const known of map.get(member) ?? []) merged.add(known);
    }
    for (const member of merged) map.set(member, merged);
  };

  for (const group of SYNONYM_GROUPS) {
    const members = [...new Set(group.map(normalise).filter(Boolean))];
    if (members.length > 1) link(members);
  }

  // Run-together forms. Only a phrase and its own compact spelling are
  // linked: "land rover" and "landrover", never "land rover" and "range
  // rover", which the make table also lists as aliases of one make.
  const phrases = new Set<string>();
  for (const group of SYNONYM_GROUPS)
    for (const term of group) phrases.add(normalise(term));
  for (const key of MODEL_LOOKUP.keys()) phrases.add(normalise(key));
  for (const key of MAKE_LOOKUP.keys()) phrases.add(normalise(key));
  for (const phrase of phrases) {
    const words = phrase.split(' ');
    if (words.length < 2 || words.length > 3) continue;
    // A phrase with a number in it ("is 250", "3 series") is left alone:
    // "is250" exists, but so do part numbers that merely look like it.
    if (words.some((word) => /\p{N}/u.test(word))) continue;
    const compact = words.join('');
    if (compact.length < 6) continue;
    link([phrase, compact]);
  }

  const frozen = new Map<string, readonly string[]>();
  for (const [key, members] of map) frozen.set(key, [...members]);
  return frozen;
})();

const MAX_PHRASE_WORDS = Math.max(
  1,
  ...[...EQUIVALENTS.keys()].map((key) => key.split(' ').length),
);

/**
 * Finds the words and phrases of a query that have equivalents. The longest
 * phrase wins, so "wing mirror" is read as a mirror and not as a wing.
 */
export function analyseSynonyms(q: string): SynonymAnalysis {
  const tokens = tokenise(q);
  if (tokens.length === 0 || tokens.length > MAX_TOKENS)
    return { segments: [], rest: tokens };

  const segments: SynonymSegment[] = [];
  const rest: string[] = [];
  const seen = new Set<string>();
  let i = 0;
  while (i < tokens.length) {
    let matched = 0;
    if (segments.length < MAX_SEGMENTS) {
      for (
        let size = Math.min(MAX_PHRASE_WORDS, tokens.length - i);
        size >= 1;
        size--
      ) {
        const phrase = tokens.slice(i, i + size).join(' ');
        const equivalents = EQUIVALENTS.get(phrase);
        if (!equivalents) continue;
        if (!seen.has(phrase)) {
          seen.add(phrase);
          segments.push({
            term: phrase,
            variants: equivalents.filter(
              (variant) => variant !== phrase && !ONE_WAY_TERMS.has(variant),
            ),
          });
        }
        matched = size;
        break;
      }
    }
    if (matched) {
      i += matched;
    } else {
      rest.push(tokens[i]);
      i += 1;
    }
  }
  return { segments, rest };
}

/**
 * The equivalents worth showing to a buyer: run-together spellings
 * ("brakepads", "rearlamp") are searched but not listed when the spaced
 * form is already there.
 */
export function displayVariants(segment: SynonymSegment): string[] {
  const spaced = new Set(
    [segment.term, ...segment.variants]
      .filter((phrase) => phrase.includes(' '))
      .map((phrase) => phrase.replace(/ /g, '')),
  );
  return segment.variants.filter((variant) => !spaced.has(variant));
}
