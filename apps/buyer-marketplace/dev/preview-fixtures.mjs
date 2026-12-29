/**
 * DEVELOPMENT FIXTURES. Not real stock.
 *
 * Served only by dev/preview-gateway.mjs and used by the regression tests, for
 * the cases the live catalogue cannot show on demand: one part offered by two
 * sellers, a confirmed fit, a confirmed mismatch, a sold unit, missing optional
 * data, and a freight-only item. Every title starts with "Preview fixture".
 *
 * `__` fields are private to the gateway. `__seller` stands in for the seller
 * id, which the buyer API does not publish.
 */
const picture = (label, tone) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800"><rect width="800" height="800" fill="${tone}"/><text x="400" y="400" font-family="sans-serif" font-size="44" text-anchor="middle" fill="#182126">${label}</text><text x="400" y="460" font-family="sans-serif" font-size="26" text-anchor="middle" fill="#182126">Preview fixture</text></svg>`,
  )}`;

const shipping = {
  state: "estimated",
  weightKg: 1.6,
  billableWeightKg: 1.6,
  requiresFreightQuote: false,
};
const delivered = {
  weightState: "estimated",
  destinationCountry: "United Arab Emirates",
  currency: "AED",
  serviceType: "Standard",
  leadTime: "02 to 04 Business Days",
  amount: 25,
  available: true,
  availabilityReason: null,
  requiresFreightQuote: false,
  estimated: true,
};

function part(id, slug, overrides) {
  return {
    id: `00000000-0000-4000-8000-0000000000${id}`,
    slug: `preview-${slug}`,
    title: "Preview fixture",
    description: "",
    brand: null,
    manufacturer: null,
    manufacturerPartNumber: null,
    genuineOemPartNumber: null,
    category: null,
    categoryGroup: null,
    partSource: null,
    partType: "UNCLASSIFIED",
    qualityTier: null,
    oeNumbers: [],
    partNumbers: [],
    offers: [],
    fitments: [],
    media: [],
    imageUrls: [],
    compatibleVehicles: [],
    compatibilityTable: [],
    compatibility: [],
    oemCrossReferences: [],
    sourceTags: [],
    salvageUnits: [],
    itemSpecifics: null,
    shipping,
    createdAt: "2026-12-01T00:00:00.000Z",
    __shipping: delivered,
    ...overrides,
  };
}

const mpn = (displayNumber, brand) => ({
  displayNumber,
  normalizedNumber: displayNumber.replace(/[^A-Za-z0-9]/g, "").toUpperCase(),
  numberType: "BRAND_MPN",
  make: null,
  brand,
});

export const FIXTURE_PARTS = [
  // Same part, two sellers with their own prices. Each price must stay the same
  // however often the catalogue is synced, and on every page that shows it.
  part("01", "two-offers", {
    title: "Preview fixture Delphi front brake pads LP1305",
    brand: "Delphi",
    manufacturer: "Delphi",
    manufacturerPartNumber: "LP1305",
    oeNumbers: ["LP1305"],
    partNumbers: [mpn("LP1305", "Delphi")],
    category: "Brake Pads",
    categoryGroup: "Brakes",
    partSource: "AFTERMARKET",
    partType: "AFTERMARKET",
    position: "Front",
    imageUrls: [picture("Brake pads, front", "#dfe7e4"), picture("Label", "#e9e2d6")],
    offers: [
      { id: "fixture-offer-superior", price: 130, currency: "AED", condition: "NEW", partSource: "AFTERMARKET", partType: "AFTERMARKET", qualityTier: "NEW", moq: 1, leadTimeDays: 3, inStock: true, __seller: "superior", __stock: 8 },
      { id: "fixture-offer-akaa", price: 118, currency: "AED", condition: "NEW", partSource: "AFTERMARKET", partType: "AFTERMARKET", qualityTier: "NEW", moq: 2, leadTimeDays: 1, inStock: true, __seller: "akaa", __stock: 4 },
    ],
  }),
  // The last used unit.
  part("02", "last-unit", {
    title: "Preview fixture BMW E46 Radiator 17118743664 OEM Used",
    brand: "BMW",
    category: "Radiators",
    categoryGroup: "Cooling",
    partSource: "OEM",
    partType: "SALVAGE_OEM",
    oeNumbers: ["17118743664"],
    genuineOemPartNumber: "17118743664",
    imageUrls: [picture("Used radiator, actual unit", "#e4e0d8")],
    offers: [
      { id: "fixture-offer-last", price: 1469, currency: "AED", condition: "USED_GOOD", partSource: "OEM", partType: "SALVAGE_OEM", qualityTier: "USED", moq: 1, leadTimeDays: 1, inStock: true, __seller: "blackline", __stock: 1 },
    ],
  }),
  // Rare, cheap, almost no optional data. Must show no junk labels.
  part("03", "sparse", {
    title: "Preview fixture switch 0092-A",
    manufacturerPartNumber: "0092-A",
    partNumbers: [mpn("0092-A", null)],
    category: "Unclassified",
    categoryGroup: "General",
    offers: [
      { id: "fixture-offer-sparse", price: 6.5, currency: "AED", condition: null, partSource: null, partType: "UNCLASSIFIED", qualityTier: null, moq: 1, leadTimeDays: null, inStock: true, __seller: "superior", __stock: 3 },
    ],
  }),
  // Confirmed fit and confirmed mismatch, for a chosen vehicle.
  part("04", "fits", {
    title: "Preview fixture oil filter HU816X",
    brand: "Mann-Filter",
    manufacturerPartNumber: "HU816X",
    partNumbers: [mpn("HU816X", "Mann-Filter")],
    category: "Oil Filters",
    categoryGroup: "Engine",
    partSource: "AFTERMARKET",
    partType: "AFTERMARKET",
    imageUrls: [picture("Oil filter", "#e6ead9")],
    offers: [{ id: "fixture-offer-fits", price: 32, currency: "AED", condition: "NEW", partSource: "AFTERMARKET", partType: "AFTERMARKET", moq: 1, inStock: true, __seller: "superior", __stock: 9 }],
    __fitment: "CONFIRMED",
  }),
  part("05", "does-not-fit", {
    title: "Preview fixture oil filter HU7008Z",
    brand: "Mann-Filter",
    manufacturerPartNumber: "HU7008Z",
    partNumbers: [mpn("HU7008Z", "Mann-Filter")],
    category: "Oil Filters",
    categoryGroup: "Engine",
    partSource: "AFTERMARKET",
    partType: "AFTERMARKET",
    imageUrls: [picture("Oil filter", "#ecdfdc")],
    offers: [{ id: "fixture-offer-nofit", price: 34, currency: "AED", condition: "NEW", partSource: "AFTERMARKET", partType: "AFTERMARKET", moq: 1, inStock: true, __seller: "superior", __stock: 9 }],
    __fitment: "DOES_NOT_FIT",
  }),
  // Known part, no stock left.
  part("06", "sold", {
    title: "Preview fixture Bentley Continental headlight 3W0419093L OEM Used",
    brand: "Bentley",
    category: "Headlights",
    categoryGroup: "Lighting",
    partSource: "OEM",
    partType: "SALVAGE_OEM",
    oeNumbers: ["3W0419093L"],
    imageUrls: [picture("Used headlight", "#e4e0d8")],
    offers: [{ id: "fixture-offer-sold", price: 2100, currency: "AED", condition: "USED_GOOD", partSource: "OEM", partType: "SALVAGE_OEM", moq: 1, inStock: false, __seller: "blackline", __stock: 0 }],
  }),
  // Too heavy for a courier.
  part("07", "freight", {
    title: "Preview fixture BMW N52 engine 11000415350 OEM Used",
    brand: "BMW",
    category: "Complete Engines",
    categoryGroup: "Engine",
    partSource: "OEM",
    partType: "SALVAGE_OEM",
    oeNumbers: ["11000415350"],
    imageUrls: [picture("Used engine", "#e4e0d8")],
    shipping: { ...shipping, weightKg: 180, billableWeightKg: 180, requiresFreightQuote: true },
    offers: [{ id: "fixture-offer-freight", price: 9500, currency: "AED", condition: "USED_GOOD", partSource: "OEM", partType: "SALVAGE_OEM", moq: 1, inStock: true, __seller: "blackline", __stock: 1 }],
    __shipping: { ...delivered, amount: null, available: false, availabilityReason: "FREIGHT_QUOTE_REQUIRED", requiresFreightQuote: true, leadTime: null },
  }),
  // New offer, used prose: identity conflict that must not be sold as "New".
  part("08", "conflict", {
    title: "Preview fixture Meyle brake hose 0192030982 OEM Used",
    description: "<p>Used genuine part removed from a donor vehicle.</p>",
    brand: "Meyle",
    manufacturerPartNumber: "0192030982",
    partNumbers: [mpn("0192030982", "Meyle")],
    category: "Brake Hoses",
    categoryGroup: "Brakes",
    partSource: "AFTERMARKET",
    partType: "AFTERMARKET",
    imageUrls: [picture("Brake hose", "#e9e2d6")],
    offers: [{ id: "fixture-offer-conflict", price: 45, currency: "AED", condition: "NEW", partSource: "AFTERMARKET", partType: "AFTERMARKET", moq: 1, inStock: true, __seller: "superior", __stock: 5 }],
  }),
  // Long content and Arabic.
  part("09", "long-content", {
    title:
      "Preview fixture ذراع التحكم الأمامي السفلي الأيمن مع المفصل الكروي والجلب Mercedes-Benz W222 front lower right control arm with ball joint and bushings A2223304401-A2223303201-REV-0007",
    brand: "Lemförder Fahrwerktechnik",
    manufacturerPartNumber: "0002223304401-A2223303201-REV-0007",
    partNumbers: [mpn("0002223304401-A2223303201-REV-0007", "Lemförder Fahrwerktechnik")],
    category: "Control Arms",
    categoryGroup: "Suspension",
    partSource: "AFTERMARKET",
    partType: "AFTERMARKET",
    position: "Front lower right",
    imageUrls: ["https://i.ebayimg.com/images/g/preview-missing/s-l1600.jpg"],
    offers: [{ id: "fixture-offer-long", price: 128450.75, currency: "AED", condition: "NEW", partSource: "AFTERMARKET", partType: "AFTERMARKET", moq: 1, inStock: true, __seller: "superior", __stock: 2 }],
  }),
  // No photo. A new branded part sells on its number; a used one also offers to send a photo.
  part("10", "no-photo-new", {
    title: "Preview fixture Brembo Brake Disc 09.C894.13 - New Aftermarket",
    brand: "BREMBO",
    manufacturerPartNumber: "09.C894.13",
    partNumbers: [mpn("09.C894.13", "Brembo")],
    category: "Brake Discs",
    categoryGroup: "Brakes",
    partSource: "AFTERMARKET",
    partType: "AFTERMARKET",
    position: "Front right",
    offers: [{ id: "fixture-offer-nophoto-new", price: 640, currency: "AED", condition: "NEW", partSource: "AFTERMARKET", partType: "AFTERMARKET", moq: 1, inStock: true, __seller: "superior", __stock: 2 }],
  }),
  part("11", "no-photo-used", {
    title: "Preview fixture Bentley Continental door module 3W0959793D OEM Used",
    brand: "Bentley",
    category: "Door Modules",
    categoryGroup: "Electrical",
    partSource: "OEM",
    partType: "SALVAGE_OEM",
    oeNumbers: ["3W0959793D"],
    offers: [{ id: "fixture-offer-nophoto-used", price: 420, currency: "AED", condition: "USED_GOOD", partSource: "OEM", partType: "SALVAGE_OEM", moq: 1, inStock: true, __seller: "blackline", __stock: 1 }],
  }),
  // Used, and the only photo is of the whole car it came from.
  part("12", "donor-car", {
    title: "Preview fixture Bentley Flying Spur Window Regulator Motor 8K0959801A OEM Used",
    brand: "Bentley",
    category: "Window Motors",
    categoryGroup: "Electrical",
    partSource: "OEM",
    partType: "SALVAGE_OEM",
    oeNumbers: ["8K0959801A"],
    imageUrls: ["https://i.ebayimg.com/images/g/bEQAAeSw8iBp4hLr/s-l1600.jpg"],
    donorCarPhotos: ["https://i.ebayimg.com/images/g/bEQAAeSw8iBp4hLr/s-l1600.jpg"],
    offers: [{ id: "fixture-offer-donor", price: 310, currency: "AED", condition: "USED_GOOD", partSource: "OEM", partType: "SALVAGE_OEM", moq: 1, inStock: true, __seller: "blackline", __stock: 1 }],
  }),
];

export const fixtureById = (id) => FIXTURE_PARTS.find((p) => p.id === id);
export const fixtureBySlug = (slug) => FIXTURE_PARTS.find((p) => p.slug === slug);
