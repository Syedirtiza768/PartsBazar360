/**
 * Schema of the storefront's rebuilt search index, `canonical_parts_v4`.
 *
 * The storefront route (`GET /search/parts` → `OpenSearchService.browseParts`,
 * plus suggestions, the vehicle picker's counts and the facets) reads the
 * index `canonical_parts`. That index has four writers with four document
 * shapes, so what a part looks like in it depends on which writer touched it
 * last: the part-level condition list is empty on every document, normalised
 * numbers are on 27% of parts, and the live write path and the bulk script
 * decide the vehicle list by different rules (measured 2026-12-10 and
 * 2026-12-12; see docs/audits/SEARCH_NAV_AUDIT_AND_PLAN_2026-12-10.md,
 * sections 8.2 and 8.10).
 *
 * This index replaces it under the same route. Two rules shape the mapping:
 *
 *  1. Every field the route reads today keeps its name, type and analyser, so
 *     the same compiled query runs against either index and the two can be
 *     compared mechanically before anything is switched. That is why `title`,
 *     `brand`, `category` and the rest are still `text` with a `keyword`
 *     sub-field and the default analyser, unlike `search-index.schema.ts`
 *     (the staff search's index, which RealTrack still uses).
 *  2. New fields are additions. Nothing reads them until a later slice does,
 *     one at a time, each checked against the comparison set.
 *
 * The mapping is strict: a field the builder emits and this file does not
 * declare fails the write instead of being guessed at.
 */

import { searchIndexSettings } from './search-index.schema';

/** Bump when the mapping changes in a way that needs a rebuild. */
export const STOREFRONT_INDEX_VERSION = 4;

/** The physical index. The rebuild job writes here and nowhere else. */
export const STOREFRONT_INDEX = `canonical_parts_v${STOREFRONT_INDEX_VERSION}`;

/** Indexes the rebuild job must never write to. */
export const PROTECTED_INDEXES: readonly string[] = [
  'canonical_parts',
  'canonical_parts_v3',
  'parts_search',
];

const textWithKeyword = (ignoreAbove = 256) => ({
  type: 'text',
  fields: { keyword: { type: 'keyword', ignore_above: ignoreAbove } },
});

export const storefrontIndexSettings = {
  number_of_shards: Number(process.env.OPENSEARCH_SHARDS || 1),
  number_of_replicas: Number(process.env.OPENSEARCH_REPLICAS || 0),
  max_result_window: Number(
    process.env.OPENSEARCH_MAX_RESULT_WINDOW || 100_000,
  ),
  // The part-number and stemming analysers are the staff index's, unchanged.
  // The fields the route reads today do not use them.
  analysis: searchIndexSettings.analysis,
} as const;

export const storefrontIndexMappings = {
  dynamic: 'strict' as const,
  properties: {
    // ---- read by the route today: same name, type and analyser ------------
    id: { type: 'keyword' },
    title: {
      type: 'text',
      fields: {
        keyword: { type: 'keyword', ignore_above: 512 },
        // New. A stemmed copy for later ranking work; `title` itself is
        // untouched, so today's matching does not change.
        stem: { type: 'text', analyzer: 'pb_text' },
      },
    },
    /** Provenance (SALVAGE_OEM, AFTERMARKET, ...): the "Genuine / Aftermarket" filter. */
    partType: textWithKeyword(),
    brand: textWithKeyword(),
    manufacturerPartNumber: textWithKeyword(512),
    oeNumbers: { type: 'keyword' },
    /** Primary numbers, normalised. Now filled for every part that has one. */
    normalizedPartNumbers: { type: 'keyword' },
    /** Cross-reference numbers, normalised. */
    interchangePartNumbers: { type: 'keyword' },
    category: textWithKeyword(),
    categoryGroup: textWithKeyword(),
    makes: textWithKeyword(),
    imageUrls: { type: 'keyword', index: false },
    hasImage: { type: 'boolean' },
    listingUrl: { type: 'keyword', index: false },
    ebayItemId: { type: 'keyword' },
    partSource: { type: 'keyword' },
    qualityTier: { type: 'keyword' },
    fitmentStatus: { type: 'keyword' },
    fitmentConfidence: { type: 'float' },
    createdAt: { type: 'date' },
    /** Lowest offer price as stored, in whatever currency that offer uses. */
    minPrice: { type: 'float' },
    /**
     * Vehicle configurations the part is listed for: a fitment row at level A
     * or B with confidence 0.8 or more, from any source. This is the vehicle
     * filter, not a statement that the part fits; fit labels are decided per
     * part by the API from approved sources only.
     */
    fitments: { type: 'keyword' },
    sourceTags: textWithKeyword(),
    /** Conditions of the part's offers. Empty on every document before v4. */
    conditions: textWithKeyword(),
    offers: {
      type: 'nested',
      properties: {
        id: { type: 'keyword' },
        price: { type: 'float' },
        currency: { type: 'keyword' },
        condition: { type: 'keyword' },
        partSource: { type: 'keyword' },
        qualityTier: { type: 'keyword' },
        sellerId: { type: 'keyword' },
        sellerName: textWithKeyword(),
        sourceTag: { type: 'keyword' },
        // New. The offer's price in AED at the checkout rate table.
        priceAed: { type: 'double' },
      },
    },

    // ---- new: nothing reads these yet --------------------------------------
    /**
     * Every buyer-facing number on the part, normalised: manufacturer number,
     * OE numbers and catalogue rows, cross-references included. Seller SKUs
     * are never in it.
     */
    searchNumbers: {
      type: 'keyword',
      fields: {
        prefix: {
          type: 'text',
          analyzer: 'pb_partnum_prefix_index',
          search_analyzer: 'pb_partnum_prefix_search',
        },
      },
    },
    /** Lowest offer price in AED. */
    minPriceAed: { type: 'double' },
    /** "make|model" keys the part is listed for, from fitment rows and the part's compatibility list. */
    vehicleModels: { type: 'keyword' },
    /** "make|model|year" keys, same sources. */
    vehicleModelYears: { type: 'keyword' },
    /** The subset of `fitments` whose row came from a catalogue or a compatibility list. */
    fitmentsListed: { type: 'keyword' },
    /** The subset of `fitments` from an approved exact-fit source. Empty until one exists. */
    fitmentsConfirmed: { type: 'keyword' },
    /** Part type read from the title ("Brake Pad"), or absent. Never provenance. */
    partTypeKey: { type: 'keyword' },
    side: { type: 'keyword' },
    positions: { type: 'keyword' },
    /** VEHICLE_MAKE or PARTS_BRAND, by the rule the cards use. */
    brandKind: { type: 'keyword' },
    updatedAt: { type: 'date' },
    /** Set by the writer; lets a catch-up pass find stale documents. */
    indexedAt: { type: 'date' },
  },
} as const;

export function buildStorefrontIndexBody() {
  return {
    settings: storefrontIndexSettings,
    mappings: storefrontIndexMappings,
  };
}

/** Top-level fields the mapping declares. */
export function storefrontMappedFields(): string[] {
  return Object.keys(storefrontIndexMappings.properties);
}

/** Fields of one nested offer the mapping declares. */
export function storefrontMappedOfferFields(): string[] {
  return Object.keys(storefrontIndexMappings.properties.offers.properties);
}
