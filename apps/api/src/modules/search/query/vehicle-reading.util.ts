/**
 * Reading a vehicle out of a buyer's search.
 *
 * "mercedes w222 headlight" is a request for headlights for one car. The
 * search treated every word as text that must appear in the listing title, so
 * on 2026-12-11 it found neither the S500 and S550 headlights that do not say
 * "W222", nor anything at all for "camry 2019 radiator" (no radiator title
 * says 2019), and "nissan sunny door handle" showed Murano and Altima handles
 * without saying that none is listed for a Sunny.
 *
 * This module finds the make, model, chassis code and year in the typed text,
 * leaves the rest as the part being searched for, and builds the clause that
 * keeps results to listings for that vehicle.
 *
 * What "for that vehicle" means here is "listed for": the title names the
 * model, or the part has a compatibility row for one of its configurations.
 * It is a search scope, never a statement that a part fits. Fit labels still
 * come only from the approved sources.
 *
 * Nothing is guessed. Only makes, models and chassis codes from the reviewed
 * vocabulary or from the vehicle catalogue are read, a few words that are also
 * part names are left alone, and the reading is returned to the buyer so it
 * can be shown and removed.
 */

import { expandVehicleMakeFilterValues } from '../../catalog-import/catalog-identity.util';
import { analyseBrowseIdentifiers } from '../browse-identifiers.util';
import {
  CHASSIS_CODES,
  MAKE_ALIASES,
  MAKE_LOOKUP,
  MODEL_LOOKUP,
  SYNONYM_INDEX,
  multiWordKeys,
  type ChassisCode,
} from './automotive-vocabulary';
import { formatModelLabel } from './query-parser';

// ─── The catalogue the reading leans on ─────────────────────────────────────

export interface LexiconConfiguration {
  id: string;
  startYear: number | null;
  endYear: number | null;
}

export interface LexiconModelInput {
  name: string;
  configurations: LexiconConfiguration[];
}

export interface LexiconMakeInput {
  name: string;
  models: LexiconModelInput[];
}

interface LexiconModel {
  key: string;
  name: string;
  configurations: LexiconConfiguration[];
}

interface LexiconMake {
  key: string;
  name: string;
  models: Map<string, LexiconModel>;
}

