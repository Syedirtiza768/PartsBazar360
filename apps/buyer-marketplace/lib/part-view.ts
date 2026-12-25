/**
 * What a buyer is told about a part and an offer.
 *
 * Every surface (card, product page, gallery, cart, checkout, order) reads its
 * words from here, so the same offer cannot be "Used" on a card and "New" in
 * the cart. Nothing is inferred: a fact the catalogue does not state is left
 * out, and a fact it contradicts is withheld or stops the sale.
 */
import {
  isMeaningfulBrand,
  meaningfulBrand,
  partIdentityLabels,
  partNumberInTitle,
  partTypeFromLegacy,
  usablePartNumber,
} from "@repo/catalog-contracts";
import { translator, type MessageKey, type T } from "./i18n";
import type { Offer, Part } from "./types";

type PartLike = Partial<Part>;
type OfferLike = Partial<Offer> | null | undefined;

/** Catalogue bookkeeping values that mean nothing to a buyer. */
const JUNK_LABELS = new Set([
  "general", "other", "unclassified", "unknown", "uncategorized", "uncategorised",
  "undefined", "null", "none", "n/a", "na", "tp", "misc", "miscellaneous",
  "unresolved issuer", "does not apply", "unbranded", "not specified",
]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The value if a buyer should see it, otherwise null. */
export function publicLabel(value: unknown): string | null {
  const text = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  if (!text || JUNK_LABELS.has(text.toLowerCase()) || UUID.test(text)) return null;
  return text;
}

/**
 * Whether a brand-field value can be offered as a brand to filter by.
 *
 * The field also holds part numbers ("1623703186") and whole listing titles
 * ("2896B LEFT REAR BRAKE CALIPER LAND ROVER DISCOVERY"). A brand is a short
 * name: at most four words and never mostly digits.
 */
export function isBrandChoice(value: unknown): boolean {
  const label = publicLabel(value);
  if (!label || !isMeaningfulBrand(label) || label.length > 32) return false;
  if (label.split(" ").length > 4) return false;
  return label.replace(/\D/g, "").length < 4;
}

const CONDITIONS: Record<string, MessageKey> = {
  NEW: "common.new",
  NEW_OTHER: "part.conditionNewOpened",
  USED: "common.used",
  USED_GOOD: "part.conditionUsedGood",
  USED_EXCELLENT: "part.conditionUsedExcellent",
  USED_LIKE_NEW: "part.conditionUsedLikeNew",
  USED_ACCEPTABLE: "part.conditionUsedAcceptable",
  USED_FAIR: "part.conditionUsedFair",
  REMANUFACTURED: "part.conditionRemanufactured",
  REFURBISHED: "part.conditionRefurbished",
  FOR_PARTS: "part.conditionForParts",
};

/** The condition as one of the codes above. A used grade not listed is plain "USED". */
function conditionCode(value: unknown): string | null {
  const key = String(value ?? "").trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (!key) return null;
  if (CONDITIONS[key]) return key;
  if (key.startsWith("USED")) return "USED";
  return null;
}

export function conditionName(value: unknown, t: T = translator("en")): string | null {
  const code = conditionCode(value);
  return code ? t(CONDITIONS[code]!) : null;
}

export interface OfferView {
  /** "New", "Used, good". Null when the listing does not say. */
  condition: string | null;
  isUsed: boolean;
  /** "Genuine", "Genuine, off a vehicle", "Aftermarket". Null when not known. */
  origin: string | null;
  /** Both, ready to print: "Used, good · Genuine". May be empty. */
  summary: string;
  /** What the origin means, in one sentence. Null when the origin is not known. */
  meaning: string | null;
  /** Labels for the part's own brand and number. */
  identity: ReturnType<typeof partIdentityLabels>;
  /** The listing contradicts itself on condition: do not sell it until checked. */
  conflict: string | null;
}

/** "LEMFORDER" reads as "Lemforder"; "BMW" and "SKF" keep their capitals. */
const displayBrand = (brand: string) =>
  brand.length > 4 && brand === brand.toUpperCase() ? brand.charAt(0) + brand.slice(1).toLowerCase() : brand;

const SAYS_USED = /\b(good used|used|pre-?owned|second[- ]hand|salvage)\b/i;
const SAYS_NEW = /\b(brand[- ]new|new (aftermarket|genuine|oem))\b/i;

/**
 * The offer decides, then the part. An offer's own condition is what its
 * seller set; `qualityTier` has a schema default and is only a fallback.
 */
export function describeOffer(part: PartLike | null | undefined, offer: OfferLike, t: T = translator("en")): OfferView {
  const p = part ?? {};
  // The code decides what is true of the offer; the words are only for reading.
  const code = conditionCode(offer?.condition) ?? conditionCode(offer?.qualityTier) ?? conditionCode(p.qualityTier);
  const condition = code ? t(CONDITIONS[code]!) : null;
  const isUsed = Boolean(code?.startsWith("USED"));

  const ownType = [offer?.partType, p.partType].find((t) => t && t !== "UNCLASSIFIED");
  const type = partTypeFromLegacy(offer?.partSource || p.partSource, ownType);
  const identity = partIdentityLabels(type, p.brand);

  const origin =
    identity.kind === "genuine" ? t("common.genuine")
    : identity.kind === "original" ? t("part.originOffVehicle")
    : identity.kind === "aftermarket" ? t("common.aftermarket")
    : null;

  const maker = isMeaningfulBrand(p.brand) ? publicLabel(meaningfulBrand(p.brand)) : null;
  const meaning =
    identity.kind === "genuine" ? t("part.meaningGenuine")
    : identity.kind === "original" ? t("part.meaningOriginal")
    : identity.kind === "aftermarket"
      ? maker ? t("part.meaningAftermarketBrand", { maker: displayBrand(maker) }) : t("part.meaningAftermarketNoBrand")
      : null;

  const title = p.title ?? "";
  const conflict =
    code === "NEW" && SAYS_USED.test(title)
      ? t("part.conflictNewUsed")
      : isUsed && SAYS_NEW.test(title)
        ? t("part.conflictUsedNew")
        : null;

  return {
    condition,
    isUsed,
    origin,
    summary: conflict ? t("part.conditionBeingChecked") : [condition, origin].filter(Boolean).join(" · "),
    meaning: conflict ? null : meaning,
    identity,
    conflict,
  };
}

/** A stored number a buyer can use. A word in the number field ("USED") is not one. */
const numberLabel = (value: unknown): string | null => {
  const label = publicLabel(value);
  return label && usablePartNumber(label) ? label : null;
};

/**
 * The part's own number, and what it may be called.
 *
 * When the number fields hold nothing usable, the number written in the
 * listing's title is shown as a plain "Part number": the title does not say
 * whose number it is.
 */
export function ownNumber(part: PartLike, offer?: OfferLike, t: T = translator("en")): { value: string; label: string } | null {
  const { kind } = describeOffer(part, offer).identity;
  const mpn = numberLabel(part.manufacturerPartNumber);
  const oe = (part.oeNumbers ?? []).map(numberLabel).find(Boolean) ?? null;
  const value = mpn ?? oe;
  if (!value) {
    const written = partNumberInTitle(part.title);
    return written ? { value: written, label: t("common.partNumber") } : null;
  }
  const genuine = kind === "genuine" || kind === "original";
  return {
    value,
    label: genuine ? t("part.oeNumber") : mpn ? t("part.manufacturerPartNumber") : t("common.partNumber"),
  };
}

const compact = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** OE numbers this part replaces or is known by, without its own number. */
export function referenceNumbers(part: PartLike): string[] {
  const own = ownNumber(part);
  const seen = new Set(own ? [compact(own.value)] : []);
  const out: string[] = [];
  // Some imports put several numbers in one field, separated by commas.
  const listed = [...(part.oeNumbers ?? []), ...(part.oemCrossReferences ?? []).map((r) => r.number)]
    .flatMap((entry) => String(entry ?? "").split(/[,;|]/));
  for (const raw of listed) {
    const value = numberLabel(raw);
    if (!value || seen.has(compact(value))) continue;
    seen.add(compact(value));
    out.push(value);
  }
  return out;
}

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** The same number with or without spaces, dots and dashes. */
const looseNumber = (value: string) =>
  new RegExp(`(^|[\\s(,/-])${[...compact(value)].map(escape).join("[\\s.\\-/]*")}(?=$|[\\s),./-])`, "gi");

/** Some imports put a German "for" before an English name: "Für MEYLE ... BRAKE PAD SET". */
const englishFor = (title: string) =>
  title.replace(/^für\s+(.*)$/i, (_, rest: string) => `${/[a-z]/.test(rest) ? "For" : "FOR"} ${rest}`);

/** German letters (also when mis-encoded) and the German and Italian part words seen in vendor titles. */
const FOREIGN =
  /[äöüß]|Ã[¤¶¼Ÿ]|dichtung|dichtring|brems|lenker|anlasser|getriebe|antriebswelle|achse|scheinwerfer|leuchte|batteriekabel|riemen|faltenbalg|federauf|wellen|\b(vorne|hinten|rechts|oder|neu|sterzo|sonda|pompa|filtro|sensore|anteriore|posteriore)\b/i;

/** Whether a listing's title can stand on an English front page. */
export function readsAsEnglish(part: PartLike): boolean {
  return !FOREIGN.test(englishFor((part.title ?? "").trim()));
}

const NOISE =
  /\s*[-–|]\s*(new aftermarket|aftermarket|new genuine|new|used)\s*$|\b(oem used|used oem|genuine oem|oem genuine|new aftermarket|new replacement|good used)\b/gi;

const SHORT_WORDS = new Set("KIT SET PAD ARM FAN AIR OIL FOR AND THE CAP ROD HUB CAR KEY TOP BOX NEW BAR PIN END OF TO IN ON".split(" "));

/** A title typed all in capitals, in normal case. Makes and codes keep theirs. */
function calmCase(text: string): string {
  if (/[a-z]/.test(text)) return text;
  return text
    .split(" ")
    .map((word) =>
      /^[A-Z]{4,}[,.]?$/.test(word) || SHORT_WORDS.has(word.replace(/[,.]$/, "")) ? word.charAt(0) + word.slice(1).toLowerCase() : word)
    .join(" ");
}

const POSITION_ORDER = ["front", "rear", "upper", "lower", "inner", "outer", "left", "right"] as const;
type PositionWord = (typeof POSITION_ORDER)[number];
const POSITION_WORDS: Record<string, PositionWord> = {
  front: "front", frt: "front", rear: "rear",
  left: "left", lh: "left", right: "right", rh: "right",
  upper: "upper", lower: "lower", inner: "inner", outer: "outer",
};
const POSITION_NAMES: Record<PositionWord, MessageKey> = {
  front: "part.positionFront", rear: "part.positionRear",
  upper: "part.positionUpper", lower: "part.positionLower",
  inner: "part.positionInner", outer: "part.positionOuter",
  left: "part.positionLeft", right: "part.positionRight",
};
const OPPOSITES: [PositionWord, PositionWord][] = [["front", "rear"], ["left", "right"], ["upper", "lower"], ["inner", "outer"]];

/** Where on the car a text says the part goes. Both sides named means no side. */
function positionWords(source: unknown): PositionWord[] {
  const words = String(source ?? "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const found = new Set<PositionWord>();
  words.forEach((word, i) => {
    const next = words[i + 1] ?? "";
    // "Left hand drive" says which market the car is for, not where the part goes.
    if (POSITION_WORDS[word]) { if (next !== "hand") found.add(POSITION_WORDS[word]); }
    // Vendor shorthand: "Fr. LH", "F Axle RH", "R Axle".
    else if (word === "fr" && POSITION_WORDS[next] && POSITION_WORDS[next] !== "front") found.add("front");
    else if (/^(f|fr|r)$/.test(word) && /^ax(le|l)$/.test(next)) found.add(word === "r" ? "rear" : "front");
  });
  for (const [a, b] of OPPOSITES) if (found.has(a) && found.has(b)) { found.delete(a); found.delete(b); }
  return POSITION_ORDER.filter((word) => found.has(word));
}

/**
 * The side and position of a part whose name does not say: "front right",
 * "front lower right".
 *
 * Vendor titles were rewritten to "Lemforder BMW Control Arm" and lost the
 * position, so eleven different arms read alike. The position field is the
 * source; failing that, the part's page address, which was made from the
 * vendor's own description ("track-control-arm-frt-right") and still says it.
 * Null when the name already says where the part goes.
 */
export function partPosition(part: PartLike, t: T = translator("en")): string | null {
  if (positionWords(part.title).length) return null;
  const stated = positionWords(part.position);
  const words = stated.length ? stated : positionWords(part.slug);
  return words.length ? words.map((word) => t(POSITION_NAMES[word])).join(" ") : null;
}

/**
 * "DELPHI LP1305 Aftermarket Brake Pads - New Aftermarket" → "Delphi brake
 * pads". Condition, origin and number are shown beside the name, so they are
 * taken out of it. If too little is left, the listing's own title stands.
 * A position the title lost is put back: "Lemforder BMW Control Arm, front right".
 */
export function partName(part: PartLike, t: T = translator("en")): string {
  const name = nameFromTitle(part);
  // A listing with no title at all: the one name here that is ours to word.
  if (name === null) return t("part.carPart");
  const position = partPosition(part, t);
  return position && name !== "Car part" ? `${name}, ${isolated(position)}` : name;
}

/**
 * Arabic words after an English name are kept as one piece (Unicode isolate
 * marks), so a part number printed after them stays on its own side of them.
 * English words are returned as they are.
 */
function isolated(text: string): string {
  return /[\u0600-\u06FF]/.test(text) ? `\u2068${text}\u2069` : text;
}

function nameFromTitle(part: PartLike): string | null {
  const title = (part.title ?? "").replace(/\s+/g, " ").trim();
  if (!title) return null;
  const own = ownNumber(part);
  let rest = englishFor(title).replace(NOISE, " ");
  if (own && compact(own.value).length >= 4) rest = rest.replace(looseNumber(own.value), "$1 ");

  const brand = isMeaningfulBrand(part.brand) && publicLabel(part.brand) ? meaningfulBrand(part.brand) : null;
  const nice = brand && brand.length > 4 && brand === brand.toUpperCase()
    ? brand.charAt(0) + brand.slice(1).toLowerCase()
    : brand;
  if (brand) {
    rest = rest.replace(new RegExp(`^\\s*${escape(brand)}\\b`, "i"), nice ?? brand);
    // "Lemforder BMW Control Arm - Lemforder 33326792544": the brand need not be said twice.
    rest = rest.replace(new RegExp(`(.)\\s+[-–|]\\s*${escape(brand)}(?=\\s|$)`, "i"), "$1");
  }

  rest = rest.replace(/\(\s*\)/g, " ").replace(/\b(OEM|OE)\s*(?=$|[,·])/gi, " ")
    .replace(/\s+([,.)])/g, "$1").replace(/\s+/g, " ").replace(/^[\s,·–-]+|[\s,·–(-]+$/g, "");

  // "Delphi Aftermarket Brake Pads" when the origin is printed next to it.
  rest = rest.replace(/\baftermarket\s+/i, "");
  const category = publicLabel(part.category);
  if (nice && category) {
    const tail = rest.slice(nice.length).trim();
    if (rest.toLowerCase().startsWith(nice.toLowerCase()) && tail.toLowerCase() === category.toLowerCase())
      return `${nice} ${category.toLowerCase()}`;
  }
  return calmCase(rest.split(" ").length >= 2 ? rest : title);
}

/** "Delphi brake pads · LP1305". */
export function partHeading(part: PartLike, t: T = translator("en")): string {
  const name = partName(part, t);
  const own = ownNumber(part);
  return own && !compact(name).includes(compact(own.value)) ? `${name} · ${own.value}` : name;
}

/** Category for a buyer: the specific one, else the group, else nothing. */
export function partCategory(part: PartLike): string | null {
  return publicLabel(part.category) ?? publicLabel(part.categoryGroup);
}

/** The condition line for a cart or order line. */
export function lineSummary(part: PartLike | null | undefined, offer: OfferLike, t: T = translator("en")): string {
  return describeOffer(part, offer, t).summary;
}
