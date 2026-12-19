/**
 * How a part's brand and number may be described to a buyer.
 *
 * "Genuine make" and "OEM no." are claims: they say the part was made for the
 * vehicle manufacturer and carries that manufacturer's number. The storefront
 * card used to make both claims for every part that was not marked
 * aftermarket, which on 2026-12-10 included 3,800 unclassified listings
 * (mostly Bosch, Bilstein, ATE and other aftermarket brands) and used-part
 * listings whose brand column holds an aftermarket brand ("Original make:
 * BOSCH").
 *
 * The rule here: the claim is made only when the listing's part type says
 * genuine or used-genuine AND its brand does not contradict that. A brand
 * that names a vehicle manufacturer supports it; a listing with no brand at
 * all leaves the part type standing; a brand that names anything else (a
 * parts brand, a model name, a number) contradicts it, and the part is then
 * described neutrally as "Brand" and "Part no.". Nothing is inferred about
 * the part itself: the contradicted claim is withheld, not replaced.
 */
import type { PartType } from "./index";
import { isMeaningfulBrand } from "./seo/text";

/**
 * Vehicle manufacturers, as they appear in brand columns. Compared after
 * lower-casing and removing everything but letters and digits, so "Mercedes
 * Benz", "MERCEDES-BENZ" and "Škoda" all match.
 */
const VEHICLE_MAKES: readonly string[] = [
  "Abarth", "Acura", "Alfa Romeo", "Alpina", "Alpine", "Aston Martin", "Audi",
  "BAIC", "Bentley", "BMW", "Bugatti", "Buick", "BYD", "Cadillac", "Changan",
  "Chery", "Chevrolet", "Chrysler", "Citroen", "Cupra", "Dacia", "Daewoo",
  "Daihatsu", "Datsun", "Dodge", "DS", "Ferrari", "Fiat", "Ford", "GAC",
  "Geely", "Genesis", "GMC", "Great Wall", "Haval", "Holden", "Honda",
  "Hongqi", "Hummer", "Hyundai", "Infiniti", "Isuzu", "Iveco", "Jaguar",
  "Jeep", "Jetour", "Kia", "Lada", "Lamborghini", "Lancia", "Land Rover",
  "Lexus", "Lincoln", "Lotus", "Maserati", "Maybach", "Mazda", "McLaren",
  "Mercedes-Benz", "Mercury", "MG", "Mini", "Mitsubishi", "Nissan",
  "Oldsmobile", "Opel", "Peugeot", "Plymouth", "Polestar", "Pontiac",
  "Porsche", "Proton", "Ram", "Renault", "Rolls-Royce", "Rover", "Saab",
  "Saturn", "Scion", "Seat", "Skoda", "Smart", "SsangYong", "Subaru",
  "Suzuki", "Tesla", "Toyota", "Vauxhall", "Volkswagen", "Volvo",
  // Other ways the same manufacturers are written in listings.
  "Mercedes", "Mercedes Benz", "VW", "Range Rover", "BMW Mini",
  "Volkswagen Group", "General Motors", "GM", "Rolls Royce",
];

function compact(value: unknown): string {
  return String(value ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

const VEHICLE_MAKE_KEYS: ReadonlySet<string> = new Set(
  VEHICLE_MAKES.map(compact),
);

/** True when a brand value names a vehicle manufacturer. */
export function isVehicleMakeName(brand: unknown): boolean {
  const key = compact(brand);
  return key.length > 0 && VEHICLE_MAKE_KEYS.has(key);
}

/**
 * - `genuine`: new part from the vehicle manufacturer.
 * - `original`: used part that came off a vehicle, made for its manufacturer.
 * - `aftermarket`: made by a parts brand, not the vehicle manufacturer.
 * - `plain`: not enough to say which; describe neutrally.
 */
export type PartIdentityKind = "genuine" | "original" | "aftermarket" | "plain";

/** Brand-column values that say there is no brand. */
const NO_BRAND_KEYS: ReadonlySet<string> = new Set(["doesnotapply"]);

function namesABrand(brand: unknown): boolean {
  return isMeaningfulBrand(brand) && !NO_BRAND_KEYS.has(compact(brand));
}

export function partIdentityKind(
  partType: PartType | string | null | undefined,
  brand: unknown,
): PartIdentityKind {
  if (partType === "AFTERMARKET") return "aftermarket";
  if (partType !== "GENUINE_OEM" && partType !== "SALVAGE_OEM") return "plain";
  // A named brand that is not a vehicle manufacturer contradicts "genuine".
  if (namesABrand(brand) && !isVehicleMakeName(brand)) return "plain";
  return partType === "GENUINE_OEM" ? "genuine" : "original";
}

export interface PartIdentityLabels {
  kind: PartIdentityKind;
  /** Short label for the brand, as on a result card. */
  brand: string;
  /** Fuller label for the brand, as on a product page. */
  brandLong: string;
  /** Short label for the part's own number. */
  number: string;
  /** Fuller label for the part's own number. */
  numberLong: string;
}

const LABELS: Record<PartIdentityKind, Omit<PartIdentityLabels, "kind">> = {
  genuine: {
    brand: "Genuine make",
    brandLong: "Genuine vehicle make",
    number: "OEM no.",
    numberLong: "OEM part number",
  },
  original: {
    brand: "Original make",
    brandLong: "Original make",
    number: "OEM no.",
    numberLong: "OEM part number",
  },
  aftermarket: {
    brand: "Brand",
    brandLong: "Aftermarket brand",
    number: "Brand part no.",
    numberLong: "Brand part number",
  },
  plain: {
    brand: "Brand",
    brandLong: "Brand",
    number: "Part no.",
    numberLong: "Part number",
  },
};

/** The words to put beside a part's brand and number. */
export function partIdentityLabels(
  partType: PartType | string | null | undefined,
  brand: unknown,
): PartIdentityLabels {
  const kind = partIdentityKind(partType, brand);
  return { kind, ...LABELS[kind] };
}
