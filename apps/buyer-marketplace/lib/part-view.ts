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
  partTypeFromLegacy,
} from "@repo/catalog-contracts";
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

const CONDITIONS: Record<string, string> = {
  NEW: "New",
  NEW_OTHER: "New, opened",
  USED: "Used",
  USED_GOOD: "Used, good",
  USED_EXCELLENT: "Used, excellent",
  USED_LIKE_NEW: "Used, like new",
  USED_ACCEPTABLE: "Used, acceptable",
  USED_FAIR: "Used, fair",
  REMANUFACTURED: "Remanufactured",
  REFURBISHED: "Refurbished",
  FOR_PARTS: "For parts, not working",
};

export function conditionName(value: unknown): string | null {
  const key = String(value ?? "").trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (!key) return null;
  if (CONDITIONS[key]) return CONDITIONS[key];
  if (key.startsWith("USED")) return "Used";
  return null;
}

export interface OfferView {
  /** "New", "Used, good". Null when the listing does not say. */
  condition: string | null;
  isUsed: boolean;
  /** "Genuine", "Genuine, off a vehicle", "Aftermarket". Null when not known. */
  origin: string | null;
  /** Both, ready to print: "Used, good · Genuine". May be empty. */
  summary: string;
  /** Labels for the part's own brand and number. */
  identity: ReturnType<typeof partIdentityLabels>;
  /** The listing contradicts itself on condition: do not sell it until checked. */
  conflict: string | null;
}

const SAYS_USED = /\b(good used|used|pre-?owned|second[- ]hand|salvage)\b/i;
const SAYS_NEW = /\b(brand[- ]new|new (aftermarket|genuine|oem))\b/i;

/**
 * The offer decides, then the part. An offer's own condition is what its
 * seller set; `qualityTier` has a schema default and is only a fallback.
 */
export function describeOffer(part: PartLike | null | undefined, offer: OfferLike): OfferView {
  const p = part ?? {};
  const condition = conditionName(offer?.condition) ?? conditionName(offer?.qualityTier) ?? conditionName(p.qualityTier);
  const isUsed = Boolean(condition?.startsWith("Used"));

  const ownType = [offer?.partType, p.partType].find((t) => t && t !== "UNCLASSIFIED");
  const type = partTypeFromLegacy(offer?.partSource || p.partSource, ownType);
  const identity = partIdentityLabels(type, p.brand);

  const origin =
    identity.kind === "genuine" ? "Genuine"
    : identity.kind === "original" ? "Genuine, off a vehicle"
    : identity.kind === "aftermarket" ? "Aftermarket"
    : null;

  const title = p.title ?? "";
  const conflict =
    condition === "New" && SAYS_USED.test(title)
      ? "This listing says both new and used."
      : isUsed && SAYS_NEW.test(title)
        ? "This listing says both used and new."
        : null;

  return {
    condition,
    isUsed,
    origin,
    summary: conflict ? "Condition being checked" : [condition, origin].filter(Boolean).join(" · "),
    identity,
    conflict,
  };
}

/** The part's own number, and what it may be called. */
export function ownNumber(part: PartLike, offer?: OfferLike): { value: string; label: string } | null {
  const { kind } = describeOffer(part, offer).identity;
  const mpn = publicLabel(part.manufacturerPartNumber);
  const oe = publicLabel(part.oeNumbers?.[0]);
  const value = mpn ?? oe;
  if (!value) return null;
  const genuine = kind === "genuine" || kind === "original";
  return {
    value,
    label: genuine ? "OE number" : mpn ? "Manufacturer part number" : "Part number",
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
    const value = publicLabel(raw);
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

/**
 * "DELPHI LP1305 Aftermarket Brake Pads - New Aftermarket" → "Delphi brake
 * pads". Condition, origin and number are shown beside the name, so they are
 * taken out of it. If too little is left, the listing's own title stands.
 */
export function partName(part: PartLike): string {
  const title = (part.title ?? "").replace(/\s+/g, " ").trim();
  if (!title) return "Car part";
  const own = ownNumber(part);
  let rest = englishFor(title).replace(NOISE, " ");
  if (own && compact(own.value).length >= 4) rest = rest.replace(looseNumber(own.value), "$1 ");

  const brand = isMeaningfulBrand(part.brand) && publicLabel(part.brand) ? meaningfulBrand(part.brand) : null;
  const nice = brand && brand.length > 4 && brand === brand.toUpperCase()
    ? brand.charAt(0) + brand.slice(1).toLowerCase()
    : brand;
  if (brand) rest = rest.replace(new RegExp(`^\\s*${escape(brand)}\\b`, "i"), nice ?? brand);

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
export function partHeading(part: PartLike): string {
  const name = partName(part);
  const own = ownNumber(part);
  return own && !compact(name).includes(compact(own.value)) ? `${name} · ${own.value}` : name;
}

/** Category for a buyer: the specific one, else the group, else nothing. */
export function partCategory(part: PartLike): string | null {
  return publicLabel(part.category) ?? publicLabel(part.categoryGroup);
}

/** The condition line for a cart or order line. */
export function lineSummary(part: PartLike | null | undefined, offer: OfferLike): string {
  return describeOffer(part, offer).summary;
}
