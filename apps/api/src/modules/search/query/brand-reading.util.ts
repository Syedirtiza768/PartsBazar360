/**
 * Reading a product brand out of a buyer's search.
 *
 * "brembo brake pads" asks for brake pads made by Brembo. The search treated
 * "brembo" as one more word that had to appear in the listing title, so a
 * Brembo part whose title does not repeat the brand was not found, and a
 * spelling the catalogue does not use found almost nothing: on 2026-12-12
 * "lemfoerder" returned 4 of the 1,426 Lemförder parts.
 *
 * This module finds a brand from the reviewed list (`product-brands.ts`) in
 * the typed text, leaves the rest as the part, and builds the clause that
 * keeps results to that brand.
 *
 * "That brand" means the listing's brand is the one typed, or its title names
 * it. Many listings carry no brand (25,229 of the visible parts), and a used
 * original part made by Bosch is listed under the car's make, so the title
 * counts too. It is a search scope and says nothing about who made the part
 * beyond what the listing says.
 *
 * Vehicle makes are not read here. "toyota oil filter" is a vehicle, read by
 * `readVehicleQuery`, which runs first; this reads what it left.
 */

import { analyseBrowseIdentifiers } from '../browse-identifiers.util';
import { PRODUCT_BRANDS, type ProductBrand } from './product-brands';
import {
  ORIGIN_WORDS,
  READING_STOPWORDS,
  prefer,
  vehicleKey,
} from './vehicle-reading.util';

export interface BrandScope {
  /** Keeps results to listings of the brand. */
  filter: any;
  /** Score-only preferences. Never change which parts match. */
  boosts: any[];
}

export interface BrandReading {
  /** The text the brand was read from. */
  typed: string;
  /** What is left to search for as text: the part. Empty for a brand alone. */
  text: string;
  /** The brands, as shown to the buyer, in the order typed. */
  brands: string[];
  /** "Bosch", or "Bosch or Brembo" when two were typed. */
  label: string;
  /** The typed words that were read as the brand. */
  words: string[];
  /** Typed words that only order the results: "oem", "genuine". */
  preferredWords: string[];
  scope: BrandScope;
}

/** Several brands in one search are alternatives, as in the brand filter. */
const MAX_BRANDS = 3;

/** Joining words left over once the brand is taken out ("pads by brembo"). */
const BRAND_STOPWORDS = new Set([...READING_STOPWORDS, 'by', 'from', 'brand']);

interface Form {
  keys: string[];
  brand: ProductBrand;
}

/** Typed forms by their first word, longest form first. */
const FORMS_BY_FIRST_WORD: ReadonlyMap<string, Form[]> = (() => {
  const index = new Map<string, Form[]>();
  for (const brand of PRODUCT_BRANDS) {
    for (const typed of brand.typed) {
      const keys = typed.split(' ').map(vehicleKey).filter(Boolean);
      if (keys.length === 0) continue;
      const list = index.get(keys[0]) ?? [];
      list.push({ keys, brand });
      index.set(keys[0], list);
    }
  }
  for (const list of index.values()) {
    list.sort((a, b) => b.keys.length - a.keys.length);
  }
  return index;
})();

const any = (clauses: any[]) =>
  clauses.length === 1
    ? clauses[0]
    : { bool: { should: clauses, minimum_should_match: 1 } };

/** The listing's brand is this one, or its title names it. */
function brandClause(brand: ProductBrand): any {
  const listed = [...new Set(brand.listed ?? brand.typed)];
  const inField = listed.map((phrase) => ({
    match_phrase: { brand: { query: phrase, _name: 'brand_field' } },
  }));
  const inTitle = listed.map((phrase) => ({
    match_phrase: { title: { query: phrase, _name: 'brand_title' } },
  }));
  const either = any([...inField, ...inTitle]);
  if (!brand.notInTitle?.length) return either;
  return {
    bool: {
      must: [either],
      must_not: brand.notInTitle.flatMap((phrase) => [
        { match_phrase: { title: phrase } },
        { match_phrase: { brand: phrase } },
      ]),
    },
  };
}

export function readBrandQuery(typed: string): BrandReading | null {
  const tokens = String(typed ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((raw) => ({ raw, key: vehicleKey(raw) }));
  if (tokens.length === 0 || tokens.length > 12) return null;
  // A part number in the search: the number is the search, leave it alone.
  if (analyseBrowseIdentifiers(typed).partNumbers.length > 0) return null;

  const taken = new Set<number>();
  const found: Array<{ brand: ProductBrand; at: number; length: number }> = [];
  for (let i = 0; i < tokens.length && found.length < MAX_BRANDS; i++) {
    if (taken.has(i)) continue;
    const form = (FORMS_BY_FIRST_WORD.get(tokens[i].key) ?? []).find(
      ({ keys }) =>
        i + keys.length <= tokens.length &&
        keys.every((key, j) => tokens[i + j].key === key),
    );
    if (!form) continue;
    for (let j = i; j < i + form.keys.length; j++) taken.add(j);
    found.push({ brand: form.brand, at: i, length: form.keys.length });
  }
  if (found.length === 0) return null;

  const left = tokens.filter(
    (token, index) => !taken.has(index) && !BRAND_STOPWORDS.has(token.key),
  );
  // Words about a part's origin order the results; they are not required in
  // the title (see ORIGIN_WORDS).
  const isOriginWord = (token: { key: string }) => ORIGIN_WORDS.has(token.key);
  let preferredWords = left.filter(isOriginWord).map((token) => token.raw);
  let text = left
    .filter((token) => !isOriginWord(token))
    .map((token) => token.raw)
    .join(' ');
  // "genuine bosch": with no part to order, the word is the search.
  if (!text && preferredWords.length) {
    text = preferredWords.join(' ');
    preferredWords = [];
  }

  const brands = [...new Set(found.map(({ brand }) => brand))];
  return {
    typed: String(typed).trim(),
    text,
    brands: brands.map((brand) => brand.name),
    label: brands.map((brand) => brand.name).join(' or '),
    words: found.map(({ at, length }) =>
      tokens
        .slice(at, at + length)
        .map((token) => token.raw)
        .join(' '),
    ),
    preferredWords,
    scope: {
      filter: any(brands.map(brandClause)),
      boosts: preferredWords.map((word) =>
        prefer({ match: { title: word.toLowerCase() } }, 50, 'preferred_word'),
      ),
    },
  };
}
