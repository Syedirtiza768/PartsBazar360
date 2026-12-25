/**
 * Placing a listing in a storefront category from its title.
 *
 * More than half the range arrives without a usable category: the import
 * guesses one of ten broad words by substring ("Trim" contains "rim", so a
 * pillar trim became "Wheels") and never sets the group, so those parts sit
 * under "Other" or "General" and outside every category page. The PIM's own
 * category does not help: the pushed listing carries it empty for nine parts
 * in ten.
 *
 * The title does name the part. This reads the part name out of it with the
 * table in `category-rules.ts` and returns the storefront category and group.
 *
 * Rules, in order:
 *  - Whole words only, on a normalised title. No stemming and no fuzziness.
 *  - The name with the most words wins, so "brake pad wear sensor" beats
 *    "brake pad". A general name ("trim cover", "front door", marked "~" in
 *    the table) loses to any specific name, even a shorter one ("bumper
 *    trim", "speaker"), and decides only when nothing specific is named. Between
 *    equals the one later in the title wins, because English puts the part
 *    last ("door window motor").
 *  - Text after "with" or "for" describes what comes with the part or the car
 *    it fits, so it is read only when the text before it names nothing.
 *  - A title that names no part returns null. An unplaced part stays where it
 *    is; it is never put in a catch-all.
 */

import { CATEGORY_RULES } from "./category-rules";

export interface CategoryPlacement {
  category: string;
  categoryGroup: string;
  /** The words in the title that decided it. */
  matched: string;
}

interface IndexedTerm {
  category: string;
  categoryGroup: string;
  words: number;
  /** Two points a word, less three for a general name ("trim cover"). */
  score: number;
}

const TERMS = new Map<string, IndexedTerm>();
let LONGEST = 1;
for (const [categoryGroup, category, names] of CATEGORY_RULES) {
  for (const name of names.split("|")) {
    // "~" marks a general name: it loses to a specific name of the same length.
    const general = name.trim().startsWith("~");
    const term = name.trim().replace(/^~/, "");
    if (!term) continue;
    const words = term.split(" ").length;
    if (words > LONGEST) LONGEST = words;
    // First row to claim a name keeps it, so the table reads top to bottom.
    if (!TERMS.has(term)) {
      TERMS.set(term, { category, categoryGroup, words, score: words * 2 - (general ? 3 : 0) });
    }
  }
}

const GROUP_OF_CATEGORY = new Map<string, string>();
for (const [categoryGroup, category] of CATEGORY_RULES) {
  GROUP_OF_CATEGORY.set(categoryGroup.toLowerCase(), categoryGroup);
  if (!GROUP_OF_CATEGORY.has(category.toLowerCase())) {
    GROUP_OF_CATEGORY.set(category.toLowerCase(), categoryGroup);
  }
}

/**
 * The group a storefront category belongs to ("Brake Pads" → "Brakes"), or
 * null for a name the storefront does not use. A group name returns itself.
 */
export function groupForCategory(category: unknown): string | null {
  return GROUP_OF_CATEGORY.get(String(category ?? "").trim().toLowerCase()) ?? null;
}

/** Groups that mean "not placed": the import's fallbacks, never a real shelf. */
const UNPLACED_GROUPS = new Set(["", "general", "other", "universal", "uncategorized", "uncategorised"]);

/** True when a part has no real category group. */
export function isUnplacedCategory(categoryGroup: unknown): boolean {
  return UNPLACED_GROUPS.has(String(categoryGroup ?? "").trim().toLowerCase());
}

/** SEAT is a make. "Seat Leon Bracket" is not a seat. */
const SEAT_MODELS = new Set([
  "ibiza", "leon", "ateca", "arona", "toledo", "altea", "alhambra", "cordoba", "exeo", "mii", "tarraco", "inca", "arosa",
]);

/** Lowercase, fold accents, keep letters, digits and "/" ("a/c"). */
export function normalizeCategoryTitle(title: unknown): string {
  return String(title ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9/]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const CLAUSE = /\s(?:with|w|w\/|for|incl|including|fits)\s/;

function bestMatch(words: string[]): CategoryPlacement | null {
  let best: { term: string; hit: IndexedTerm; end: number } | null = null;
  for (let start = 0; start < words.length; start++) {
    const max = Math.min(LONGEST, words.length - start);
    for (let length = max; length >= 1; length--) {
      const term = words.slice(start, start + length).join(" ");
      const hit = TERMS.get(term);
      if (!hit) continue;
      if (term === "seat" && SEAT_MODELS.has(words[start + 1] ?? "")) continue;
      const end = start + length;
      if (!best || hit.score > best.hit.score || (hit.score === best.hit.score && end > best.end)) {
        best = { term, hit, end };
      }
      // The longest name at this position is found; shorter ones inside it lose.
      break;
    }
  }
  return best
    ? { category: best.hit.category, categoryGroup: best.hit.categoryGroup, matched: best.term }
    : null;
}

/** The category a title places a part in, or null when it names no part. */
export function placeByTitle(title: unknown): CategoryPlacement | null {
  const normalized = normalizeCategoryTitle(title);
  if (!normalized) return null;
  const padded = ` ${normalized} `;
  const cut = padded.search(CLAUSE);
  if (cut > 0) {
    const head = bestMatch(padded.slice(0, cut).trim().split(" "));
    if (head) return head;
  }
  return bestMatch(normalized.split(" "));
}

export interface PlacedCategory {
  category: string | null;
  categoryGroup: string | null;
  /** "stored" when the part already had a real group; "title" when read from the title. */
  source: "stored" | "title" | "none";
  matched?: string;
}

/**
 * The category a part should carry. A part that already has a real group
 * keeps it: this only fills a gap and never overrules stored data.
 */
export function placeCategory(part: {
  title?: unknown;
  category?: unknown;
  categoryGroup?: unknown;
}): PlacedCategory {
  const category = String(part.category ?? "").trim() || null;
  const categoryGroup = String(part.categoryGroup ?? "").trim() || null;
  if (!isUnplacedCategory(categoryGroup)) return { category, categoryGroup, source: "stored" };
  const placed = placeByTitle(part.title);
  if (!placed) return { category, categoryGroup, source: "none" };
  return { category: placed.category, categoryGroup: placed.categoryGroup, source: "title", matched: placed.matched };
}

/** Every category group the placement can return. Stable, for tests and docs. */
export function placementGroups(): string[] {
  return [...new Set(CATEGORY_RULES.map((rule) => rule[0]))].sort();
}
