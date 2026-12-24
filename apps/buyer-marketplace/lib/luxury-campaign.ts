/**
 * Config for the /luxury paid-social landing page (TikTok luxury-brands
 * campaign, Dec 2026).
 *
 * Unlike the taxonomy pages, this page *does* name manufacturers: it exists to
 * match ad creatives that name them. Everything stock-related (counts, photos,
 * whether a model link is shown) is still read from the catalog at render
 * time, so the page never advertises a model with no inventory behind it.
 */

/** Sales WhatsApp line — the number printed on the ad creatives. */
export const WHATSAPP_NUMBER = "971588443114";
export const WHATSAPP_DISPLAY = "+971 58 844 3114";

export interface LuxuryModel {
  /** Text on the chip. */
  label: string;
  /** Model slug under /vehicles/<make>/<slug>. Hidden if the catalog lacks it. */
  slug: string;
}

export interface LuxuryBrand {
  /** Make slug — /vehicles/<slug>. */
  slug: string;
  /** Display name; the catalog's own make name is preferred when it resolves. */
  label: string;
  /** In the ad creatives (primary row) or a secondary "more brands" tile. */
  tier: "primary" | "secondary";
  /** One-line positioning under the brand name. */
  tagline: string;
  /**
   * Curated rather than "top N by count": the model taxonomy contains parse
   * artefacts ("Flying", "F") that would read as typos on a luxury page.
   */
  models: LuxuryModel[];
  /**
   * Hand-picked part ids whose photos sell the brand (clean studio shots of
   * lights, wheels, trim, emblems), in display order. Reviewed 2026-12-08
   * against the live catalog. Sold or removed parts drop out at render time
   * and the tile tops up with the newest listings, so a stale id is harmless.
   */
  showcase: string[];
}

export const LUXURY_BRANDS: LuxuryBrand[] = [
  {
    slug: "mini",
    label: "Mini",
    tier: "primary",
    tagline: "Cooper, Countryman, Clubman & Paceman",
    models: [
      { label: "Cooper", slug: "cooper" },
      { label: "Countryman", slug: "countryman" },
      { label: "Clubman", slug: "cooper-clubman" },
      { label: "Paceman", slug: "cooper-paceman" },
    ],
    // speedometer cluster, MINI wheel cap, steering wheel, round headlight
    showcase: [
      "f010700d-e8f0-4ae0-b70e-ce84768586ea",
      "41796722-4977-4cd6-a37f-d468306d9586",
      "4cde87b9-1f7b-4579-98e2-9048b8836428",
      "0eb55fb6-07cd-459b-afd9-d8c4b1160d99",
    ],
  },
  {
    slug: "cadillac",
    label: "Cadillac",
    tier: "primary",
    tagline: "Escalade, CTS, SRX & ATS",
    models: [
      { label: "Escalade", slug: "escalade" },
      { label: "CTS", slug: "cts" },
      { label: "SRX", slug: "srx" },
      { label: "ATS", slug: "ats" },
      { label: "STS", slug: "sts" },
    ],
    // LED tail light, crest wheel cap, headlight
    showcase: [
      "f01233d1-b503-4edd-bc52-06e76b444620",
      "eaf63e85-1bec-4f87-b5c8-ba8101d643cb",
      "6596a1fb-a320-4490-8beb-210f0c38e5c8",
      "734245f7-6b96-44e0-ad71-8341a62ee6d5",
    ],
  },
  {
    slug: "maserati",
    label: "Maserati",
    tier: "primary",
    tagline: "Ghibli, Quattroporte & Levante",
    models: [
      { label: "Ghibli", slug: "ghibli" },
      { label: "Quattroporte", slug: "quattroporte" },
      { label: "Levante", slug: "levante" },
    ],
    // LED tail light, red leather rear seat, trident cap, steering wheel
    showcase: [
      "83b59ed5-1fe3-44da-af29-fa1c6f5c1357",
      "c95a94f7-c5ef-4372-97b1-3842b4820c4b",
      "f7faf5fd-79b3-42c9-9b99-5bdbdb7850e6",
      "09582ce8-f606-4f40-bb4f-791b49ea97ca",
    ],
  },
  {
    slug: "bentley",
    label: "Bentley",
    tier: "primary",
    tagline: "Continental GT, Bentayga & Flying Spur",
    models: [
      { label: "Continental", slug: "continental" },
      { label: "Bentayga", slug: "bentayga" },
      // The "flying" node holds most Flying Spur stock (title-parse split).
      { label: "Flying Spur", slug: "flying" },
      { label: "Mulsanne", slug: "mulsanne" },
    ],
    // red leather wheel, burl-walnut dash, mesh vent grille, two-tone wheel
    showcase: [
      "a4105175-11c7-4c4d-a579-117bbb4a1f6e",
      "cde83d55-470b-4d25-8075-17585f59160b",
      "2e5fd47b-6976-492b-a97e-6708a8d43dd9",
      "461c2091-2a1c-4f04-96a8-ef1cf1dd57c5",
    ],
  },
  {
    slug: "audi",
    label: "Audi",
    tier: "primary",
    tagline: "A4, A6, A8, Q5, Q7, TT & more",
    models: [
      { label: "A6", slug: "a6" },
      { label: "Q7", slug: "q7" },
      { label: "Q5", slug: "q5" },
      { label: "A4", slug: "a4" },
      { label: "A8", slug: "a8" },
      { label: "TT", slug: "tt" },
    ],
    // A8 LED tail light, cluster, S8 grille, S7 wheel
    showcase: [
      "273c10f3-17f6-4a51-b59a-9768fc7d9456",
      "186ce90f-45bd-42f4-89c3-50a6a8968375",
      "1c6f4273-75b6-4ef1-b828-147f6e055622",
      "c818830f-b477-4a82-9b61-c22dd58c31fe",
    ],
  },
  {
    slug: "land-rover",
    label: "Land Rover",
    tier: "secondary",
    tagline: "Range Rover, Sport, Discovery & Evoque",
    models: [
      { label: "Range Rover", slug: "range-rover" },
      { label: "Range Rover Sport", slug: "range-rover-sport" },
      { label: "Discovery", slug: "discovery" },
      { label: "Evoque", slug: "evoque" },
    ],
    // xenon headlight, Range Rover grille, tail light, wheel
    showcase: [
      "48e409ed-d102-4c4b-bd00-e9aad545286c",
      "c3f1689a-53a2-4475-aaef-6963ab891585",
      "c1b743ba-31d9-41bf-9fd7-0a73bf173ad9",
      "649a5291-79c8-484c-9dd1-859428c4d863",
    ],
  },
  {
    slug: "jaguar",
    label: "Jaguar",
    tier: "secondary",
    tagline: "XF, XJ, F-Pace & F-Type",
    models: [
      { label: "XF", slug: "xf" },
      { label: "XJ", slug: "xj" },
      { label: "F-Pace", slug: "f-pace" },
      { label: "F-Type", slug: "f-type" },
    ],
    // XE LED tail light, XF wheel, F-Type headlight
    showcase: [
      "88c40ffc-fed4-4fab-a1ca-80ab63fe5f38",
      "9ae2be08-23f2-4ad6-9d90-57ce300e2c6f",
      "57984f74-3a6e-4633-842e-079abcc95690",
      "4bde3f7d-106a-4af7-b72f-3a67386cbdf5",
    ],
  },
];

