import { Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { PhotoBlockService } from './photo-block.service';
import { PhotoHidingService } from './photo-hiding.service';
import { Client } from '@opensearch-project/opensearch';
import { normalizePartNumber } from '../catalog-import/part-normalization.util';
import { partNumberVariants } from './query/part-number.util';
import { FX_TO_AED } from '../checkout/currency.util';
import { offerPriceRangeQuery, resolvePriceCurrency } from './offer-price.util';
import {
  SynonymSegment,
  analyseSynonyms,
  displayVariants,
} from './browse-synonyms.util';
import {
  AppliedRelaxation,
  STOP_WORDS,
  RelaxationAlternative,
  RelaxationCandidate,
  SpellingOption,
  applyCorrections,
  dropVariants,
  knownWordsCarryTheQuery,
  pickCorrections,
  queryTerms,
  rankAlternatives,
} from './browse-relaxation.util';
import {
  MAX_NUMBER_SUGGESTIONS,
  partialNumberForms,
  startsWithPattern,
  analyseBrowseIdentifiers,
  separatorInsensitivePattern,
} from './browse-identifiers.util';
import {
  applySuperiorPriority,
  offerStockUnits,
  sanitizeSearchItem,
} from './buyer-visible-offers.util';
import {
  sanitizeIdentifier,
  sanitizeIdentifierList,
} from './identifier-sanitize.util';
import {
  isBuyerVerifiedFitmentEvidence,
  isCatalogHidden,
  isServiceCategory,
  PAYMENT_TEST_PART_ID,
} from '@repo/catalog-contracts';
import {
  canonicalizeCatalogBrand,
  canonicalizeVehicleMakes,
  expandCatalogBrandFilterValues,
  expandVehicleMakeFilterValues,
} from '../catalog-import/catalog-identity.util';

/**
 * `recommended` is the order of a category, brand or vehicle page when the
 * buyer has chosen none: listings with a photo first, newest first, and in
 * wear and service categories new parts before used ones. With a search term
 * it means Best match.
 */
export type BrowseSort =
  | 'relevance'
  | 'recommended'
  | 'newest'
  | 'price_asc'
  | 'price_desc';

function paymentTestPartIdsQuery() {
  return { ids: { values: [PAYMENT_TEST_PART_ID] } };
}

/**
 * What no buyer list shows: the payment test part and, while staff have the
 * switch on, listings without a usable photo (photo-hiding.service.ts).
 */
function notForBuyers(hidePhotos: boolean): any[] {
  return hidePhotos
    ? [paymentTestPartIdsQuery(), { term: { photoUnusable: true } }]
    : [paymentTestPartIdsQuery()];
}

function buyerFilter(hidePhotos: boolean) {
  return { bool: { must_not: notForBuyers(hidePhotos) } };
}

export interface BrowseFacets {
  brands: Array<{ name: string; count: number }>;
  categories: Array<{ name: string; count: number }>;
  /**
   * Broader grouping over `categories` (e.g. "Transmission" over "Gearbox
   * Support", "Transmission Mounts"). Each group carries its own nested
   * category buckets so the sidebar can render group -> category hierarchy
   * from one aggregation instead of guessing a mapping client-side.
   */
  categoryGroups: Array<{
    name: string;
    count: number;
    categories: Array<{ name: string; count: number }>;
  }>;
  makes: Array<{ name: string; count: number }>;
  partTypes: Array<{ name: string; count: number }>;
  conditions: Array<{ name: string; count: number }>;
  sourceTags: Array<{ name: string; count: number }>;
}

export interface BrowseResult {
  items: any[];
  total: number;
  /** 'eq' = exact count; 'gte' = at least (only when a result window is hit). */
  totalRelation: 'eq' | 'gte';
  page: number;
  limit: number;
  /** Highest page reachable by offset pagination (result window / page size). */
  maxPage: number;
  facets: BrowseFacets;
  /**
   * True when the query as typed matched nothing and the results shown are
   * for the adjusted query in `relaxation.applied` (a corrected spelling, or
   * the query without words no listing mentions). The buyer UI must say so.
   */
  relaxed?: boolean;
  /**
   * Present when a descriptive query matched nothing as typed: what was
   * adjusted, which words no listing mentions, and the closest shorter
   * searches with their counts. See browse-relaxation.util.ts.
   */
  relaxation?: BrowseRelaxation;
  /**
   * True when the search itself failed. Without it a failure looked exactly
   * like "no parts match".
   */
  searchFailed?: boolean;
  /**
   * For a part-number search that matched nothing: listed numbers that start
   * with what was typed, each with the parts a search for it returns. A
   * partial number is never completed silently; the buyer picks.
   */
  numberSuggestions?: Array<{ number: string; total: number }>;
  /**
   * Set by `browsePartsReadingQuery` when a vehicle was read out of the
   * typed search. `total`, `items` and facets are then for the part inside
   * that vehicle's scope.
   */
  vehicleReading?: import('./reading-browse.util').VehicleReadingSummary;
  /**
   * Set by `browsePartsReadingQuery` when a product brand was read out of
   * the typed search. `q` was then searched without the brand words.
   */
  brandReading?: import('./reading-browse.util').BrandReadingSummary;
  /**
   * Words or phrases of the query that were also searched under an
   * equivalent name ("headlight" also as "headlamp"), so the buyer UI can
   * say what was matched. Absent when nothing was expanded.
   */
  synonyms?: Array<{ term: string; also: string[] }>;
  /**
   * True when the requested page sits beyond the offset result window. The
   * response still carries the TRUE total (never a fake 0) so the UI can
   * recover to the last valid page instead of claiming the catalog is empty.
   */
  pageOutOfRange?: boolean;
  /**
   * Normalised part numbers found in the query, so the buyer UI can show what
   * was read as an identifier. Absent for a purely descriptive query.
   */
  partNumbers?: string[];
  /**
   * True when the query was identifiers only. Such a query is never relaxed:
   * an unknown number reports zero instead of loosely related parts.
   */
  identifierQuery?: boolean;
}

export interface BrowseRelaxation {
  /** Set when the results shown are for a different query than the one typed. */
  applied?: AppliedRelaxation;
  /** Words of the query that no buyer-visible listing mentions. */
  unknownTerms: string[];
  /** Shorter searches that do have results, best first. Empty when one was applied. */
  alternatives: RelaxationAlternative[];
  /** Matches for the query as typed once the vehicle restriction is removed. */
  withoutVehicle?: number;
  /** Matches for the query as typed once every filter is removed. */
  withoutFilters?: number;
}

/** Coerce a query param (string | string[] | comma-list) into a de-duplicated string[]. */
function asArray(value: string | string[] | undefined | null): string[] {
  if (!value) return [];
  const list = Array.isArray(value) ? value : String(value).split(',');
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of list) {
    const v = String(raw ?? '').trim();
    if (!v || seen.has(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out;
}

/**
 * `3<75%` — require every term of a short query, 75% beyond three terms.
 *
 * There is no looser retry any more. The old fallback (`2<50%`) required a
 * single word of a three-word query, which is how "iphone 15 case" returned
 * 490 "related" parts. A query that matches nothing is now handled by
 * `resolveNoMatch` in browseParts, which states what it changed.
 */
const BROWSE_MSM = '3<75%';

/**
 * An offer's price in AED, for sorting. Offers are stored in the currency the
 * seller priced them in (about 78,000 USD and 29,000 AED on 2026-12-10), and
 * the price sort compared the bare numbers, so a USD 150 part (AED 551) sat
 * between AED 149 and AED 151 ones. An offer with no currency is read as AED,
 * which is what the storefront does when it displays it; a currency missing
 * from the table is left unconverted.
 */
const OFFER_PRICE_IN_AED_SCRIPT = [
  "if (doc['offers.price'].size() == 0) { return params.missing; }",
  "def currency = doc['offers.currency'].size() == 0 ? 'AED' : doc['offers.currency'].value.toUpperCase();",
  "def rate = params.rates.containsKey(currency) ? params.rates[currency] : 1.0;",
  "return doc['offers.price'].value * rate;",
].join(' ');

/** The fields the descriptive part of a browse query is matched against. */
const BROWSE_TEXT_FIELDS = [
  'title^2',
  'brand',
  'category',
  'manufacturerPartNumber^3',
  'oeNumbers^2',
];

/** Where an equivalent phrase is looked for. Identifier fields are left out. */
const SYNONYM_TEXT_FIELDS = ['title^2', 'category'];

/** The synonym segments of a query that actually have another name. */
function expandableSynonyms(text: string): {
  segments: SynonymSegment[];
  rest: string[];
} | null {
  const analysis = analyseSynonyms(text);
  if (!analysis.segments.some((segment) => segment.variants.length > 0))
    return null;
  return {
    segments: analysis.segments,
    rest: analysis.rest.filter((word) => !STOP_WORDS.has(word)),
  };
}

/**
 * Adds listings that name the same thing differently. Each phrase of the
 * query that has equivalents must appear as itself or as one of them, and
 * every other word of the query must still be present. It is an addition to
 * the typed query, never a replacement, and it scores below it so a listing
 * in the buyer's own words ranks first.
 */
function synonymClause(text: string): any | null {
  const expandable = expandableSynonyms(text);
  if (!expandable) return null;
  return {
    bool: {
      must: [
        ...expandable.segments.map((segment) => ({
          bool: {
            should: [segment.term, ...segment.variants].map((phrase) => ({
              multi_match: {
                query: phrase,
                type: 'phrase',
                fields: SYNONYM_TEXT_FIELDS,
              },
            })),
            minimum_should_match: 1,
          },
        })),
        ...(expandable.rest.length
          ? [
              {
                multi_match: {
                  query: expandable.rest.join(' '),
                  fields: BROWSE_TEXT_FIELDS,
                  minimum_should_match: '100%',
                },
              },
            ]
          : []),
      ],
      boost: 0.5,
      _name: 'synonym',
    },
  };
}

@Injectable()
export class OpenSearchService implements OnModuleInit {
  private readonly logger = new Logger(OpenSearchService.name);
  private client!: Client;
  private readonly INDEX_NAME = 'canonical_parts';

  constructor(
    @Optional() private readonly photoHiding?: PhotoHidingService,
    @Optional() private readonly photoBlocks?: PhotoBlockService,
  ) {}

  /** Whether staff have listings without a usable photo hidden. */
  private async hidingPhotos(): Promise<boolean> {
    return (await this.photoHiding?.isEnabled()) ?? false;
  }
  /**
   * OpenSearch caps `from + size` at `index.max_result_window` (default 10_000).
   * Without raising it, deep pages throw and the buyer cannot reach listings
   * past ~page 416 (24/page). Raised here so the full active catalog is
   * reachable; tuned via env for very large catalogs. Above this ceiling,
   * deep pages return empty gracefully (cursor-based retrieval is the
   * documented Stage-7 path for >100k catalogs).
   */
  private readonly maxResultWindow = Math.max(
    10000,
    parseInt(process.env.OPENSEARCH_MAX_RESULT_WINDOW || '100000', 10) ||
      100000,
  );

  onModuleInit() {
    this.client = new Client({
      node: process.env.OPENSEARCH_URL || 'http://localhost:9200',
    });
    this.logger.log('OpenSearch Service initialized');
    // Make the index self-managing + raise the result window without blocking
    // startup. track_total_hits makes accurate totals work immediately; the
    // window raise (deep-page reach) applies within seconds of boot.
    void this.ensureIndex().catch((err) =>
      this.logger.warn(`ensureIndex failed: ${err?.message || err}`),
    );
  }

  /**
   * Make the app own its index schema instead of relying on a one-off script.
   * - Creates the index with explicit settings + mapping if absent.
   * - Raises `index.max_result_window` on an existing index (the 10k cap fix).
   * - Best-effort adds fields the legacy manual mapping omitted.
   * All steps are idempotent and individually fault-tolerant so a partial
   * failure never blocks search.
   */
  private async ensureIndex(): Promise<void> {
    const index = this.INDEX_NAME;
    let exists = false;
    try {
      const r = await this.client.indices.exists({ index });
      // opensearch-js v3 returns an ApiResponse whose body is the boolean;
      // older returns return the boolean directly.
      exists = Boolean((r as any)?.body ?? r);
    } catch (err: any) {
      this.logger.warn(
        `ensureIndex: exists check failed: ${err?.message || err}`,
      );
    }

    if (!exists) {
      try {
        await this.client.indices.create({
          index,
          body: {
            settings: {
              number_of_shards: 1,
              number_of_replicas: 0,
              max_result_window: this.maxResultWindow,
            },
            mappings: { properties: this.indexMapping() },
          },
        });
        this.logger.log(
          `Created index ${index} (max_result_window=${this.maxResultWindow})`,
        );
        return;
      } catch (err: any) {
        // Race: another replica created it between our check and create.
        this.logger.warn(`ensureIndex: create failed: ${err?.message || err}`);
      }
    }

    // Raise the window on an existing index. This is the operative fix for
    // "go beyond 10,000 listings". Dynamic setting; safe on an open index.
    try {
      await this.client.indices.putSettings({
        index,
        body: { 'index.max_result_window': this.maxResultWindow },
      });
      this.logger.log(
        `Raised ${index}.max_result_window → ${this.maxResultWindow}`,
      );
    } catch (err: any) {
      this.logger.warn(
        `ensureIndex: could not raise max_result_window: ${err?.message || err}`,
      );
    }

    // Best-effort: declare fields the legacy manual mapping omitted so they
    // get proper types instead of dynamic guesses. Non-fatal — a conflict on
    // an existing field just logs and is ignored.
    try {
      await this.client.indices.putMapping({
        index,
        body: {
          properties: {
            fitmentConfidence: { type: 'float' },
            listingUrl: { type: 'keyword', index: false },
            ebayItemId: { type: 'keyword' },
            hasImage: { type: 'boolean' },
          },
        },
      });
    } catch (err: any) {
      this.logger.debug(
        `ensureIndex: mapping enrichment skipped: ${err?.message || err}`,
      );
    }

    // Declared on its own, so a conflict above cannot leave these unmapped.
    try {
      await this.client.indices.putMapping({
        index,
        body: {
          properties: {
            coverGrade: { type: 'byte' },
            browseSlot: { type: 'integer' },
            coverLook: { type: 'object', enabled: false },
            galleryLooks: { type: 'object', enabled: false },
            originalCover: { type: 'keyword', index: false },
            photoUnusable: { type: 'boolean' },
          },
        },
      });
    } catch (err: any) {
      this.logger.warn(
        `ensureIndex: browse rank fields not mapped: ${err?.message || err}`,
      );
    }
  }

  /** Explicit mapping so the index is reproducible from the app, not a script. */
  private indexMapping(): Record<string, any> {
    return {
      id: { type: 'keyword' },
      title: {
        type: 'text',
        fields: { keyword: { type: 'keyword', ignore_above: 512 } },
      },
      partType: {
        type: 'text',
        fields: { keyword: { type: 'keyword', ignore_above: 256 } },
      },
      brand: {
        type: 'text',
        fields: { keyword: { type: 'keyword', ignore_above: 256 } },
      },
      manufacturerPartNumber: {
        type: 'text',
        fields: { keyword: { type: 'keyword', ignore_above: 512 } },
      },
      partNumbers: { type: 'object', enabled: false },
      normalizedPartNumbers: { type: 'keyword' },
      interchangePartNumbers: { type: 'keyword' },
      category: {
        type: 'text',
        fields: { keyword: { type: 'keyword', ignore_above: 256 } },
      },
      categoryGroup: {
        type: 'text',
        fields: { keyword: { type: 'keyword', ignore_above: 256 } },
      },
      makes: {
        type: 'text',
        fields: { keyword: { type: 'keyword', ignore_above: 256 } },
      },
      oeNumbers: { type: 'keyword' },
      imageUrls: { type: 'keyword', index: false },
      // `imageUrls` is deliberately not indexed, so image availability cannot
      // be filtered or sorted on directly. This boolean is the queryable
      // projection of it, and is what lets browse float imaged listings to
      // the top of every result set.
      hasImage: { type: 'boolean' },
      coverIsDonorCar: { type: 'boolean' },
      // Set over the whole catalogue by grade-browse-rank.cli.ts.
      coverGrade: { type: 'byte' },
      browseSlot: { type: 'integer' },
      coverLook: { type: 'object', enabled: false },
      galleryLooks: { type: 'object', enabled: false },
      originalCover: { type: 'keyword', index: false },
      photoUnusable: { type: 'boolean' },
      listingUrl: { type: 'keyword', index: false },
      ebayItemId: { type: 'keyword' },
      compatibility: { type: 'object', enabled: false },
      partSource: { type: 'keyword' },
      qualityTier: { type: 'keyword' },
      fitmentStatus: { type: 'keyword' },
      fitmentConfidence: { type: 'float' },
      createdAt: { type: 'date' },
      minPrice: { type: 'float' },
      fitments: { type: 'keyword' },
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
          sellerName: {
            type: 'text',
            fields: { keyword: { type: 'keyword', ignore_above: 256 } },
          },
          sourceTag: { type: 'keyword' },
        },
      },
      sourceTags: {
        type: 'text',
        fields: { keyword: { type: 'keyword', ignore_above: 256 } },
      },
      conditions: {
        type: 'text',
        fields: { keyword: { type: 'keyword', ignore_above: 256 } },
      },
    };
  }

  /**
   * `requestOptions` bounds this write's OpenSearch calls. An import passes
   * IMPORT_INDEX_REQUEST_OPTIONS (see import-index-breaker.ts); without it the client's
   * defaults apply, as before.
   */
  async indexPart(
    part: any,
    opts: {
      throwOnError?: boolean;
      requestOptions?: { requestTimeout?: number; maxRetries?: number };
    } = {},
  ) {
    try {
      // Catalog-hidden parts (the payment-verification item) are removed
      // rather than indexed, so they never appear in any buyer-facing list
      // while remaining available to backend checkout verification.
      if (isCatalogHidden(part)) {
        await this.removePart(part.id, opts);
        return;
      }

      const rawOffers = Array.isArray(part.offers) ? part.offers : [];
      const visibleOffers = rawOffers.filter((o: any) => {
        if (!o) return false;
        if (o.sellerId === 'seed-febest-inventory-supplier') return false;
        if (o.status && o.status !== 'ACTIVE') return false;
        const sellerStatus =
          o.seller?.onboardingStatus || o.sellerOnboardingStatus;
        if (sellerStatus && sellerStatus !== 'ACTIVE') return false;
        const sellerName = o.sellerName || o.seller?.name || '';
        if (/febest\s+inventory\s+supplier/i.test(sellerName)) return false;
        // No stock to sell means nothing to show. The cart refuses the offer too.
        if (offerStockUnits(o) <= 0) return false;
        return true;
      });
      // Superior takes priority over Blackline/Salvage on the same part. Doing
      // this before minPrice/sourceTags are derived keeps price sort, price
      // filters and the source-tag facet consistent with the rendered card.
      const offers = applySuperiorPriority(visibleOffers);

      if (offers.length === 0) {
        await this.removePart(part.id, opts);
        this.logger.debug(
          `Removed part ${part.id} from OpenSearch (no buyer-visible offers)`,
        );
        return;
      }

      const minPrice = Math.min(...offers.map((o: any) => o.price ?? Infinity));
      // A title-parsed vehicle is stored as an object, not as fitment rows (PB-D-24). It adds no
      // compatibility and no fitment; its make still feeds the make facet, as the upload path intends.
      const compatibilityRows = Array.isArray(part.compatibility)
        ? part.compatibility
        : [];
      const titleParsedMake =
        part.compatibility?.source === 'title_parse'
          ? part.compatibility.vehicle?.make
          : undefined;

      // Lists show only photos that passed the photo rules.
      let coverIsDonorCar = false;
      if (this.photoBlocks) {
        const photos = await this.photoBlocks.review(part.id, part.imageUrls);
        part = { ...part, imageUrls: photos.shown };
        coverIsDonorCar = photos.donorCar.includes(photos.shown[0]);
      }
      const rank = await this.currentBrowseRank(part, opts);

      const indexParams = {
        index: this.INDEX_NAME,
        id: part.id,
        body: {
          ...rank,
          id: part.id,
          title: part.title,
          partType: part.partType || null,
          brand: canonicalizeCatalogBrand(part.brand),
          // Guarded: these are the highest-boosted fields in browseParts, and
          // the feeds write part-name words ("BUMPER", "AUDI") into them. See
          // identifier-sanitize.util.ts.
          manufacturerPartNumber: sanitizeIdentifier(
            part.manufacturerPartNumber,
          ),
          partNumbers: part.partNumbers || [],
          // Primary-identity numbers only (exclude interchange, which lives in
          // interchangePartNumbers below). This keeps a "primary" number match
          // distinct from an "interchange" match so the toggle can exclude the
          // latter and results can be labelled by how they matched.
          normalizedPartNumbers: [
            part.manufacturerPartNumber,
            ...(part.oeNumbers || []),
            ...(part.partNumbers || [])
              .filter(
                (number: any) => number.numberType !== 'OEM_CROSS_REFERENCE',
              )
              .map((number: any) => number.normalizedNumber),
          ]
            .map((number) => normalizePartNumber(number))
            .filter(Boolean),
          category: part.category,
          categoryGroup: part.categoryGroup ?? null,
          // Extract unique makes from both compatibility data and any
          // explicit makes array passed by callers (e.g. from structured
          // fitments where the caller already resolved the make name).
          makes: [
            ...new Set(
              [
                ...compatibilityRows
                  .map((c: any) => c.make)
                  .filter(Boolean),
                ...(titleParsedMake ? [titleParsedMake] : []),
                ...(part.makes || []).filter(Boolean),
              ]
                .flatMap(canonicalizeVehicleMakes)
                .filter(Boolean),
            ),
          ],
          oeNumbers: sanitizeIdentifierList(part.oeNumbers),
          // Split part numbers by role so search can offer an interchange
          // toggle. `normalizedPartNumbers` stays primary-identity only
          // (OEM / MPN / genuine) — it is what a "this exact part" match uses.
          // Interchange / analogue numbers (OEM_CROSS_REFERENCE) go in their
          // own field so they can be included or excluded per query and, when
          // they match, labelled as an interchange hit rather than an exact one.
          interchangePartNumbers: (part.partNumbers || [])
            .filter(
              (number: any) => number.numberType === 'OEM_CROSS_REFERENCE',
            )
            .map((number: any) => number.normalizedNumber)
            .filter(Boolean),
          imageUrls: part.imageUrls || [],
          hasImage: Array.isArray(part.imageUrls) && part.imageUrls.length > 0,
          // The card says so, and leads with the part number.
          coverIsDonorCar,
          listingUrl: part.listingUrl || null,
          ebayItemId: part.ebayItemId || null,
          compatibility: Array.isArray(part.compatibility)
            ? part.compatibility
            : null,
          partSource: part.partSource || null,
          qualityTier: part.qualityTier || null,
          fitmentStatus: part.fitmentStatus || null,
          fitmentConfidence: part.fitmentConfidence ?? null,
          createdAt: part.createdAt || new Date().toISOString(),
          minPrice: Number.isFinite(minPrice) ? minPrice : null,
          // Only structured, high-confidence evidence can power a green "fits"
          // result. Title-inferred D-level matches remain available on the PDP
          // as advisory compatibility and never enter guaranteed-fit search.
          fitments: (part.fitments || [])
            .filter((f: any) =>
              isBuyerVerifiedFitmentEvidence(
                f.evidenceLevel,
                Number(f.confidence),
                f.source,
              ),
            )
            .map((f: any) => f.vehicleConfigId),
          offers: offers.map((o: any) => ({
            id: o.id,
            price: o.price,
            // Currency must travel with the price — cards previously assumed
            // USD for indexed offers while the PDP showed the real currency.
            currency: o.currency || null,
            condition: o.condition,
            partSource: o.partSource || null,
            qualityTier: o.qualityTier || null,
            sellerId: o.sellerId,
            sellerName: o.sellerName || o.seller?.name || null,
            sourceTag: o.sourceTag || null,
          })),
          sourceTags: [
            ...new Set(offers.map((o: any) => o.sourceTag).filter(Boolean)),
          ],
          conditions: [
            ...new Set(offers.map((o: any) => o.condition).filter(Boolean)),
          ],
        },
        refresh: process.env.OPENSEARCH_REFRESH_ON_INDEX === 'true',
      };
      if (opts.requestOptions)
        await this.client.index(indexParams, opts.requestOptions);
      else await this.client.index(indexParams);
      this.logger.debug(`Indexed part ${part.id} into OpenSearch`);
    } catch (error) {
      if (opts.throwOnError) throw error;
      this.logger.error(`Failed to index part ${part.id}`, error.stack);
    }
  }

  /**
   * The browse rank already on this part's document. A write replaces the whole
   * document, and the rank can only be worked out over the whole catalogue, so
   * it is carried over. A changed cover photo drops it until the next grading.
   */
  private async currentBrowseRank(
    part: any,
    opts: {
      requestOptions?: { requestTimeout?: number; maxRetries?: number };
    },
  ): Promise<{
    coverGrade?: number;
    browseSlot?: number;
    coverLook?: unknown;
    galleryLooks?: unknown;
    photoUnusable?: boolean;
  }> {
    const params = {
      index: this.INDEX_NAME,
      id: part.id,
      _source_includes: [
        'imageUrls',
        'coverGrade',
        'browseSlot',
        'coverLook',
        'galleryLooks',
        'originalCover',
        'photoUnusable',
      ],
    };
    try {
      const response: any = opts.requestOptions
        ? await this.client.get(params, opts.requestOptions)
        : await this.client.get(params);
      const current = response?.body?._source;
      // An earlier grading may have moved a later photo ahead of the imported one.
      const graded = current?.originalCover ?? current?.imageUrls?.[0];
      if (!current || graded !== part.imageUrls?.[0]) return {};
      return {
        galleryLooks: current.galleryLooks,
        photoUnusable: current.photoUnusable,
        coverGrade: current.coverGrade,
        browseSlot: current.browseSlot,
        coverLook: current.coverLook,
      };
    } catch (error: any) {
      if (error?.meta?.statusCode === 404) return {};
      throw error;
    }
  }

  /**
   * Removes one part from the legacy browse index. A missing document is not an
   * error. With `throwOnError`, any other failure is raised for the caller to retry.
   */
  async removePart(
    id: string,
    opts: {
      throwOnError?: boolean;
      requestOptions?: { requestTimeout?: number; maxRetries?: number };
    } = {},
  ): Promise<void> {
    try {
      const deleteParams = { index: this.INDEX_NAME, id };
      if (opts.requestOptions)
        await this.client.delete(deleteParams, opts.requestOptions);
      else await this.client.delete(deleteParams);
    } catch (error: any) {
      if (error?.meta?.statusCode === 404) return;
      if (opts.throwOnError) throw error;
      this.logger.error(`Failed to remove part ${id}`, error?.stack);
    }
  }

  async searchCompatibleParts(
    vehicleConfigId: string,
    query?: string,
    opts?: { page?: number; limit?: number },
  ) {
    const hidePhotos = await this.hidingPhotos();
    try {
      const page = Math.max(1, opts?.page || 1);
      const limit = Math.min(Math.max(1, opts?.limit || 24), 200);
      const from = (page - 1) * limit;

      // `fitments` is mapped as a plain keyword. Filtering on
      // `fitments.keyword` (a sub-field that does not exist) matched nothing,
      // which is why every vehicle returned zero parts until 2026-12-10.
      const must: any[] = [{ term: { fitments: vehicleConfigId } }];

      if (query) {
        must.push({
          bool: {
            should: [
              {
                multi_match: {
                  query,
                  fields: [
                    'title',
                    'brand',
                    'category',
                    'manufacturerPartNumber',
                    'oeNumbers',
                  ],
                },
              },
              {
                term: {
                  'normalizedPartNumbers': normalizePartNumber(query),
                },
              },
            ],
            minimum_should_match: 1,
          },
        });
      }

      const response = await this.client.search({
        index: this.INDEX_NAME,
        body: {
          from,
          size: limit,
          track_total_hits: true,
          query: {
            bool: {
              must,
              must_not: notForBuyers(hidePhotos),
            },
          },
          // Imaged listings first here too: a verified-fit result the buyer
          // cannot see a photo of is the least useful thing to lead with.
          // Lowest price still orders within each group. The trailing
          // id tiebreak keeps ties (same image flag + same price) in a
          // stable order across index refreshes, so items cannot duplicate or
          // vanish between pages. The live index maps id as a top-level
          // keyword.
          sort: [
            { hasImage: { order: 'desc', missing: '_last' } },
            { coverGrade: { order: 'desc', missing: 1, unmapped_type: 'byte' } },
            { minPrice: { order: 'asc', missing: '_last' } },
            { id: { order: 'asc' } },
          ],
        } as any,
      });

      const totalRaw = response.body.hits.total;
      const total =
        typeof totalRaw === 'number' ? totalRaw : Number(totalRaw?.value || 0);
      const items = response.body.hits.hits.map((hit: any) => ({
        id: hit._id,
        ...(hit._source as object),
      }));

      return { items, total, page, limit };
    } catch (error) {
      this.logger.error(
        `Search failed for vehicleConfigId ${vehicleConfigId}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * General catalog browsing — no vehicle selection required. Powers the
   * "shop all parts" experience (and SEO-crawlable listing pages) with
   * keyword search, multi-select brand/category/make/part-type filters,
   * relevance ranking, sorting and server-side pagination.
   *
   * Facet counts are scoped to the *other* active filters (post-filter facets)
   * so the numbers beside each option always agree with the visible result
   * set — never the contradictory global counts the old sidebar showed.
   */
  async browseParts(opts: {
    q?: string;
    category?: string | string[];
    categoryGroup?: string | string[];
    brand?: string | string[];
    make?: string | string[];
    partType?: string | string[];
    condition?: string | string[];
    sourceTag?: string | string[];
    /**
     * Restrict to parts with a fitment row for this vehicle configuration.
     * A filter like any other, so vehicle mode keeps facets, sorting, price
     * and condition filters and the relaxed retry.
     */
    vehicleConfigId?: string;
    minPrice?: number;
    maxPrice?: number;
    /**
     * The currency `minPrice` and `maxPrice` are typed in. Offers are stored
     * in several currencies, so the range is converted for each. Default AED.
     */
    priceCurrency?: string;
    sort?: BrowseSort;
    page?: number;
    limit?: number;
    /**
     * Include interchange / analogue (OEM_CROSS_REFERENCE) numbers in a
     * part-number search. Default true — a buyer holding a superseded number
     * should find the part without knowing the concept "interchange". Turning
     * it off restricts matching to the part's own primary identity numbers.
     */
    includeInterchange?: boolean;
    /** Count previews do not need the comparatively expensive facet aggregations. */
    includeFacets?: boolean;
    /**
     * Also match listings that name the part differently ("headlamp" for
     * "headlight"). Default true; a buyer can switch it off to see only
     * listings in their own words.
     */
    includeSynonyms?: boolean;
    /**
     * A vehicle read out of the typed search (`readVehicleQuery`). `q` is
     * then the part text alone, and this keeps results to listings for the
     * vehicle. Like `vehicleConfigId` it is context: it scopes every count.
     */
    vehicleScope?: { filter: any; boosts?: any[] };
    /**
     * A product brand read out of the typed search (`readBrandQuery`): the
     * listing's brand is the one typed, or its title names it. Context like
     * `vehicleScope`, so it scopes every count, the brand facet included.
     */
    brandScope?: { filter: any; boosts?: any[] };
    /**
     * False to report a search that matches nothing as zero, without trying
     * a corrected or shorter one. The caller then decides what to offer.
     */
    relaxOnNoMatch?: boolean;
  }): Promise<BrowseResult> {
    const {
      q,
      sort = 'relevance',
      page = 1,
      limit = 24,
      includeInterchange = true,
      includeFacets = true,
      includeSynonyms = true,
      relaxOnNoMatch = true,
    } = opts;
    const hidePhotos = await this.hidingPhotos();
    const vehicleScope = opts.vehicleScope?.filter ? opts.vehicleScope : null;
    const brandScope = opts.brandScope?.filter ? opts.brandScope : null;

    const pageNum = Math.max(1, Math.floor(page || 1));
    const size = Math.min(Math.max(1, Math.floor(limit || 24)), 200);
    const maxPage = Math.max(1, Math.floor(this.maxResultWindow / size));
    const hasQuery = !!(q && q.trim());

    const cats = asArray(opts.category);
    const groups = asArray(opts.categoryGroup);
    const brands = expandCatalogBrandFilterValues(asArray(opts.brand));
    const makes = expandVehicleMakeFilterValues(asArray(opts.make));
    const partTypes = asArray(opts.partType);
    const conditions = asArray(opts.condition);
    const sourceTags = asArray(opts.sourceTag);
    const vehicleConfigId = String(opts.vehicleConfigId ?? '').trim();
    const identifiers = analyseBrowseIdentifiers(hasQuery ? q! : '');
    const minPrice =
      typeof opts.minPrice === 'number' && Number.isFinite(opts.minPrice)
        ? opts.minPrice
        : undefined;
    const maxPrice =
      typeof opts.maxPrice === 'number' && Number.isFinite(opts.maxPrice)
        ? opts.maxPrice
        : undefined;

    // --- relevance clauses (weighted should). Exact normalized part-number
    //     dominates (boost 60); interchange cross-reference is a strong but
    //     secondary signal (boost 25) so it never outranks a primary match. ---
    //
    // The descriptive `multi_match` carries an explicit minimum_should_match.
    // Without it multi_match defaults to `operator: or`, so "Audi bumper"
    // matched every document containing *either* term — the union, 10,932
    // results against an Audi-bumper intersection of roughly 208. It was also
    // non-monotonic in the worst way for buyers: adding a term *widened* the
    // set ("Audi Q7 bumper" → 11,063) and an unmatchable token was silently
    // ignored ("zzzz bumper" returned exactly "bumper"'s 1,934).
    //
    // `3<75%` reads: with 3 terms or fewer require them ALL, beyond that
    // require 75%. A bare `75%` rounds *down*, which would still let a
    // two-token query match on one token and change nothing here.
    const clauseFor = (text: string | undefined): any | null => {
      const qq = String(text ?? '').trim();
      if (!qq) return null;
      // Read per text: the same builder serves the typed query and the
      // adjusted or shorter queries tried when it matches nothing.
      const ids = analyseBrowseIdentifiers(qq);
      const should: any[] = [
        {
          multi_match: {
            query: qq,
            fields: BROWSE_TEXT_FIELDS,
            // A query that is only identifiers must match all of its text in
            // one field. Under the 75% rule "a 212 820 01 39" matched every
            // listing sharing three of those five groups: six unrelated
            // Mercedes numbers and not the part itself.
            minimum_should_match: ids.identifierOnly ? '100%' : BROWSE_MSM,
            _name: 'primary',
          },
        },
      ];

      // Part-number clauses stay outside the msm guard: a buyer pasting a
      // number must still resolve it, and the outer minimum_should_match of 1
      // lets either signal satisfy the query on its own.
      //
      // The numbers come from the query's identifier tokens, not the whole
      // string, so "52119-60481", "OEM 5211960481" and "toyota 5211960481
      // bumper" all probe 5211960481. A query with no identifier token falls
      // back to the whole normalised string, as before.
      const exactNumbers = ids.partNumbers.length
        ? ids.partNumbers
        : [normalizePartNumber(qq)].filter(Boolean);
      const altNumbers = ids.partNumbers.length
        ? ids.probes.filter((probe) => !exactNumbers.includes(probe))
        : partNumberVariants(qq).slice(1);

      if (exactNumbers.length) {
        should.push({
          terms: {
            normalizedPartNumbers: exactNumbers,
            boost: 60,
            _name: 'primary',
          },
        });
      }
      // Alternate forms of the same number ("A2115410001" -> "2115410001",
      // seller prefixes, leading zeros), scored below the exact form.
      if (altNumbers.length) {
        should.push({
          terms: {
            normalizedPartNumbers: altNumbers,
            boost: 40,
            _name: 'primary',
          },
        });
      }

      // Most live documents were written by the bulk reindex script and have
      // an empty `normalizedPartNumbers`, so the two clauses above cannot
      // find them. `oeNumbers` and `manufacturerPartNumber.keyword` are on
      // every document; they store the number as the seller wrote it, so they
      // are probed with the compact form and with a separator-insensitive
      // pattern ("521190K510" finds a stored "52119-0K510").
      const allProbes = [...exactNumbers, ...altNumbers];
      if (ids.partNumbers.length && allProbes.length) {
        should.push({
          terms: { oeNumbers: allProbes, boost: 55, _name: 'primary' },
        });
        should.push({
          terms: {
            'manufacturerPartNumber.keyword': allProbes,
            boost: 55,
            _name: 'primary',
          },
        });
        for (const probe of allProbes.slice(0, 6)) {
          const pattern = separatorInsensitivePattern(probe);
          if (!pattern) continue;
          for (const field of ['oeNumbers', 'manufacturerPartNumber.keyword']) {
            should.push({
              regexp: {
                [field]: {
                  value: pattern,
                  case_insensitive: true,
                  boost: 45,
                  _name: 'primary',
                },
              },
            });
          }
        }
      }

      if (includeInterchange && exactNumbers.length) {
        should.push({
          terms: {
            interchangePartNumbers: [...exactNumbers, ...altNumbers],
            boost: 25,
            _name: 'interchange',
          },
        });
      }
      // Equivalent names ("headlight" / "headlamp", "bonnet" / "hood"). Not
      // for a query that is only part numbers.
      if (includeSynonyms && !ids.identifierOnly) {
        const synonyms = synonymClause(qq);
        if (synonyms) should.push(synonyms);
      }
      return { bool: { should, minimum_should_match: 1 } };
    };

    let qClause = clauseFor(hasQuery ? q : undefined);
    let must: any[] = qClause ? [qClause] : [{ match_all: {} }];

    // --- filters: AND across dimensions, OR within (terms). ---
    // Source-tag and price refinements are offer-level constraints. Keeping
    // them nested makes the result total, the displayed lowest offer, and
    // price sorting agree when a part has several offers.
    const offerFilter: any[] = [{ exists: { field: 'offers.sellerId' } }];
    if (sourceTags.length)
      offerFilter.push({ terms: { 'offers.sourceTag': sourceTags } });
    // One range in the buyer's currency, converted for each offer currency.
    const priceCurrency = resolvePriceCurrency(opts.priceCurrency);
    const priceRangeFilter =
      minPrice != null || maxPrice != null
        ? offerPriceRangeQuery(minPrice, maxPrice, priceCurrency)
        : null;
    if (priceRangeFilter) offerFilter.push(priceRangeFilter);
    // Condition is a property of an offer, and the part-level `conditions`
    // roll-up is empty on every live document (0 of 106,671 on 2026-12-10), so
    // the old `conditions.keyword` filter returned nothing for NEW and for
    // USED. Filtering the nested offer also means condition, price and source
    // tag constrain the SAME offer.
    if (conditions.length)
      offerFilter.push({ terms: { 'offers.condition': conditions } });

    const matchingOffersFilter = {
      nested: {
        path: 'offers',
        query: { bool: { filter: offerFilter } },
      },
    };
    const baseFilters: any[] = [
      // Browse only parts that still have at least one indexed offer.
      matchingOffersFilter,
      buyerFilter(hidePhotos),
    ];
    if (cats.length) baseFilters.push({ terms: { 'category.keyword': cats } });
    if (groups.length)
      baseFilters.push({ terms: { 'categoryGroup.keyword': groups } });
    if (brands.length) baseFilters.push({ terms: { 'brand.keyword': brands } });
    if (makes.length) baseFilters.push({ terms: { 'makes.keyword': makes } });
    if (partTypes.length)
      baseFilters.push({ terms: { 'partType.keyword': partTypes } });
    const vehicleFilter = vehicleConfigId
      ? { term: { fitments: vehicleConfigId } }
      : null;
    if (vehicleFilter) baseFilters.push(vehicleFilter);
    if (vehicleScope) baseFilters.push(vehicleScope.filter);
    if (brandScope) baseFilters.push(brandScope.filter);
    // Buyer visibility only, with none of the buyer's own refinements.
    const visibilityFilters: any[] = [
      {
        nested: {
          path: 'offers',
          query: {
            bool: { filter: [{ exists: { field: 'offers.sellerId' } }] },
          },
        },
      },
      buyerFilter(hidePhotos),
    ];
    const hasRefinements =
      cats.length > 0 ||
      groups.length > 0 ||
      brands.length > 0 ||
      makes.length > 0 ||
      partTypes.length > 0 ||
      conditions.length > 0 ||
      sourceTags.length > 0 ||
      minPrice != null ||
      maxPrice != null;

    // --- sort. Relevance only means something for a keyword; a no-query
    //     browse falls back to newest so the feed is stable, not arbitrary. ---
    // A search that was read entirely into a scope ("lemfoerder", "bosch
    // bmw") is still a search: Best match then means the scope's preferences,
    // listings with a photo, then newest.
    const useRelevance =
      (sort === 'relevance' || sort === 'recommended') &&
      (hasQuery || !!vehicleScope || !!brandScope);

    /**
     * Relevance may use image availability as a small tie-breaker, but an
     * explicit buyer sort must remain monotonic. Putting this before price or
     * createdAt made "high to low" and "newest" lie whenever an imageless
     * listing crossed an imaged one.
     */
    const imagesFirst = { hasImage: { order: 'desc', missing: '_last' } };
    // A listing not graded yet counts as a good cover, after the graded ones.
    const coversFirst = {
      coverGrade: { order: 'desc', missing: 1, unmapped_type: 'byte' },
    };
    const takingTurns = {
      browseSlot: { order: 'asc', missing: '_last', unmapped_type: 'integer' },
    };

    // Final unique tiebreak on the document id: without it, results tied on
    // score / price / createdAt at a page boundary can swap order across
    // segment merges, duplicating or dropping items between pages. The
    // The live canonical_parts index maps id as a top-level keyword. Keep
    // this tied to the live mapping rather than assuming a .keyword child.
    const idTiebreak = { id: { order: 'asc' } };

    // A part's price is its cheapest offer that matches the active offer
    // filters (condition, price, source tag), compared in one currency. The
    // nested filter always applies: with no offer filter chosen it is just
    // "offers that exist", so this one clause replaces the old split between
    // the nested sort and the top-level `minPrice` field, which carries no
    // currency and could not be converted.
    const offerPriceSort = (order: 'asc' | 'desc') => ({
      _script: {
        type: 'number',
        order,
        mode: 'min',
        nested: {
          path: 'offers',
          filter: { bool: { filter: offerFilter } },
        },
        script: {
          lang: 'painless',
          source: OFFER_PRICE_IN_AED_SCRIPT,
          params: {
            rates: FX_TO_AED,
            // An offer with no price goes last in either direction.
            missing: order === 'asc' ? 1e15 : -1,
          },
        },
      },
    });

    // New parts lead a wear or service category ("Brake Pads") when the buyer
    // has not asked for a condition. A part counts as new when one of its
    // offers that match the active filters is new.
    const newOffersFirst = {
      _script: {
        type: 'number',
        order: 'desc',
        mode: 'max',
        nested: {
          path: 'offers',
          filter: { bool: { filter: offerFilter } },
        },
        script: {
          lang: 'painless',
          source:
            "doc['offers.condition'].size() != 0 && doc['offers.condition'].value == 'NEW' ? 1 : 0",
        },
      },
    };
    const preferNew =
      cats.length > 0 && cats.every(isServiceCategory) && !conditions.length;

    const sortClause: any[] = useRelevance
      ? // Deliberately NOT images-first: on a part-number query an exact
        // match must win even without a photo, or the search stops being
        // usable for the identifier lookups this catalogue exists to serve.
        // Image preference is applied as a score nudge instead (see the
        // `should` clause below) and as a tiebreaker here.
        [
          { _score: { order: 'desc' } },
          imagesFirst,
          coversFirst,
          { createdAt: { order: 'desc' } },
          idTiebreak,
        ]
      : sort === 'price_asc'
        ? [
            offerPriceSort('asc'),
            { createdAt: { order: 'desc' } },
            idTiebreak,
          ]
        : sort === 'price_desc'
          ? [
              offerPriceSort('desc'),
              { createdAt: { order: 'desc' } },
              idTiebreak,
            ]
          : sort === 'recommended'
            ? [
                ...(preferNew ? [newOffersFirst] : []),
                imagesFirst,
                coversFirst,
                takingTurns,
                { createdAt: { order: 'desc' } },
                idTiebreak,
              ]
            : [{ createdAt: { order: 'desc' } }, idTiebreak];

    // --- scoped facets. Each dimension aggregates over every OTHER active
    //     filter (incl. the keyword), so counts answer "if I add this, how
    //     many results?" rather than the global total. ---
    const facetFilter = (exclude: string | string[]): any[] => {
      // category + categoryGroup are one conceptual dimension (a category
      // belongs to exactly one group) — excluding either alone would let a
      // selected category zero out every *other* group's count/nested
      // categories, trapping the buyer in whichever group their pick
      // happens to belong to. Both callers below exclude both together.
      const excluded = Array.isArray(exclude) ? exclude : [exclude];
      const skip = (field: string) => excluded.includes(field);
      const scopedOffers: any[] = [{ exists: { field: 'offers.sellerId' } }];
      if (!skip('sourceTag') && sourceTags.length)
        scopedOffers.push({ terms: { 'offers.sourceTag': sourceTags } });
      if (!skip('price') && priceRangeFilter)
        scopedOffers.push(priceRangeFilter);
      if (!skip('condition') && conditions.length)
        scopedOffers.push({ terms: { 'offers.condition': conditions } });
      const f: any[] = [
        {
          nested: {
            path: 'offers',
            query: { bool: { filter: scopedOffers } },
          },
        },
        buyerFilter(hidePhotos),
      ];
      if (!skip('category') && cats.length)
        f.push({ terms: { 'category.keyword': cats } });
      if (!skip('categoryGroup') && groups.length)
        f.push({ terms: { 'categoryGroup.keyword': groups } });
      if (!skip('brand') && brands.length)
        f.push({ terms: { 'brand.keyword': brands } });
      if (!skip('make') && makes.length)
        f.push({ terms: { 'makes.keyword': makes } });
      if (!skip('partType') && partTypes.length)
        f.push({ terms: { 'partType.keyword': partTypes } });
      // The vehicle is context, not a facet: it scopes every count.
      if (vehicleConfigId) f.push({ term: { fitments: vehicleConfigId } });
      if (vehicleScope) f.push(vehicleScope.filter);
      if (brandScope) f.push(brandScope.filter);
      if (qClause) f.push(qClause);
      return f;
    };
    /** Offer-level filters other than condition, for the condition facet. */
    const conditionFacetOfferFilter = (): any[] => {
      const scoped: any[] = [{ exists: { field: 'offers.sellerId' } }];
      if (sourceTags.length)
        scoped.push({ terms: { 'offers.sourceTag': sourceTags } });
      if (priceRangeFilter) scoped.push(priceRangeFilter);
      return scoped;
    };
    // Rebuilt per attempt: `facetFilter` closes over `qClause`, which is
    // reassigned below when an adjusted query is applied, and facet counts
    // must describe the result set the buyer is actually looking at.
    const buildAggs = () => ({
      categories: {
        filter: {
          bool: { filter: facetFilter(['category', 'categoryGroup']) },
        },
        aggs: {
          names: {
            terms: {
              field: 'category.keyword',
              size: 200,
              order: { _key: 'asc' },
            },
          },
        },
      },
      // Nested: each group bucket carries its own category sub-buckets, so
      // the sidebar can render group -> category hierarchy from one response
      // instead of guessing a category->group mapping client-side. Parts
      // with no categoryGroup (not yet covered by a categorization pass)
      // fall into "Other" rather than vanishing from the facet entirely.
      categoryGroups: {
        filter: {
          bool: { filter: facetFilter(['category', 'categoryGroup']) },
        },
        aggs: {
          names: {
            terms: {
              field: 'categoryGroup.keyword',
              size: 200,
              missing: 'Other',
              order: { _key: 'asc' },
            },
            aggs: {
              categories: {
                terms: {
                  field: 'category.keyword',
                  size: 200,
                  order: { _key: 'asc' },
                },
              },
            },
          },
        },
      },
      brands: {
        filter: { bool: { filter: facetFilter('brand') } },
        aggs: {
          names: {
            terms: {
              field: 'brand.keyword',
              size: 200,
              order: { _key: 'asc' },
            },
          },
        },
      },
      makes: {
        filter: { bool: { filter: facetFilter('make') } },
        aggs: {
          names: {
            terms: {
              field: 'makes.keyword',
              size: 200,
              order: { _key: 'asc' },
            },
          },
        },
      },
      partTypes: {
        filter: { bool: { filter: facetFilter('partType') } },
        aggs: {
          names: {
            terms: {
              field: 'partType.keyword',
              size: 50,
              order: { _key: 'asc' },
            },
          },
        },
      },
      // Counted on the nested offers and walked back up with reverse_nested,
      // so each bucket is "parts with at least one such offer", the same unit
      // as the result total, rather than a count of offers.
      conditions: {
        filter: { bool: { filter: facetFilter('condition') } },
        aggs: {
          offers: {
            nested: { path: 'offers' },
            aggs: {
              matching: {
                filter: { bool: { filter: conditionFacetOfferFilter() } },
                aggs: {
                  names: {
                    terms: {
                      field: 'offers.condition',
                      size: 20,
                      order: { _key: 'asc' },
                    },
                    aggs: { parts: { reverse_nested: {} } },
                  },
                },
              },
            },
          },
        },
      },
      sourceTags: {
        filter: { bool: { filter: facetFilter('sourceTag') } },
        aggs: {
          names: {
            terms: {
              field: 'sourceTags.keyword',
              size: 50,
              order: { _key: 'asc' },
            },
          },
        },
      },
    });

    /**
     * Called only when the query as typed matched nothing. Works out which
     * words no listing mentions, whether a spelling fix or leaving those
     * words out gives results, and otherwise which shorter searches do.
     * Two or three count-only requests; never throws.
     */
    const resolveNoMatch = async (): Promise<BrowseRelaxation | null> => {
      try {
        const terms = queryTerms(q ?? '');
        if (terms.length === 0) return null;

        // Request 1: how many listings mention each word (catalogue-wide, so
        // "no listing mentions X" is true whatever filters are on), and what
        // the index offers as a spelling for the rare ones.
        const termFilters: Record<string, any> = {};
        terms.forEach((term, i) => {
          termFilters[`t${i}`] = {
            multi_match: {
              query: term,
              fields: BROWSE_TEXT_FIELDS,
              minimum_should_match: '100%',
            },
          };
        });
        const first = await this.client.search({
          index: this.INDEX_NAME,
          body: {
            size: 0,
            track_total_hits: false,
            query: { match_none: {} },
            aggs: {
              all: {
                global: {},
                aggs: {
                  visible: {
                    filter: { bool: { filter: visibilityFilters } },
                    aggs: { terms: { filters: { filters: termFilters } } },
                  },
                },
              },
            },
            suggest: {
              text: terms.join(' '),
              spelling: {
                term: {
                  field: 'title',
                  suggest_mode: 'popular',
                  min_word_length: 4,
                  prefix_length: 1,
                  max_edits: 2,
                  size: 3,
                },
              },
            },
          } as any,
        });
        const firstBody = first.body as any;
        const termBuckets =
          firstBody.aggregations?.all?.visible?.terms?.buckets ?? {};
        const counts = new Map<string, number>();
        terms.forEach((term, i) =>
          counts.set(term, Number(termBuckets[`t${i}`]?.doc_count ?? 0)),
        );
        const spelling = new Map<string, SpellingOption[]>();
        for (const entry of firstBody.suggest?.spelling ?? []) {
          if (!entry?.text || !Array.isArray(entry.options)) continue;
          spelling.set(
            String(entry.text),
            entry.options.map((option: any) => ({
              text: String(option.text),
              freq: Number(option.freq ?? 0),
              score: Number(option.score ?? 0),
            })),
          );
        }

        const unknown = terms.filter((term) => (counts.get(term) ?? 0) === 0);
        const known = terms.filter((term) => (counts.get(term) ?? 0) > 0);
        const corrections = pickCorrections(terms, counts, spelling);

        // Request 2: count each candidate under the buyer's current filters,
        // with the same clause a search for it would run, so a count shown
        // next to a suggestion is the count the buyer gets on clicking it.
        const corrected: RelaxationCandidate | null = corrections.length
          ? { query: applyCorrections(terms, corrections), dropped: [] }
          : null;
        const withoutUnknown: RelaxationCandidate | null =
          unknown.length && known.length
            ? { query: known.join(' '), dropped: unknown }
            : null;
        const shorter: RelaxationCandidate[] =
          known.length >= 2
            ? dropVariants(known, 1).map((variant) => ({
                query: variant.query,
                dropped: [...unknown, ...variant.dropped],
              }))
            : [];
        // The corrected query one word shorter, for when the corrected query
        // itself finds nothing: "nissan patrol hedlight" has no listing as
        // "nissan patrol headlight" either, but "nissan headlight" does.
        const originalOf = new Map(corrections.map((c) => [c.to, c.from]));
        const correctedShorter: RelaxationCandidate[] =
          corrected && terms.length >= 2
            ? dropVariants(corrected.query.split(' '), 1).map((variant) => ({
                query: variant.query,
                dropped: variant.dropped.map(
                  (word) => originalOf.get(word) ?? word,
                ),
              }))
            : [];
        const countCandidates = async (
          candidates: RelaxationCandidate[],
          withScopeCounts: boolean,
        ) => {
          const filters: Record<string, any> = {};
          candidates.forEach((candidate, i) => {
            filters[`c${i}`] = clauseFor(candidate.query) ?? {
              match_none: {},
            };
          });
          const typed = clauseFor(q) ?? { match_none: {} };
          const wantVehicle = withScopeCounts && !!vehicleFilter;
          const wantFilters = withScopeCounts && hasRefinements;
          if (!candidates.length && !wantVehicle && !wantFilters) {
            return {
              totals: [] as RelaxationAlternative[],
              withoutVehicle: undefined as number | undefined,
              withoutFilters: undefined as number | undefined,
            };
          }
          const response = await this.client.search({
            index: this.INDEX_NAME,
            body: {
              size: 0,
              track_total_hits: false,
              query: { match_none: {} },
              aggs: {
                all: {
                  global: {},
                  aggs: {
                    ...(candidates.length
                      ? {
                          scoped: {
                            filter: { bool: { filter: baseFilters } },
                            aggs: { candidates: { filters: { filters } } },
                          },
                        }
                      : {}),
                    ...(wantVehicle
                      ? {
                          withoutVehicle: {
                            filter: {
                              bool: {
                                must: [typed],
                                filter: baseFilters.filter(
                                  (filter) => filter !== vehicleFilter,
                                ),
                              },
                            },
                          },
                        }
                      : {}),
                    ...(wantFilters
                      ? {
                          withoutFilters: {
                            filter: {
                              bool: {
                                must: [typed],
                                // What was read out of the search stays:
                                // the link this count sits on keeps the
                                // typed words, which read back the same.
                                filter: [
                                  ...visibilityFilters,
                                  ...(vehicleFilter ? [vehicleFilter] : []),
                                  ...(vehicleScope ? [vehicleScope.filter] : []),
                                  ...(brandScope ? [brandScope.filter] : []),
                                ],
                              },
                            },
                          },
                        }
                      : {}),
                  },
                },
              },
            } as any,
          });
          const all = (response.body as any).aggregations?.all ?? {};
          const buckets = all.scoped?.candidates?.buckets ?? {};
          return {
            totals: candidates.map((candidate, i) => ({
              ...candidate,
              total: Number(buckets[`c${i}`]?.doc_count ?? 0),
            })),
            withoutVehicle: all.withoutVehicle?.doc_count as number | undefined,
            withoutFilters: all.withoutFilters?.doc_count as number | undefined,
          };
        };

        const roundOne = [
          ...(corrected ? [corrected] : []),
          ...(withoutUnknown ? [withoutUnknown] : []),
          ...shorter,
          ...correctedShorter,
        ];
        const counted = await countCandidates(roundOne, true);
        const totalOf = (candidate: RelaxationCandidate | null) =>
          candidate
            ? (counted.totals.find((c) => c.query === candidate.query)?.total ??
              0)
            : 0;

        let applied: AppliedRelaxation | undefined;
        if (corrected && totalOf(corrected) > 0) {
          applied = {
            kind: 'spelling',
            query: corrected.query,
            corrections,
          };
        } else if (
          // A word with a likely spelling is a word the buyer meant. Leaving
          // it out and showing the rest ("honda civic" for "honda civic
          // alternater") answers a different question, so that case gets the
          // alternatives below instead.
          corrections.length === 0 &&
          withoutUnknown &&
          totalOf(withoutUnknown) > 0 &&
          knownWordsCarryTheQuery(terms, unknown)
        ) {
          applied = {
            kind: 'dropped',
            query: withoutUnknown.query,
            dropped: unknown,
          };
        }

        let alternatives: RelaxationAlternative[] = [];
        if (!applied) {
          let pool = counted.totals;
          // Nothing one word shorter matches either: try two words shorter
          // and the single words, so there is always somewhere to go.
          if (!pool.some((c) => c.total > 0) && known.length >= 3) {
            const deeper = [
              ...(known.length >= 4 && known.length <= 6
                ? dropVariants(known, 2)
                : []),
              ...dropVariants(known, known.length - 1),
            ].map((variant) => ({
              query: variant.query,
              dropped: [...unknown, ...variant.dropped],
            }));
            pool = (await countCandidates(deeper, false)).totals;
          }
          alternatives = rankAlternatives(pool);
        }

        return {
          ...(applied ? { applied } : {}),
          unknownTerms: unknown,
          alternatives,
          ...(typeof counted.withoutVehicle === 'number'
            ? { withoutVehicle: counted.withoutVehicle }
            : {}),
          ...(typeof counted.withoutFilters === 'number'
            ? { withoutFilters: counted.withoutFilters }
            : {}),
        };
      } catch (error) {
        this.logger.warn(
          `browseParts no-match analysis failed: ${(error as Error)?.message}`,
        );
        return null;
      }
    };

    /**
     * Called only when a part-number search matched nothing. Looks for stored
     * numbers that start with what was typed and counts each one with the same
     * clause a search for it would run. Two count-only requests; never throws.
     */
    const suggestNumbers = async (): Promise<
      Array<{ number: string; total: number }>
    > => {
      try {
        const forms = partialNumberForms(identifiers.partNumbers);
        const patterns = forms
          .map((form) => startsWithPattern(form))
          .filter((pattern): pattern is string => !!pattern);
        if (patterns.length === 0) return [];
        const typed = new Set(forms);
        const include = patterns.map((pattern) => `(${pattern})`).join('|');
        const fields = ['oeNumbers', 'manufacturerPartNumber.keyword'];

        const found = await this.client.search({
          index: this.INDEX_NAME,
          body: {
            size: 0,
            track_total_hits: false,
            query: {
              bool: {
                filter: baseFilters,
                should: fields.flatMap((field) =>
                  patterns.map((pattern) => ({
                    regexp: { [field]: { value: pattern } },
                  })),
                ),
                minimum_should_match: 1,
              },
            },
            aggs: {
              oe: { terms: { field: 'oeNumbers', include, size: 12 } },
              mpn: {
                terms: {
                  field: 'manufacturerPartNumber.keyword',
                  include,
                  size: 12,
                },
              },
            },
          } as any,
        });
        const aggs = (found.body as any).aggregations ?? {};
        // The same number is often stored with and without dashes; keep one
        // spelling of each, the most used.
        const byNumber = new Map<string, { number: string; seen: number }>();
        for (const bucket of [
          ...(aggs.oe?.buckets ?? []),
          ...(aggs.mpn?.buckets ?? []),
        ]) {
          const stored = String(bucket.key ?? '').trim();
          // Some rows hold several numbers in one value ("212-820-00-08,
          // 2128200008"). That is not one number to suggest.
          if (/[,;]/.test(stored)) continue;
          const key = normalizePartNumber(stored);
          if (!key || typed.has(key)) continue;
          const seen = Number(bucket.doc_count ?? 0);
          const current = byNumber.get(key);
          if (!current || seen > current.seen)
            byNumber.set(key, { number: stored, seen });
        }
        const candidates = [...byNumber.values()]
          .sort((a, b) => b.seen - a.seen || a.number.localeCompare(b.number))
          .slice(0, MAX_NUMBER_SUGGESTIONS * 2);
        if (candidates.length === 0) return [];

        const filters: Record<string, any> = {};
        candidates.forEach((candidate, i) => {
          filters[`n${i}`] = clauseFor(candidate.number) ?? { match_none: {} };
        });
        const counted = await this.client.search({
          index: this.INDEX_NAME,
          body: {
            size: 0,
            track_total_hits: false,
            query: { bool: { filter: baseFilters } },
            aggs: { numbers: { filters: { filters } } },
          } as any,
        });
        const buckets =
          (counted.body as any).aggregations?.numbers?.buckets ?? {};
        return candidates
          .map((candidate, i) => ({
            number: candidate.number,
            total: Number(buckets[`n${i}`]?.doc_count ?? 0),
          }))
          .filter((suggestion) => suggestion.total > 0)
          .sort(
            (a, b) => b.total - a.total || a.number.localeCompare(b.number),
          )
          .slice(0, MAX_NUMBER_SUGGESTIONS);
      } catch (error) {
        this.logger.warn(
          `browseParts number suggestions failed: ${(error as Error)?.message}`,
        );
        return [];
      }
    };

    // Deep-page guard: from + size must stay inside max_result_window or
    // OpenSearch throws. Pages beyond the window return no items — but they
    // must still report the TRUE total (a cheap size:0 count) plus a
    // pageOutOfRange flag. Returning a fake total: 0 here made a hand-edited
    // or stale URL claim the whole catalog was empty ("No parts match").
    const from = (pageNum - 1) * size;
    if (from + size > this.maxResultWindow) {
      try {
        const countQuery = (clause: any | null) =>
          this.client.search({
            index: this.INDEX_NAME,
            body: {
              size: 0,
              track_total_hits: true,
              query: {
                bool: {
                  must: clause ? [clause] : [{ match_all: {} }],
                  filter: baseFilters,
                },
              },
            } as any,
          });
        const totalOf = (res: any) => {
          const t = res.body.hits.total;
          return typeof t === 'number' ? t : Number(t?.value || 0);
        };
        let countRes = await countQuery(qClause);
        let total = totalOf(countRes);
        let relaxed = false;
        let relaxation: BrowseRelaxation | null = null;
        // Same rule as in-window pages: when an adjusted query is applied, a
        // deep URL reports that query's total, so it agrees with page 1
        // instead of contradicting it.
        if (hasQuery && total === 0 && !identifiers.identifierOnly) {
          relaxation = await resolveNoMatch();
          if (relaxation?.applied) {
            countRes = await countQuery(clauseFor(relaxation.applied.query));
            total = totalOf(countRes);
            relaxed = total > 0;
          }
        }
        return {
          items: [],
          total,
          totalRelation: 'eq',
          page: pageNum,
          limit: size,
          maxPage,
          facets: emptyFacets(),
          ...(relaxed ? { relaxed } : {}),
          ...(relaxation ? { relaxation } : {}),
          pageOutOfRange: true,
        };
      } catch (error) {
        this.logger.error('browseParts out-of-range count failed', error.stack);
        return {
          items: [],
          total: 0,
          totalRelation: 'eq',
          page: pageNum,
          limit: size,
          maxPage,
          facets: emptyFacets(),
          pageOutOfRange: true,
          searchFailed: true,
        };
      }
    }

    try {
      const runSearch = () =>
        this.client.search({
          index: this.INDEX_NAME,
          body: {
            from,
            size,
            track_total_hits: true,
            query: {
              bool: {
                must,
                filter: baseFilters,
                // Score-only preference for listings with a photo. This sits
                // in the OUTER bool, where `should` alongside a `must`
                // contributes to score without widening the match set — the
                // same clause inside `clauseFor`'s bool would satisfy its
                // `minimum_should_match: 1` and make every imaged listing
                // match every query.
                //
                // The boost is small on purpose: it separates otherwise
                // comparable results without ever outranking an exact
                // part-number hit, which scores ~60.
                //
                // A vehicle scope may add its own preferences here (a typed
                // model year). They order results and never widen them.
                should: [
                  { term: { hasImage: { value: true, boost: 2 } } },
                  // The same small nudge for a cover that shows the part.
                  {
                    constant_score: {
                      filter: {
                        bool: { must_not: [{ term: { coverGrade: 0 } }] },
                      },
                      boost: 2,
                    },
                  },
                  ...(vehicleScope?.boosts ?? []),
                  ...(brandScope?.boosts ?? []),
                ],
              },
            },
            sort: sortClause,
            // `global` matters. Each facet below re-applies every filter
            // EXCEPT its own dimension, but an aggregation normally runs inside
            // the query's result set, where the facet's own filter has already
            // been applied. Without `global`, choosing "BMW" left only makes
            // that co-occur with BMW in the list, and choosing "New" removed
            // "Used" altogether, so a buyer could not widen or switch within a
            // facet without clearing it first.
            ...(includeFacets
              ? { aggs: { all: { global: {}, aggs: buildAggs() } } }
              : {}),
          } as any,
        });

      let response = await runSearch();
      let relaxed = false;
      let relaxation: BrowseRelaxation | null = null;
      let numberSuggestions: Array<{ number: string; total: number }> = [];

      // A query that matches nothing as typed is handed to `resolveNoMatch`,
      // which may apply a stated adjustment (a spelling fix, or leaving out
      // words no listing mentions) and otherwise returns the closest shorter
      // searches. It runs on EVERY page: adjusting only page 1 made page 1
      // report one total while page 2+ re-ran the typed query, returned
      // total 0, and rendered "No matching parts" one click later.
      //
      // Only a genuinely empty result set triggers it. Padding a thin one is
      // worse than leaving it thin: a pasted part number legitimately returns
      // a single hit, and treating that as a failed search mislabels a perfect
      // match. `hits.total` is page-independent, so the check is just as
      // accurate on deep pages as on page 1.
      if (hasQuery) {
        const strictTotalRaw = response.body.hits.total;
        const strictTotal =
          typeof strictTotalRaw === 'number'
            ? strictTotalRaw
            : Number(strictTotalRaw?.value || 0);
        // A query that is only part numbers is never adjusted. The old retry
        // turned "ZZ99-000-XX1" into 170 parts that merely shared a "000"
        // group; for an identifier the honest answer is "no part with this
        // number".
        if (
          strictTotal === 0 &&
          !identifiers.identifierOnly &&
          relaxOnNoMatch
        ) {
          relaxation = await resolveNoMatch();
          if (relaxation?.applied) {
            qClause = clauseFor(relaxation.applied.query);
            must = qClause ? [qClause] : [{ match_all: {} }];
            response = await runSearch();
            relaxed = true;
          }
        }
        // An unknown number stays a zero, but a partial one gets the full
        // numbers that start with it, for the buyer to choose from.
        if (strictTotal === 0 && identifiers.identifierOnly) {
          numberSuggestions = await suggestNumbers();
        }
      }

      const totalRaw = response.body.hits.total;
      const total =
        typeof totalRaw === 'number' ? totalRaw : Number(totalRaw?.value || 0);
      const totalRelation: 'eq' | 'gte' =
        typeof totalRaw !== 'number' && totalRaw?.relation === 'gte'
          ? 'gte'
          : 'eq';
      // The adjusted query was counted a moment ago; if it now finds nothing
      // (the index moved), do not claim results are being shown for it.
      if (relaxed && total === 0) relaxed = false;
      // What was also searched, for the query the results are actually for.
      const shownQuery =
        relaxed && relaxation?.applied ? relaxation.applied.query : (q ?? '');
      const synonymsUsed =
        hasQuery && includeSynonyms && total > 0 && !identifiers.identifierOnly
          ? (expandableSynonyms(shownQuery)?.segments ?? [])
              .map((segment) => ({
                term: segment.term,
                also: displayVariants(segment),
              }))
              .filter((entry) => entry.also.length > 0)
          : [];

      const aggsBody = (response.body.aggregations?.all ??
        response.body.aggregations ??
        {}) as Record<
        string,
        FacetAgg | GroupFacetAgg
      >;
      const facets: BrowseFacets = includeFacets
        ? {
            categories: bucketsOf(aggsBody.categories as FacetAgg, 'category'),
            categoryGroups: bucketsOfGroups(
              aggsBody.categoryGroups as GroupFacetAgg,
            ),
            brands: bucketsOf(aggsBody.brands as FacetAgg, 'brand'),
            makes: bucketsOf(aggsBody.makes as FacetAgg, 'make'),
            partTypes: bucketsOf(aggsBody.partTypes as FacetAgg, 'partType'),
            conditions: conditionBucketsOf(aggsBody.conditions),
            sourceTags: bucketsOf(aggsBody.sourceTags as FacetAgg, 'sourceTag'),
          }
        : emptyFacets();

      return {
        items: response.body.hits.hits.map((hit: any) => {
          // A hit that matched an interchange number but NOT a primary one was
          // found via a cross-reference — tell the buyer so, and echo back the
          // number they searched so the card can name it.
          const matched: string[] = hit.matched_queries || [];
          const viaInterchange =
            matched.includes('interchange') && !matched.includes('primary');
          return {
            id: hit._id,
            ...(hit._source as object),
            ...(viaInterchange
              ? { matchedVia: 'interchange', matchedNumber: q }
              : {}),
          };
        }),
        total,
        totalRelation,
        page: pageNum,
        limit: size,
        maxPage,
        facets,
        relaxed,
        ...(relaxation ? { relaxation } : {}),
        ...(numberSuggestions.length ? { numberSuggestions } : {}),
        ...(synonymsUsed.length ? { synonyms: synonymsUsed } : {}),
        ...(identifiers.partNumbers.length
          ? {
              partNumbers: identifiers.partNumbers,
              identifierQuery: identifiers.identifierOnly,
            }
          : {}),
      };
    } catch (error) {
      this.logger.error('browseParts failed', error.stack);
      return {
        items: [],
        total: 0,
        totalRelation: 'eq',
        page: pageNum,
        limit: size,
        maxPage,
        facets: emptyFacets(),
        searchFailed: true,
      };
    }
  }

  /**
   * How many buyer-visible parts list each vehicle configuration.
   *
   * The vehicle picker is built from this, so a make, model, year or engine
   * is only offered when vehicle search (the `fitments` term filter in
   * `browseParts`) returns something for it. The visibility filter is the one
   * `browseParts` starts from, so the counts match what a buyer then sees.
   */
  async vehicleConfigPartCounts(): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    let after: Record<string, any> | undefined;
    const hidePhotos = await this.hidingPhotos();
    // 40,096 configurations on 2026-12-10; the page cap is a runaway guard.
    for (let page = 0; page < 200; page++) {
      const response = await this.client.search({
        index: this.INDEX_NAME,
        body: {
          size: 0,
          track_total_hits: false,
          query: {
            bool: {
              filter: [
                {
                  nested: {
                    path: 'offers',
                    query: {
                      bool: {
                        filter: [{ exists: { field: 'offers.sellerId' } }],
                      },
                    },
                  },
                },
                buyerFilter(hidePhotos),
              ],
            },
          },
          aggs: {
            configs: {
              composite: {
                size: 5000,
                sources: [{ id: { terms: { field: 'fitments' } } }],
                ...(after ? { after } : {}),
              },
            },
          },
        },
      });
      const agg = (response.body as any).aggregations?.configs;
      const buckets: any[] = agg?.buckets ?? [];
      for (const bucket of buckets) {
        const id = bucket?.key?.id;
        if (typeof id === 'string' && id) counts.set(id, bucket.doc_count ?? 0);
      }
      if (!agg?.after_key || buckets.length === 0) break;
      after = agg.after_key;
    }
    return counts;
  }

  /**
   * Lightweight autocomplete suggestions. Returns the top matching parts,
   * categories, and brands for a partial query. Designed to be called on
   * every keystroke (debounced client-side) so it must be sub-100ms.
   *
   * Applies the same buyer-visibility sanitization as browseParts so only
   * parts with at least one active, buyer-visible offer surface in the
   * dropdown — never ghost listings from hidden/inactive sellers.
   */
  async suggest(q: string): Promise<{
    parts: Array<{
      id: string;
      title: string;
      brand: string | null;
      category: string | null;
      imageUrl: string | null;
      minPrice: number | null;
      currency: string | null;
      manufacturerPartNumber: string | null;
    }>;
    categories: string[];
    categoryGroups: string[];
    brands: string[];
    makes: string[];
    sourceTags: string[];
  }> {
    const hidePhotos = await this.hidingPhotos();
    try {
      const normalized = normalizePartNumber(q);
      const numberish = /\d/.test(normalized) && normalized.length >= 4;
      const textClauses: any[] = [
        {
          multi_match: {
            query: q,
            fields: [
              'title^3',
              'brand^2',
              'category',
              'manufacturerPartNumber^4',
              'oeNumbers^2',
            ],
            type: 'best_fields',
            minimum_should_match: numberish ? '100%' : '2<75%',
          },
        },
      ];
      if (!numberish && q.trim().length >= 4) {
        textClauses.push({
          match_phrase_prefix: {
            title: {
              query: q,
              boost: 2,
              max_expansions: 20,
            },
          },
        });
      }
      // Fetch more than we need so sanitization (which drops parts with no
      // buyer-visible offers) still leaves enough to fill the dropdown.
      const response = await this.client.search({
        index: this.INDEX_NAME,
        body: {
          size: 20,
          _source: [
            'id',
            'title',
            'brand',
            'category',
            'imageUrls',
            'minPrice',
            'manufacturerPartNumber',
            'offers.id',
            'offers.price',
            'offers.currency',
            'offers.sellerId',
            'offers.sellerName',
            'offers.status',
          ],
          query: {
            bool: {
              must: [
                {
                  bool: {
                    should: [
                      ...textClauses,
                      {
                        term: {
                          'normalizedPartNumbers': {
                            value: normalized,
                            boost: 80,
                          },
                        },
                      },
                      {
                        term: {
                          'interchangePartNumbers': {
                            value: normalized,
                            boost: 45,
                          },
                        },
                      },
                      {
                        term: {
                          'oeNumbers.keyword': {
                            value: normalized,
                            boost: 60,
                          },
                        },
                      },
                    ],
                    minimum_should_match: 1,
                  },
                },
              ],
              filter: [
                {
                  nested: {
                    path: 'offers',
                    query: { exists: { field: 'offers.sellerId' } },
                  },
                },
              ],
              must_not: notForBuyers(hidePhotos),
            },
          },
          aggs: {
            categories: {
              terms: {
                field: 'category.keyword',
                size: 6,
                order: { _key: 'asc' },
              },
            },
            categoryGroups: {
              terms: {
                field: 'categoryGroup.keyword',
                size: 6,
                order: { _key: 'asc' },
              },
            },
            brands: {
              terms: {
                field: 'brand.keyword',
                size: 6,
                order: { _key: 'asc' },
              },
            },
            makes: {
              terms: {
                field: 'makes.keyword',
                size: 6,
                order: { _key: 'asc' },
              },
            },
            sourceTags: {
              terms: {
                field: 'sourceTags.keyword',
                size: 6,
                order: { _key: 'asc' },
              },
            },
          },
        } as any,
      });

      const aggs: any = response.body.aggregations;

      // Apply the same buyer-visibility sanitization the regular search uses.
      // This drops parts whose only offers are from hidden/inactive sellers,
      // and recomputes minPrice from buyer-visible offers only.
      const sanitized = response.body.hits.hits
        .map((hit: any) => sanitizeSearchItem({ id: hit._id, ...hit._source }))
        .filter((item: any): item is NonNullable<typeof item> => Boolean(item))
        .slice(0, 6);

      const parts = sanitized.map((item: any) => {
        const currency =
          item.offers?.find((o: any) => o.currency)?.currency ?? null;
        return {
          id: item.id,
          title: item.title,
          brand: item.brand ?? null,
          category: item.category ?? null,
          imageUrl: item.imageUrls?.[0] ?? null,
          minPrice: item.minPrice ?? null,
          currency,
          manufacturerPartNumber: item.manufacturerPartNumber ?? null,
        };
      });

      return {
        parts,
        categories: bucketsOf(aggs?.categories, 'category')
          .map((b) => b.name)
          .slice(0, 6),
        categoryGroups: bucketsOf(aggs?.categoryGroups, 'categoryGroup')
          .map((b) => b.name)
          .slice(0, 6),
        brands: bucketsOf(aggs?.brands, 'brand')
          .map((b) => b.name)
          .slice(0, 6),
        makes: bucketsOf(aggs?.makes, 'make')
          .map((b) => b.name)
          .slice(0, 6),
        sourceTags: bucketsOf(aggs?.sourceTags, 'sourceTag')
          .map((b) => b.name)
          .slice(0, 6),
      };
    } catch (error) {
      this.logger.error(`suggest failed for "${q}"`, error.stack);
      return {
        parts: [],
        categories: [],
        categoryGroups: [],
        brands: [],
        makes: [],
        sourceTags: [],
      };
    }
  }

  /** Distinct brand/category/make/part-type facets with counts, for the homepage. */
  async getFacets() {
    const hidePhotos = await this.hidingPhotos();
    try {
      const response = await this.client.search({
        index: this.INDEX_NAME,
        body: {
          size: 0,
          query: buyerFilter(hidePhotos),
          aggs: {
            brands: {
              terms: {
                field: 'brand.keyword',
                size: 200,
                order: { _key: 'asc' },
              },
            },
            categories: {
              terms: {
                field: 'category.keyword',
                size: 200,
                order: { _key: 'asc' },
              },
            },
            categoryGroups: {
              terms: {
                field: 'categoryGroup.keyword',
                size: 200,
                missing: 'Other',
                order: { _key: 'asc' },
              },
              aggs: {
                categories: {
                  terms: {
                    field: 'category.keyword',
                    size: 200,
                    order: { _key: 'asc' },
                  },
                },
              },
            },
            makes: {
              terms: {
                field: 'makes.keyword',
                size: 200,
                order: { _key: 'asc' },
              },
            },
            partTypes: {
              terms: {
                field: 'partType.keyword',
                size: 50,
                order: { _key: 'asc' },
              },
            },
            conditions: {
              terms: {
                field: 'conditions.keyword',
                size: 50,
                order: { _key: 'asc' },
              },
            },
            sourceTags: {
              terms: {
                field: 'sourceTags.keyword',
                size: 50,
                order: { _key: 'asc' },
              },
            },
          },
        },
      });

      const aggs = (response.body.aggregations ?? {}) as {
        brands: FacetAgg;
        categories: FacetAgg;
        categoryGroups: {
          buckets?: Array<{
            key: string;
            doc_count: number;
            categories?: {
              buckets?: Array<{ key: string; doc_count: number }>;
            };
          }>;
        };
        makes: FacetAgg;
        partTypes: FacetAgg;
        conditions: FacetAgg;
        sourceTags: FacetAgg;
      };
      return {
        brands: bucketsOf(aggs.brands, 'brand'),
        categories: bucketsOf(aggs.categories, 'category'),
        categoryGroups: bucketsOfGroups({ names: aggs.categoryGroups }),
        makes: bucketsOf(aggs.makes, 'make'),
        partTypes: bucketsOf(aggs.partTypes, 'partType'),
        conditions: bucketsOf(aggs.conditions, 'condition'),
        sourceTags: bucketsOf(aggs.sourceTags, 'sourceTag'),
      };
    } catch (error) {
      this.logger.error('getFacets failed', error.stack);
      return {
        brands: [],
        categories: [],
        categoryGroups: [],
        makes: [],
        partTypes: [],
        conditions: [],
        sourceTags: [],
      };
    }
  }
}

function emptyFacets(): BrowseFacets {
  return {
    brands: [],
    categories: [],
    categoryGroups: [],
    makes: [],
    partTypes: [],
    conditions: [],
    sourceTags: [],
  };
}

/** Shape of a scoped `filter + terms` aggregation bucket list. */
type FacetAgg = {
  names?: { buckets?: Array<{ key: string; doc_count: number }> };
  buckets?: Array<{ key: string; doc_count: number }>;
};

function bucketsOf(
  agg: FacetAgg | undefined,
  field: FacetFieldName = 'generic',
): Array<{ name: string; count: number }> {
  return mergeFacetBuckets(agg?.names?.buckets ?? agg?.buckets ?? [], field);
}

/** Shape of a scoped `filter + terms` agg whose buckets nest a sub-terms agg. */
type GroupFacetAgg = {
  names?: {
    buckets?: Array<{
      key: string;
      doc_count: number;
      categories?: { buckets?: Array<{ key: string; doc_count: number }> };
    }>;
  };
  buckets?: Array<{
    key: string;
    doc_count: number;
    categories?: { buckets?: Array<{ key: string; doc_count: number }> };
  }>;
};

function bucketsOfGroups(agg: GroupFacetAgg | undefined): Array<{
  name: string;
  count: number;
  categories: Array<{ name: string; count: number }>;
}> {
  return (agg?.names?.buckets ?? agg?.buckets ?? [])
    .map((b) => ({
      name: String(b.key),
      count: b.doc_count,
      categories: mergeFacetBuckets(b.categories?.buckets ?? [], 'category'),
    }))
    .sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
    );
}

/**
 * Buckets of the nested condition facet: `parts.doc_count` is the number of
 * parts with at least one matching offer in that condition.
 */
function conditionBucketsOf(agg: any): Array<{ name: string; count: number }> {
  const buckets: any[] = agg?.offers?.matching?.names?.buckets ?? [];
  return buckets
    .map((bucket) => ({
      name: String(bucket.key ?? '').trim(),
      count: Number(bucket.parts?.doc_count ?? bucket.doc_count ?? 0),
    }))
    .filter((bucket) => bucket.name && bucket.count > 0);
}

function facetKey(value: unknown): string {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase();
}

type FacetFieldName =
  | 'brand'
  | 'category'
  | 'categoryGroup'
  | 'condition'
  | 'generic'
  | 'make'
  | 'partType'
  | 'sourceTag';

function cleanFacetNames(name: string, field: FacetFieldName): string[] {
  const cleaned = name.trim().replace(/\s+/g, ' ');
  if (!cleaned) return [];
  if (field === 'make') return canonicalizeVehicleMakes(cleaned);
  if (field === 'brand') {
    const brand = canonicalizeCatalogBrand(cleaned);
    return brand ? [brand] : [];
  }
  return [cleaned];
}

function preferDisplayName(current: string, next: string): string {
  if (!current) return next;
  const currentHasLower = /[a-z]/.test(current);
  const nextHasLower = /[a-z]/.test(next);
  if (nextHasLower && !currentHasLower) return next;
  if (
    current === current.toLocaleLowerCase() &&
    next !== next.toLocaleLowerCase()
  ) {
    return next;
  }
  if (
    next.length < current.length &&
    next.toLocaleUpperCase() === current.toLocaleUpperCase()
  ) {
    return next;
  }
  return current;
}

function mergeFacetBuckets(
  buckets: Array<{ key: string; doc_count: number }>,
  field: FacetFieldName = 'generic',
): Array<{ name: string; count: number }> {
  const merged = new Map<string, { name: string; count: number }>();
  for (const bucket of buckets) {
    for (const name of cleanFacetNames(String(bucket.key ?? ''), field)) {
      const key = facetKey(name);
      const existing = merged.get(key);
      if (existing) {
        existing.name = preferDisplayName(existing.name, name);
        existing.count += bucket.doc_count;
      } else {
        merged.set(key, { name, count: bucket.doc_count });
      }
    }
  }
  return [...merged.values()].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
  );
}
