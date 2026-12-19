/**
 * Reading a condition word out of a buyer's search.
 *
 * "used alternator" is a request for alternators that are used. The search
 * treated "used" as a word that must appear in the listing title, so on
 * 2026-12-10 it found 84 parts while 247 used alternators were listed, and
 * "used bumper bmw x5" returned 663 loosely matched parts where 42 were real.
 *
 * This reads the condition word, removes it from the text and names the
 * condition, so the storefront can apply the ordinary Condition filter and
 * show it as a chip the buyer can remove. Nothing is guessed: only the words
 * listed here are read, a few phrases where the word means something else are
 * left alone, and a search that names two different conditions is left as
 * typed.
 */

export type QueryCondition = "NEW" | "USED" | "REMANUFACTURED" | "REFURBISHED";

export interface QueryConditionReading {
  condition: QueryCondition;
  /** The words that were read as the condition, as typed (lower-cased). */
  words: string;
  /** The search with those words removed. */
  query: string;
}

/** Longest phrases first, so "brand new" is read whole. */
const CONDITION_PHRASES: ReadonlyArray<[string, QueryCondition]> = [
  ["brand new", "NEW"],
  ["second hand", "USED"],
  ["secondhand", "USED"],
  ["remanufactured", "REMANUFACTURED"],
  ["reconditioned", "REFURBISHED"],
  ["refurbished", "REFURBISHED"],
  ["brandnew", "NEW"],
  ["rebuilt", "REMANUFACTURED"],
  ["refurb", "REFURBISHED"],
  ["reman", "REMANUFACTURED"],
  ["used", "USED"],
  ["new", "NEW"],
];

/**
 * "new" before one of these is part of a name or describes the model, not
 * the part's condition: New Beetle, New Holland, "new shape Corolla".
 */
const NEW_IS_NOT_CONDITION_BEFORE = new Set([
  "beetle",
  "holland",
  "yorker",
  "shape",
  "model",
  "style",
  "type",
  "generation",
  "version",
  "edition",
  "age",
  "era",
]);
/** "like new" and "as new" describe a used part. */
const NEW_IS_NOT_CONDITION_AFTER = new Set(["like", "as"]);
/** "used for", "used in": describing what a part is for. */
const USED_IS_NOT_CONDITION_BEFORE = new Set([
  "for",
  "in",
  "on",
  "with",
  "by",
  "to",
]);

function tokenise(q: string): string[] {
  return String(q ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

const bare = (word: string | undefined) =>
  String(word ?? "")
    .toLowerCase()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

/**
 * The condition a search names, or `null` when it names none, names two, or
 * would leave nothing to search for.
 */
export function readConditionFromQuery(q: string): QueryConditionReading | null {
  const tokens = tokenise(q);
  if (tokens.length < 2 || tokens.length > 16) return null;

  const keep: boolean[] = tokens.map(() => true);
  const found: Array<{ condition: QueryCondition; words: string }> = [];

  let i = 0;
  while (i < tokens.length) {
    let matched = 0;
    for (const [phrase, condition] of CONDITION_PHRASES) {
      const parts = phrase.split(" ");
      if (i + parts.length > tokens.length) continue;
      if (!parts.every((part, offset) => bare(tokens[i + offset]) === part))
        continue;
      const previous = bare(tokens[i - 1]);
      const next = bare(tokens[i + parts.length]);
      if (phrase === "new") {
        if (NEW_IS_NOT_CONDITION_BEFORE.has(next)) break;
        if (NEW_IS_NOT_CONDITION_AFTER.has(previous)) break;
      }
      if (phrase === "used" && USED_IS_NOT_CONDITION_BEFORE.has(next)) break;
      found.push({ condition, words: phrase });
      for (let offset = 0; offset < parts.length; offset++)
        keep[i + offset] = false;
      matched = parts.length;
      break;
    }
    i += matched || 1;
  }

  const first = found[0];
  if (!first) return null;
  const conditions = new Set(found.map((entry) => entry.condition));
  // "new or used alternator" is not a request for one condition.
  if (conditions.size !== 1) return null;

  const rest = tokens.filter((_, index) => keep[index]);
  // Connectors left dangling by the removal ("alternator - used").
  const query = rest
    .filter((token) => bare(token).length > 0)
    .join(" ")
    .trim();
  if (!/[\p{L}\p{N}]{2,}/u.test(query)) return null;

  return {
    condition: first.condition,
    words: [...new Set(found.map((entry) => entry.words))].join(", "),
    query,
  };
}