/** Lower-case letters and digits only: "S-Class" and "s class" are one key. */
export function vehicleKey(name: string): string {
  return String(name ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Makes and models that have parts, with their configurations. Built from the
 * vehicle picker's catalogue. An empty lexicon still reads the reviewed
 * vocabulary; it just cannot add compatibility rows to the scope.
 */
export class VehicleLexicon {
  private readonly makes = new Map<string, LexiconMake>();
  /** A designation such as "c200" or "is250", when one make only uses it. */
  private readonly uniqueDesignations = new Map<
    string,
    { makeKey: string; modelKey: string }
  >();

  constructor(input: LexiconMakeInput[] = []) {
    const owners = new Map<string, Set<string>>();
    for (const make of input) {
      const key = vehicleKey(make.name);
      if (!key) continue;
      let entry = this.makes.get(key);
      if (!entry) {
        entry = { key, name: make.name, models: new Map() };
        this.makes.set(key, entry);
      }
      for (const model of make.models) {
        const modelKey = vehicleKey(model.name);
        if (!modelKey) continue;
        const existing = entry.models.get(modelKey);
        if (existing) {
          existing.configurations.push(...model.configurations);
        } else {
          entry.models.set(modelKey, {
            key: modelKey,
            name: model.name,
            configurations: [...model.configurations],
          });
        }
        if (isDesignationKey(modelKey)) {
          const set = owners.get(modelKey) ?? new Set<string>();
          set.add(key);
          owners.set(modelKey, set);
        }
      }
    }
    for (const [modelKey, makeKeys] of owners) {
      if (makeKeys.size === 1) {
        this.uniqueDesignations.set(modelKey, {
          makeKey: [...makeKeys][0],
          modelKey,
        });
      }
    }
  }

  get size(): number {
    return this.makes.size;
  }

  make(canonical: string): LexiconMake | undefined {
    return this.makes.get(vehicleKey(canonical));
  }

  model(canonicalMake: string, modelKey: string): LexiconModel | undefined {
    return this.make(canonicalMake)?.models.get(modelKey);
  }

  designation(
    token: string,
  ): { make: LexiconMake; model: LexiconModel } | undefined {
    const found = this.uniqueDesignations.get(vehicleKey(token));
    if (!found) return undefined;
    const make = this.makes.get(found.makeKey);
    const model = make?.models.get(found.modelKey);
    return make && model ? { make, model } : undefined;
  }
}

/** "c200", "is250", "528i", "lx570": letters and digits, four to seven long. */
function isDesignationKey(key: string): boolean {
  return (
    key.length >= 4 && key.length <= 7 && /[a-z]/.test(key) && /\d/.test(key)
  );
}

// ─── Words that are also part names ─────────────────────────────────────────

/**
 * Models read only when their make is typed too. Each is also an ordinary
 * word, a part name or a size: "pilot bearing", "leaf spring", "battery
 * charger", "M5 bolt", "LS engine".
 */
const MODEL_NEEDS_MAKE = new Set([
  'accent',
  'atlas',
  'beetle',
  'challenger',
  'charger',
  'compass',
  'cooper',
  'defender',
  'discovery',
  'eclipse',
  'edge',
  'escape',
  'expedition',
  'explorer',
  'fit',
  'focus',
  'fusion',
  'golf',
  'journey',
  'juke',
  'leaf',
  'legacy',
  'pilot',
  'polo',
  'ram',
  'ranger',
  'rio',
  'rogue',
  'soul',
  'transit',
  'versa',
  'm3',
  'm4',
  'm5',
  '911',
  '370z',
]);

/** Short names for a model the catalogue lists under a longer one. */
const MODEL_SAME_AS: Readonly<Record<string, string>> = {
  'Toyota|prado': 'landcruiserprado',
};

/** A model word followed by one of these is the part, not the car. */
const MODEL_THEN_PART: Readonly<Record<string, readonly string[]>> = {
  leaf: ['spring', 'springs'],
  pilot: ['bearing', 'bushing', 'light', 'lamp'],
  spark: ['plug', 'plugs', 'coil'],
  fit: ['kit'],
  focus: ['lens'],
  edge: ['trim', 'guard', 'protector'],
  transit: ['bolt'],
};

/** Catalogue model names that are body styles or plain words, never read. */
const GENERIC_MODEL_KEYS = new Set([
  'van',
  'panel',
  'delivery',
  'coupe',
  'cabriolet',
  'cabrio',
  'quattro',
  'pickup',
  'sport',
  'sedan',
  'wagon',
  'truck',
  'bus',
  'worker',
  'expert',
  'crew',
  'combi',
  'classic',
  'series',
  'hybrid',
  'electric',
  'turbo',
]);

/**
 * Joining words. Once the vehicle is taken out of "brake pads for toyota
 * camry", a leftover "for" would have to appear in the listing title.
 */
export const READING_STOPWORDS = new Set([
  'a',
  'an',
  'for',
  'of',
  'the',
  'to',
  'with',
  'in',
  'on',
  'my',
  'fits',
  'suits',
]);

/**
 * Words that say where a part comes from. Sellers rarely put them in a title:
 * a used original part is genuine without saying so. Before the vehicle was
 * read out of a search these words could be skipped (any three of four words
 * matched); with the make gone from the text they became required, and
 * "oem bmw water pump" fell from 132 listings to the 2 whose titles say OEM.
 * Inside a reading they order the results and are not required. The
 * Genuine / Aftermarket filter is the way to narrow by origin.
 */
export const ORIGIN_WORDS = new Set(['oem', 'oe', 'genuine', 'original']);

/** Reviewed model name by make and key, to know which names need their make. */
const CURATED_MODEL = new Map<string, string>();
for (const [name, entry] of MODEL_LOOKUP) {
  const key = `${entry.make}|${vehicleKey(name)}`;
  if (!CURATED_MODEL.has(key)) CURATED_MODEL.set(key, name);
}

const MULTIWORD_MAKES = multiWordKeys(MAKE_LOOKUP.keys());
const MULTIWORD_MODELS = multiWordKeys(MODEL_LOOKUP.keys());

/** Single-word vocabulary terms: a catalogue model spelt like one is a part. */
const PART_WORDS: ReadonlySet<string> = (() => {
  const words = new Set<string>();
  for (const term of SYNONYM_INDEX.keys()) {
    if (!term.includes(' ')) words.add(term);
  }
  return words;
})();

// ─── The reading ────────────────────────────────────────────────────────────

export interface VehicleScope {
  /** Keeps results to listings for the vehicle. */
  filter: any;
  /** Score-only preferences (a typed year). Never change which parts match. */
  boosts: any[];
}

export interface VehicleReading {
  /** The search as typed. */
  typed: string;
  /** What is left to search for as text: the part. */
  text: string;
  make: string;
  model?: string;
  chassis?: string;
  year?: number;
  /** "Mercedes-Benz S-Class (W222)". */
  label: string;
  /** The typed words that were read as the vehicle. */
  words: string[];
  /** True when a typed year only orders the results (see `scope.boosts`). */
  yearIsPreference: boolean;
  /** Typed words that only order the results: "oem", "genuine". */
  preferredWords: string[];
  scope: VehicleScope;
  /** The same part for the make alone, when a model or chassis was read. */
  makeOnly?: { label: string; query: string; scope: VehicleScope };
}

interface Token {
  raw: string;
  lower: string;
}

function tokenise(q: string): Token[] {
  return String(q ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((raw) => ({
      raw,
      lower: raw.toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9]+$/gi, ''),
    }));
}

/** Index of `phrase` (space-separated words) in the unclaimed tokens, or -1. */
function findPhrase(
  tokens: Token[],
  taken: Set<number>,
  phrase: string,
): number {
  const words = phrase.split(' ');
  for (let i = 0; i + words.length <= tokens.length; i++) {
    let ok = true;
    for (let j = 0; j < words.length; j++) {
      if (taken.has(i + j) || tokens[i + j].lower !== words[j]) {
        ok = false;
        break;
      }
    }
    if (ok) return i;
  }
  return -1;
}

function claim(taken: Set<number>, start: number, length: number) {
  for (let i = start; i < start + length; i++) taken.add(i);
}

/**
 * A preference: every listing that matches is ranked above every listing that
 * does not, whatever their text scores. Text relevance tops out near 30 for
 * these searches, so the weights are set well above it. It never changes
 * which listings match.
 */
export const prefer = (query: any, weight: number, name: string) => ({
  constant_score: { filter: query, boost: weight, _name: name },
});

const any = (clauses: any[]) =>
  clauses.length === 1
    ? clauses[0]
    : { bool: { should: clauses, minimum_should_match: 1 } };

/** The make named in the title, or carried in the part's make field. */
function makeEvidence(make: string): any {
  const titles = [make.toLowerCase(), ...(MAKE_ALIASES[make] ?? [])];
  return any([
    {
      terms: {
        'makes.keyword': expandVehicleMakeFilterValues([make]),
        _name: 'vehicle_make',
      },
    },
    ...[...new Set(titles)].map((alias) => ({
      match_phrase: { title: { query: alias, _name: 'vehicle_make' } },
    })),
  ]);
}

/** Spellings of a model name to look for in a title. */
function modelPhrases(...names: Array<string | undefined>): string[] {
  const out = new Set<string>();
  for (const name of names) {
    const base = String(name ?? '')
      .toLowerCase()
      .trim();
    if (!base) continue;
    out.add(base);
    if (base.includes('-')) out.add(base.replace(/-/g, ' '));
    // "is250" is also written "is 250".
    const split = base.match(/^([a-z]{1,3})(\d{2,3}[a-z]{0,2})$/);
    if (split) out.add(`${split[1]} ${split[2]}`);
  }
  return [...out];
}

/**
 * Model designations that belong to a model line: C200 and C63 AMG to the
 * C-Class, 528i to the 5 Series, IS250 to the Lexus IS. Three makes name their
 * cars this way; no other is expanded.
 */
function lineMembers(
  make: string,
  modelKey: string,
): { memberOf: (key: string) => boolean; titlePattern: string } | null {
  if (make === 'Mercedes-Benz') {
    const match = modelKey.match(/^([a-z]{1,3})class$/);
    if (!match) return null;
    const prefix = match[1];
    return {
      memberOf: (key) =>
        key.startsWith(prefix) && /\d/.test(key[prefix.length] ?? ''),
      titlePattern: `${prefix}[0-9]{2,3}[a-z]{0,3}`,
    };
  }
  if (make === 'BMW') {
    const match = modelKey.match(/^([1-8])series$/);
    if (!match) return null;
    const digit = match[1];
    return {
      memberOf: (key) => new RegExp(`^${digit}\\d{2}[a-z]`).test(key),
      titlePattern: `${digit}[0-9]{2}[a-z]{1,3}`,
    };
  }
  if (make === 'Lexus') {
    if (!/^[a-z]{2}$/.test(modelKey)) return null;
    return {
      memberOf: (key) =>
        key.startsWith(modelKey) && /\d/.test(key[modelKey.length] ?? ''),
      titlePattern: `${modelKey}[0-9]{3}[a-z]{0,2}`,
    };
  }
  return null;
}

function covers(
  config: LexiconConfiguration,
  from: number,
  to: number,
  currentYear: number,
): boolean {
  if (config.startYear == null) return false;
  const end = config.endYear ?? currentYear;
  return config.startYear <= to && Math.max(end, config.startYear) >= from;
}

/** Elasticsearch caps a terms list well above this; a model has a few hundred. */
const MAX_SCOPE_CONFIGURATIONS = 4000;

export function readVehicleQuery(
  typed: string,
  lexicon: VehicleLexicon = new VehicleLexicon(),
  currentYear: number = new Date().getFullYear(),
): VehicleReading | null {
  const tokens = tokenise(typed);
  if (tokens.length < 2 || tokens.length > 12) return null;
  const taken = new Set<number>();
  const vehicleWords: Array<{ at: number; length: number }> = [];
  const take = (at: number, length: number) => {
    claim(taken, at, length);
    vehicleWords.push({ at, length });
  };

  // 1. Chassis code. Two-character codes ("b8") need their make typed.
  let chassisCode: ChassisCode | undefined;
  let chassisAt = -1;
  for (let i = 0; i < tokens.length; i++) {
    const code = CHASSIS_CODES[tokens[i].lower];
    if (code) {
      chassisCode = code;
      chassisAt = i;
      break;
    }
  }

  // 2. Make, longest alias first ("land rover" before "rover").
  let make: string | undefined;
  for (const phrase of MULTIWORD_MAKES) {
    const at = findPhrase(tokens, taken, phrase);
    if (at >= 0) {
      make = MAKE_LOOKUP.get(phrase);
      take(at, phrase.split(' ').length);
      break;
    }
  }
  if (!make) {
    for (let i = 0; i < tokens.length; i++) {
      if (taken.has(i) || i === chassisAt) continue;
      const found = MAKE_LOOKUP.get(tokens[i].lower);
      if (found) {
        make = found;
        take(i, 1);
        break;
      }
    }
  }
  const makeTyped = !!make;
  // "Range Rover" names the make and is one of its models: read both.
  let aliasModel: { key: string; name: string } | undefined;
  if (make && vehicleWords.length) {
    const { at, length } = vehicleWords[0];
    const aliasKey = vehicleKey(
      tokens
        .slice(at, at + length)
        .map((token) => token.lower)
        .join(''),
    );
    const found =
      aliasKey !== vehicleKey(make)
        ? lexicon.make(make)?.models.get(aliasKey)
        : undefined;
    if (found) aliasModel = { key: found.key, name: found.name };
  }
  // ...and the longer model that starts with it: "range rover sport".
  if (aliasModel && make) {
    const { at, length } = vehicleWords[0];
    for (const extra of [2, 1]) {
      const end = at + length + extra;
      if (end > tokens.length) continue;
      let free = true;
      for (let i = at + length; i < end; i++) if (taken.has(i)) free = false;
      if (!free) continue;
      const longer = lexicon.make(make)?.models.get(
        vehicleKey(
          tokens
            .slice(at, end)
            .map((token) => token.lower)
            .join(''),
        ),
      );
      if (!longer) continue;
      aliasModel = { key: longer.key, name: longer.name };
      take(at + length, extra);
      break;
    }
  }

  if (chassisCode) {
    const short = tokens[chassisAt].lower.length < 3;
    if ((short && !makeTyped) || (makeTyped && chassisCode.make !== make)) {
      chassisCode = undefined;
      chassisAt = -1;
    } else {
      make = chassisCode.make;
      take(chassisAt, 1);
    }
  }

  // 3. Model.
  let modelKey: string | undefined;
  let modelName: string | undefined;
  const followedByPartWord = (word: string, at: number, length: number) =>
    (MODEL_THEN_PART[word] ?? []).includes(tokens[at + length]?.lower ?? '');

  // 3a. The make's own catalogue models, longest name first: this is where
  //     "is 250", "c200", "528i" and "land cruiser prado" are found.
  const lexMake = make ? lexicon.make(make) : undefined;
  if (lexMake) {
    search: for (const span of [3, 2, 1]) {
      for (let i = 0; i + span <= tokens.length; i++) {
        let free = true;
        for (let j = i; j < i + span; j++) if (taken.has(j)) free = false;
        if (!free) continue;
        const key = vehicleKey(
          tokens
            .slice(i, i + span)
            .map((token) => token.lower)
            .join(''),
        );
        const candidate = lexMake.models.get(key);
        if (!candidate) continue;
        if (GENERIC_MODEL_KEYS.has(key) || PART_WORDS.has(key)) continue;
        if (key.length < 2) continue;
        // The catalogue holds every model ever imported, including names that
        // are ordinary words (Toyota "Blade", "Will", "Crown"). A single word
        // with no digit in it is read only directly after the make, which is
        // how a model is typed: "toyota crown headlight" yes, "toyota wiper
        // blade" no. The same goes for a bare number ("audi 100").
        const designation = /[a-z]/.test(key) && /\d/.test(key);
        if (span === 1 && !designation && !(makeTyped && taken.has(i - 1)))
          continue;
        if (span === 1 && followedByPartWord(key, i, 1)) continue;
        modelKey = key;
        modelName = candidate.name;
        take(i, span);
        break search;
      }
    }
  }

  // 3b. The reviewed model list.
  if (!modelKey) {
    const allowed = (entry: { make: string; model: string } | undefined) =>
      !!entry &&
      (!make || entry.make === make) &&
      (makeTyped || !!chassisCode || !MODEL_NEEDS_MAKE.has(entry.model));
    for (const phrase of MULTIWORD_MODELS) {
      const entry = MODEL_LOOKUP.get(phrase);
      if (!allowed(entry)) continue;
      const at = findPhrase(tokens, taken, phrase);
      if (at < 0) continue;
      make ??= entry!.make;
      modelKey = vehicleKey(entry!.model);
      modelName = formatModelLabel(entry!.model);
      take(at, phrase.split(' ').length);
      break;
    }
    if (!modelKey) {
      for (let i = 0; i < tokens.length; i++) {
        if (taken.has(i)) continue;
        const entry = MODEL_LOOKUP.get(tokens[i].lower);
        if (!allowed(entry)) continue;
        // Two-letter names ("is", "es", "tt") are words too: make required.
        if (!makeTyped && !chassisCode && /^[a-z]{1,2}$/.test(tokens[i].lower))
          continue;
        if (followedByPartWord(tokens[i].lower, i, 1)) continue;
        make ??= entry!.make;
        modelKey = vehicleKey(entry!.model);
        modelName = formatModelLabel(entry!.model);
        take(i, 1);
        break;
      }
    }
  }

  if (!modelKey && aliasModel) {
    modelKey = aliasModel.key;
    modelName = aliasModel.name;
  }

  // 3c. A designation only one make uses ("c200 control arm", "lx570 bumper").
  if (!modelKey && !make) {
    for (let i = 0; i < tokens.length; i++) {
      if (taken.has(i)) continue;
      const found = lexicon.designation(tokens[i].lower);
      if (!found) continue;
      const canonical =
        MAKE_LOOKUP.get(found.make.name.toLowerCase()) ?? found.make.name;
      make = canonical;
      modelKey = found.model.key;
      modelName = found.model.name;
      take(i, 1);
      break;
    }
  }

  if (!make) return null;

  // A chassis code names its model line. With no model typed that line is the
  // model; with one of its designations typed ("c200 w205") the search still
  // covers the whole line, because a W205 part is listed under any of them,
  // and the typed designation only orders the results.
  let preferredDesignation: string | undefined;
  // False when another model was typed beside the code ("jetta mk6"): the
  // code is then looked for in titles and its years are not used.
  let chassisIsTheModel = false;
  if (chassisCode?.model) {
    const lineKey = vehicleKey(chassisCode.model);
    if (!modelKey) {
      modelKey = lineKey;
      modelName = formatModelLabel(chassisCode.model);
      chassisIsTheModel = true;
    } else if (modelKey === lineKey) {
      chassisIsTheModel = true;
    } else if (lineMembers(make, lineKey)?.memberOf(modelKey)) {
      preferredDesignation = modelKey;
      modelKey = lineKey;
      chassisIsTheModel = true;
    }
  }
  // A short name buyers use for a model the catalogue files under a longer
  // one: "prado" is the Land Cruiser Prado.
  const longName = modelKey ? MODEL_SAME_AS[`${make}|${modelKey}`] : undefined;
  // The short name is still looked for in titles.
  let shortKey: string | undefined;
  if (
    longName &&
    !lexicon.model(make, modelKey!) &&
    lexicon.model(make, longName)
  ) {
    shortKey = modelKey;
    modelKey = longName;
  }
  const catalogueModel = modelKey ? lexicon.model(make, modelKey) : undefined;
  if (catalogueModel && !preferredDesignation) modelName = catalogueModel.name;

  // 4. One model year, read only beside a model or chassis code. With a make
  //    alone ("toyota 2019 radiator") it stays a search word.
  let year: number | undefined;
  if (modelKey || chassisCode) {
    const yearTokens = tokens
      .map((token, index) => ({ token, index }))
      .filter(
        ({ token, index }) =>
          !taken.has(index) && /^(19[89]\d|20\d{2})$/.test(token.lower),
      );
    if (yearTokens.length === 1) {
      const value = Number(yearTokens[0].token.lower);
      if (value <= currentYear + 1) {
        year = value;
        take(yearTokens[0].index, 1);
      }
    }
  }

  // 5. What is left is the part. Words about the part's origin order the
  //    results instead of being required in the title (see ORIGIN_WORDS).
  const left = tokens.filter(
    (token, index) => !taken.has(index) && !READING_STOPWORDS.has(token.lower),
  );
  const rest = left.filter((token) => !ORIGIN_WORDS.has(token.lower));
  const preferredWords = left
    .filter((token) => ORIGIN_WORDS.has(token.lower))
    .map((token) => token.raw);
  if (!rest.some((token) => /[a-z]/.test(token.lower))) return null;
  const text = rest.map((token) => token.raw).join(' ');
  const wordBoosts = preferredWords.map((word) =>
    prefer({ match: { title: word.toLowerCase() } }, 50, 'preferred_word'),
  );
  // A part number in the remainder: the number is the search, leave it alone.
  if (analyseBrowseIdentifiers(text).partNumbers.length > 0) return null;

  // 6. The scope.
  const evidence = makeEvidence(make);
  const makeScope: VehicleScope = { filter: evidence, boosts: [...wordBoosts] };
  const makeAlias = make.toLowerCase();

  let scope = makeScope;
  let yearIsPreference = false;

  if (modelKey || chassisCode) {
    const clauses: any[] = [];
    const line = modelKey ? lineMembers(make, modelKey) : null;
    const lexMakeNow = lexicon.make(make);
    const members: LexiconModel[] = [];
    if (modelKey && lexMakeNow) {
      for (const model of lexMakeNow.models.values()) {
        if (model.key === modelKey || line?.memberOf(model.key))
          members.push(model);
      }
    }
    const range =
      chassisCode?.years && chassisIsTheModel
        ? {
            from: chassisCode.years.from,
            to: chassisCode.years.to ?? currentYear,
          }
        : null;
    const configurations = members
      .flatMap((model) => model.configurations)
      .filter(
        (config) => !range || covers(config, range.from, range.to, currentYear),
      );
    const ids = [...new Set(configurations.map((config) => config.id))].slice(
      0,
      MAX_SCOPE_CONFIGURATIONS,
    );
    if (ids.length) {
      clauses.push({ terms: { fitments: ids, _name: 'vehicle_fitment' } });
    }

    // The chassis code itself, wherever a title carries it.
    if (chassisCode) {
      clauses.push({
        match_phrase: {
          title: {
            query: chassisCode.label.toLowerCase(),
            _name: 'vehicle_title',
          },
        },
      });
    }

    if (modelKey) {
      const phrases = modelPhrases(
        modelName,
        CURATED_MODEL.get(`${make}|${modelKey}`),
        // The typed form, so "landcruiser" still finds "LandCruiser".
        ...vehicleWords.map(({ at, length }) =>
          tokens
            .slice(at, at + length)
            .map((token) => token.lower)
            .join(' '),
        ),
      ).filter((phrase) => [modelKey, shortKey].includes(vehicleKey(phrase)));
      const named: any[] = phrases.map((phrase) => ({
        match_phrase: { title: { query: phrase, _name: 'vehicle_title' } },
      }));
      if (line) {
        named.push({
          regexp: {
            title: { value: line.titlePattern, _name: 'vehicle_title' },
          },
        });
      }
      if (named.length) {
        // A short or ambiguous name counts only beside its make: "IS", "Golf".
        const needsMake =
          !!line ||
          modelKey.length <= 3 ||
          MODEL_NEEDS_MAKE.has(
            CURATED_MODEL.get(`${make}|${modelKey}`) ?? modelKey,
          );
        const must: any[] = [any(named)];
        if (needsMake) must.push(evidence);
        // A chassis code is a generation: a title that only names the model
        // must also give a year in it, and no earlier year. "2004-2010 BMW
        // 525i" ends in an F10 year only if the years overlap; it starts in
        // the generation before, which is the one it belongs to.
        const mustNot: any[] = [];
        if (range) {
          const within: string[] = [];
          for (let y = range.from; y <= range.to; y++) within.push(String(y));
          must.push({ terms: { title: within, _name: 'vehicle_year' } });
          const earlier: string[] = [];
          for (let y = range.from - 1; y >= range.from - 40; y--)
            earlier.push(String(y));
          mustNot.push({ terms: { title: earlier } });
        }
        clauses.push(
          must.length === 1 && mustNot.length === 0
            ? must[0]
            : {
                bool: {
                  must,
                  ...(mustNot.length ? { must_not: mustNot } : {}),
                },
              },
        );
      }
    }

    if (clauses.length === 0) return null;
    scope = { filter: any(clauses), boosts: [...wordBoosts] };

    if (preferredDesignation) {
      scope.boosts.push(
        prefer(
          any(
            modelPhrases(preferredDesignation).map((phrase) => ({
              match_phrase: { title: phrase },
            })),
          ),
          25,
          'vehicle_title',
        ),
      );
    }

    if (year != null && !range) {
      yearIsPreference = true;
      const forYear = [
        ...new Set(
          members
            .flatMap((model) => model.configurations)
            .filter((config) => covers(config, year!, year!, currentYear))
            .map((config) => config.id),
        ),
      ].slice(0, MAX_SCOPE_CONFIGURATIONS);
      // The year in the title or in the compatibility data, one weight.
      scope.boosts.push(
        prefer(
          any([
            ...(forYear.length ? [{ terms: { fitments: forYear } }] : []),
            { term: { title: String(year) } },
          ]),
          100,
          'vehicle_year',
        ),
      );
    }
  }

  const label = [
    make,
    modelName,
    chassisCode ? `(${chassisCode.label})` : '',
    year != null ? String(year) : '',
  ]
    .filter(Boolean)
    .join(' ');

  const words = [...vehicleWords]
    .sort((a, b) => a.at - b.at)
    .map(({ at, length }) =>
      tokens
        .slice(at, at + length)
        .map((token) => token.raw)
        .join(' '),
    );

  return {
    typed: String(typed).trim(),
    text,
    make,
    ...(modelName ? { model: modelName } : {}),
    ...(chassisCode ? { chassis: chassisCode.label } : {}),
    ...(year != null ? { year } : {}),
    label,
    words,
    yearIsPreference,
    preferredWords,
    scope,
    ...(modelKey || chassisCode
      ? {
          makeOnly: {
            label: make,
            query: `${makeAlias} ${text}`,
            scope: makeScope,
          },
        }
      : {}),
  };
}