/**
 * "The collection" spread, first one shown large. Chosen so no photo repeats
 * the hero or a marque-index lead (each brand's first `showcase` id). Ids must
 * also appear in their brand's `showcase`, which is where the page finds them.
 */
export const COLLECTION_PART_IDS = [
  "c95a94f7-c5ef-4372-97b1-3842b4820c4b", // Maserati Ghibli red leather rear seat
  "461c2091-2a1c-4f04-96a8-ef1cf1dd57c5", // Bentley Continental GT two-tone wheel
  "1c6f4273-75b6-4ef1-b828-147f6e055622", // Audi S8 grille
  "eaf63e85-1bec-4f87-b5c8-ba8101d643cb", // Cadillac crest wheel cap
  "41796722-4977-4cd6-a37f-d468306d9586", // MINI wheel cap
];

/** Part searches offered for the make an ad named. */
export const LUXURY_PART_CATEGORIES = [
  { label: "Headlights", query: "headlight" },
  { label: "Tail lights", query: "tail light" },
  { label: "Bumpers", query: "bumper" },
  { label: "Bonnets", query: "hood" },
  { label: "Doors", query: "door" },
  { label: "Mirrors", query: "mirror" },
  { label: "Grilles", query: "grille" },
  { label: "Engines", query: "engine" },
  { label: "Gearboxes", query: "transmission" },
  { label: "Suspension", query: "suspension" },
  { label: "Wheels", query: "wheel" },
  { label: "Seats & interior", query: "seat" },
] as const;

/** Shown on the search link so buyers land on the brand's parts, not all makes. */
export function luxurySearchHref(makeName: string, query: string) {
  const params = new URLSearchParams({ q: query, make: makeName });
  return `/search?${params}`;
}

export interface LuxuryEnquiry {
  brand?: string;
  model?: string;
  year?: string;
  part?: string;
}

/**
 * A wa.me link with the enquiry pre-filled. Nothing is posted to our servers:
 * the buyer sees the text in WhatsApp and chooses to send it. The trailing
 * source tag lets the sales team attribute the chat to the campaign.
 */
export function luxuryWhatsAppHref(enquiry: LuxuryEnquiry = {}) {
  const clean = (value?: string) => value?.trim().replace(/\s+/g, " ") ?? "";
  const brand = clean(enquiry.brand);
  const model = clean(enquiry.model);
  const year = clean(enquiry.year);
  const part = clean(enquiry.part);

  const car = [year, brand, model].filter(Boolean).join(" ");
  const lines = [
    part && car
      ? `Hi PartsBazar360, I'm looking for a ${part} for my ${car}.`
      : part
        ? `Hi PartsBazar360, I'm looking for a ${part}.`
        : car
          ? `Hi PartsBazar360, I need a part for my ${car}.`
          : "Hi PartsBazar360, I'm looking for a luxury car part.",
  ];
  lines.push("I'll send a photo of the part here.");
  lines.push("(via TikTok · luxury parts page)");

  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(lines.join("\n"))}`;
}
