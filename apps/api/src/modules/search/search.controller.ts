import {
  Body,
  BadRequestException,
  Controller,
  Get,
  Header,
  Logger,
  OnModuleDestroy,
  Param,
  Post,
  Query,
  NotFoundException,
  StreamableFile,
} from '@nestjs/common';
import { createReadStream } from 'fs';
import Redis from 'ioredis';
import { isBuyerVerifiedFitmentEvidence } from '@repo/catalog-contracts';
import { OpenSearchService, type BrowseSort } from './opensearch.service';
import { PrismaService } from '../../prisma.service';
import { SeoSlugService } from '../seo/seo-slug.service';
import { FebestWebsiteService } from './febest-website.service';
import { MvlOeCatalogService } from './mvl-oe-catalog.service';
import {
  sanitizeBuyerSpecifics,
  listingPartNumbers,
  partPageOffers,
  sanitizeBuyerText,
  sanitizeSearchItems,
} from './buyer-visible-offers.util';
import { resolvePriceCurrency } from './offer-price.util';
import { ModuleRef } from '@nestjs/core';
import { browsePartsReadingQuery } from './reading-browse.util';
import { PhotoHidingService } from './photo-hiding.service';
import { PhotoBlockService } from './photo-block.service';
import type { VehicleLexicon } from './query/vehicle-reading.util';
import { buildPartShippingSummary } from '../checkout/part-shipping-summary.util';
import {
  partRequiresSpecialHandling,
  ShippingService,
} from '../checkout/shipping.service';
import { EnrichmentService } from '../enrichment/enrichment.service';
import { renderInfographicSvg } from '../enrichment/infographic-renderer';
import { renderPlaceholderSvg } from '../enrichment/placeholder-svg';
import {
  normalizeSpec,
  type InfographicSpec,
} from '../enrichment/infographic-spec';
import {
  locationDiagramExists,
  locationDiagramFilePath,
} from '../enrichment/location-diagram';
import {
  normalizeMvlToken,
  modelLookupVariants,
} from '../ingestion/mvl-match.util';
import { canonicalizeCatalogBrand } from '../catalog-import/catalog-identity.util';
import { isDeadCatalogImagePath } from './image-url.util';

type CompatRow = {
  year: number | string;
  make: string;
  model: string;
  trim: string;
  engine: string;
  source?: string;
  mvlVerified?: boolean;
  epid?: string | null;
};

const MVL_MARKETS = ['US', 'DE', 'UK', 'AU'] as const;

function hasBuyerVerifiedFitment(fitment: any): boolean {
  return (
    isBuyerVerifiedFitmentEvidence(
      fitment?.evidenceLevel,
      fitment?.confidence,
      fitment?.source,
    ) ||
    (fitment?.evidence || []).some((evidence: any) =>
      isBuyerVerifiedFitmentEvidence(
        evidence.evidenceLevel,
        evidence.confidence,
        evidence.evidenceType || evidence.source,
      ),
    )
  );
}

function parsePriceParam(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

/** Maps human-readable listing-pipeline field names → camelCase keys. */
const FIELD_TO_KEY: Record<string, string> = {
  Brand: 'brandType',
  MPN: 'mpn',
  'OE Number': 'oeNumber',
  'OE Numbers': 'OE_numbers',
  Condition: 'condition',
  'Brand Type': 'brandType',
  Warranty: 'warranty',
  Placement: 'placementOnVehicle',
  Position: 'position',
  Material: 'material',
  Color: 'color',
  'Part Type': 'partType',
  'Surface Finish': 'surfaceFinish',
  'Country of Origin': 'countryOfOrigin',
  'Category Type': 'categoryType',
  Features: 'features',
  'Fitment Type': 'fitmentType',
  'Compatible Vehicles': 'compatibleVehicles',
  'Vehicle System': 'vehicleSystem',
};

@Controller('search')
export class SearchController implements OnModuleDestroy {
  private readonly logger = new Logger(SearchController.name);
  private redis: Redis | null = null;
  private redisReady = false;

  constructor(
    private readonly searchService: OpenSearchService,
    private readonly prisma: PrismaService,
    private readonly febestWebsite: FebestWebsiteService,
    private readonly mvlOeCatalog: MvlOeCatalogService,
    private readonly enrichment: EnrichmentService,
    private readonly shippingService: ShippingService,
    private readonly seoSlugs: SeoSlugService,
    private readonly moduleRef: ModuleRef,
    private readonly photoHiding: PhotoHidingService,
    private readonly photoBlocks: PhotoBlockService,
  ) {
    try {
      this.redis = new Redis({
        host: process.env.REDIS_HOST || 'localhost',
        port: Number(process.env.REDIS_PORT || 6379),
        password: process.env.REDIS_PASSWORD || undefined,
        db: Number(process.env.REDIS_SEARCH_CACHE_DB || 2),
        maxRetriesPerRequest: 2,
        retryStrategy: (times) => Math.min(times * 200, 3000),
        lazyConnect: true,
      });
      this.redis
        .connect()
        .then(() => {
          this.redisReady = true;
          this.logger.log('Search result cache connected (Redis db 2)');
        })
        .catch((err: any) =>
          this.logger.warn(
            `Search cache Redis unavailable: ${err?.message || err}`,
          ),
        );
    } catch {
      this.logger.warn('Search cache Redis init failed — caching disabled');
    }
  }

  onModuleDestroy() {
    void this.redis?.quit();
  }

  /**
   * Makes and models for reading a vehicle out of a typed search, or null
   * when they are not available yet. VehicleModule imports this module, so
   * the service is looked up at run time instead of injected.
   */
  private vehicleNames?: {
    getSearchLexicon(): Promise<VehicleLexicon | null>;
  } | null;

  private async searchLexicon(): Promise<VehicleLexicon | null> {
    if (this.vehicleNames === undefined) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { VehicleService } = require('../vehicle/vehicle.service');
        this.vehicleNames = this.moduleRef.get(VehicleService, {
          strict: false,
        });
      } catch {
        this.vehicleNames = null;
      }
    }
    try {
      return (await this.vehicleNames?.getSearchLexicon()) ?? null;
    } catch {
      return null;
    }
  }

  /** Build a stable cache key from all search params. */
  private cacheKey(prefix: string, params: Record<string, any>): string {
    const sorted = Object.entries(params)
      .filter(([, v]) => v !== undefined && v !== null && v !== '')
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${Array.isArray(v) ? v.sort().join(',') : v}`)
      .join('&');
    return `search:${prefix}:${sorted}`;
  }

  /** Try cache; return parsed JSON or null on miss. */
  private async cacheGet<T>(key: string): Promise<T | null> {
    if (!this.redisReady) return null;
    try {
      const raw = await this.redis!.get(key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  /** Set cache with TTL (default 45s). Non-blocking. */
  private cacheSet(key: string, value: any, ttlSec = 45): void {
    if (!this.redisReady) return;
    try {
      void this.redis!.set(key, JSON.stringify(value), 'EX', ttlSec);
    } catch {
      /* best-effort */
    }
  }

  // One browse query for everything. A vehicleConfigId narrows it to parts
  // with a fitment row for that vehicle; without one it falls
  // back to a general catalog browse (keyword + brand/category filters +
  // sort + pagination) so buyers can "shop all parts" without picking a
  // vehicle first — matches the browse/collection experience of Shopify etc.
  @Get('parts')
  async searchParts(
    @Query('vehicleConfigId') vehicleConfigId?: string,
    @Query('q') q?: string,
    @Query('category') category?: string,
    @Query('categoryGroup') categoryGroup?: string,
    @Query('brand') brand?: string,
    @Query('make') make?: string,
    @Query('partType') partType?: string,
    @Query('condition') condition?: string,
    @Query('sourceTag') sourceTag?: string,
    @Query('minPrice') minPrice?: string,
    @Query('maxPrice') maxPrice?: string,
    // The currency minPrice and maxPrice are typed in (the buyer's display
    // currency). Offers are stored in several currencies.
    @Query('priceCurrency') priceCurrencyParam?: string,
    @Query('sort') sort?: BrowseSort,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    // Page-size selector (24/48/72). Alias of `limit`; the buyer UI sends this.
    @Query('pageSize') pageSize?: string,
    // Lightweight response used by staged filter UIs before the buyer applies.
    @Query('countOnly') countOnly?: string,
    // Interchange search is on unless explicitly disabled (?includeInterchange=false),
    // so a superseded part number resolves by default.
    @Query('includeInterchange') includeInterchange?: string,
    // Equivalent part names are searched unless the buyer switches them off
    // (?synonyms=off).
    @Query('synonyms') synonyms?: string,
  ) {
    // A vehicle is a filter on the same browse query, not a separate search.
    // The old dedicated path ignored category, brand, price, condition and
    // sort, returned no facets, and filtered on a field that does not exist,
    // so every vehicle came back empty.
    // `pageSize` (24/48/72 selector) and `limit` (programmatic) are aliases.
    const limitNum = pageSize
      ? Math.min(parseInt(pageSize, 10), 200)
      : limit
        ? Math.min(parseInt(limit, 10), 200)
        : 24;

    const pageNum = page ? parseInt(page, 10) : 1;
    const resolvedLimit =
      Number.isFinite(limitNum) && limitNum > 0 ? limitNum : 24;
    const priceMin = parsePriceParam(minPrice);
    const priceMax = parsePriceParam(maxPrice);
    const priceCurrency = resolvePriceCurrency(priceCurrencyParam);
    const isCountOnly = countOnly === 'true';
    const conditionList = condition
      ? String(condition)
          .split(',')
          .map((v) => v.trim())
          .filter(Boolean)
      : [];
    const cacheK = this.cacheKey('browse', {
      vehicleConfigId,
      q,
      category,
      categoryGroup,
      brand,
      make,
      partType,
      condition,
      sourceTag,
      minPrice: priceMin,
      maxPrice: priceMax,
      // Only part of the key when a price filter is set.
      priceCurrency:
        priceMin != null || priceMax != null ? priceCurrency : undefined,
      sort,
      page: pageNum,
      limit: resolvedLimit,
      includeInterchange,
      synonyms: synonyms === 'off' ? 'off' : undefined,
    });
    if (!isCountOnly) {
      const cached = await this.cacheGet<any>(cacheK);
      if (cached) return cached;
    }

    const t0 = Date.now();
    // A vehicle typed into the search ("mercedes w222 headlight") is read
    // out and becomes the scope, and so is a product brand ("brembo brake
    // pads"); the rest is the part. Applies to count previews too, so a
    // count always matches the page it previews.
    const lexicon = q?.trim() ? await this.searchLexicon() : null;
    const result = await browsePartsReadingQuery(
      this.searchService,
      {
        vehicleConfigId,
        q,
        category,
        categoryGroup,
        brand,
        make,
        partType,
        condition,
        sourceTag,
        minPrice: priceMin,
        maxPrice: priceMax,
        priceCurrency,
        sort,
        page: pageNum,
        limit: resolvedLimit,
        includeInterchange: includeInterchange !== 'false',
        includeSynonyms: synonyms !== 'off',
        includeFacets: !isCountOnly,
      },
      lexicon,
    );
    if (isCountOnly) {
      return { total: result.total, totalRelation: result.totalRelation };
    }
    const visible = sanitizeSearchItems(result.items || [], {
      sourceTags: sourceTag
        ? String(sourceTag)
            .split(',')
            .map((v) => v.trim())
            .filter(Boolean)
        : [],
      conditions: conditionList,
      minPrice: priceMin,
      maxPrice: priceMax,
      priceCurrency,
    });
    await this.seoSlugs.attachSlugs(visible);
    result.items = visible;
    if (result.facets) {
      result.facets.sourceTags = [];
      delete (result.facets as any).sellers;
    }
    // Fire-and-forget: FEBEST enrichment runs in background, doesn't block response.
    void this.febestWebsite.attachImagesToSearchItems(visible).catch(() => {});
    void this.enrichment.requestEnrichmentByIds(
      (result.items || []).map((item: { id?: string }) => item.id || ''),
      { reason: 'search_results', priority: 50, limit: 3 },
    );
    if (Date.now() - t0 > 500) {
      this.logger.warn(
        `Slow browse: ${Date.now() - t0}ms q=${q || '-'} cat=${category || '-'} page=${pageNum}`,
      );
    }
    // A failed search is not a result: caching it would keep showing the
    // failure after the index has recovered.
    // Nor is a search made before the vehicle names were loaded (the first
    // seconds after a start): it would be served for 30 s after they are.
    const namesMissing = !!q?.trim() && !lexicon;
    if (!result.searchFailed && !namesMissing)
      this.cacheSet(cacheK, result, q ? 30 : 45);
    return result;
  }

  // Brand/category facets with counts, to power the browse-page filter sidebar.
  @Get('facets')
  async getFacets() {
    const facets = await this.searchService.getFacets();
    return { ...facets, sourceTags: [], sellers: [] };
  }

  // Lightweight autocomplete — returns top parts, categories, and brands
  // for a partial query. Called on every keystroke (debounced client-side).
  @Get('suggest')
  async suggest(@Query('q') q?: string) {
    const query = (q ?? '').trim();
    if (query.length < 2) {
      return {
        parts: [],
        categories: [],
        categoryGroups: [],
        brands: [],
        makes: [],
        sourceTags: [],
      };
    }
    const suggestions = await this.searchService.suggest(query);
    return { ...suggestions, sourceTags: [] };
  }

  /**
   * Validate Year/Make/Model rows against MVL in one (or few) batched queries
   * instead of findFirst-per-row-per-market. Preserves market preference order
   * US → DE → UK → AU and modelLookupVariants priority.
   * Buyer catalog is US marketplace; prefer US ePID rows when verifying.
   */
  private async mvlVerifyRows(rows: CompatRow[]): Promise<CompatRow[]> {
    type LookupKey = { year: number; nMake: string; nModel: string };
    const lookups: LookupKey[] = [];
    const seen = new Set<string>();

    const parsed = rows.map((row) => {
      const year =
        typeof row.year === 'number'
          ? row.year
          : parseInt(String(row.year), 10);
      if (
        !Number.isFinite(year) ||
        !row.make ||
        !row.model ||
        row.make === '-' ||
        row.model === '-'
      ) {
        return { row, year: NaN, nMake: '', variants: [] as string[] };
      }
      const nMake = normalizeMvlToken(row.make);
      if (!nMake)
        return { row, year: NaN, nMake: '', variants: [] as string[] };
      const variants = modelLookupVariants(row.model)
        .map((v) => normalizeMvlToken(v))
        .filter(Boolean);
      for (const nModel of variants) {
        const key = `${year}|${nMake}|${nModel}`;
        if (!seen.has(key)) {
          seen.add(key);
          lookups.push({ year, nMake, nModel });
        }
      }
      return { row, year, nMake, variants };
    });

    type Hit = {
      year: number;
      normalizedMake: string;
      normalizedModel: string;
      market: string;
      make: string | null;
      model: string | null;
      trim: string | null;
      engine: string | null;
      epid: string | null;
    };
    const hits: Hit[] = [];
    const CHUNK = 80;
    for (let i = 0; i < lookups.length; i += CHUNK) {
      const chunk = lookups.slice(i, i + CHUNK);
      const batch = await this.prisma.mvlVehicle.findMany({
        where: {
          OR: chunk.map((k) => ({
            year: k.year,
            normalizedMake: k.nMake,
            normalizedModel: k.nModel,
            market: { in: [...MVL_MARKETS] },
          })),
        },
        select: {
          year: true,
          normalizedMake: true,
          normalizedModel: true,
          market: true,
          make: true,
          model: true,
          trim: true,
          engine: true,
          epid: true,
        },
      });
      hits.push(...batch);
    }

    const marketRank = new Map<string, number>(
      MVL_MARKETS.map((m, i) => [m, i]),
    );
    // Best hit per year|make|model by market preference
    const bestByKey = new Map<string, Hit>();
    for (const hit of hits) {
      const key = `${hit.year}|${hit.normalizedMake}|${hit.normalizedModel}`;
      const existing = bestByKey.get(key);
      if (!existing) {
        bestByKey.set(key, hit);
        continue;
      }
      const prev = marketRank.get(existing.market) ?? 99;
      const next = marketRank.get(hit.market) ?? 99;
      if (next < prev) bestByKey.set(key, hit);
    }

    return parsed.map(({ row, year, nMake, variants }) => {
      if (!Number.isFinite(year) || !nMake || variants.length === 0) {
        return { ...row, mvlVerified: false };
      }
      for (const nModel of variants) {
        const hit = bestByKey.get(`${year}|${nMake}|${nModel}`);
        if (hit) {
          return {
            ...row,
            year,
            make: hit.make || row.make,
            model: hit.model || row.model,
            trim: row.trim && row.trim !== '-' ? row.trim : hit.trim || '-',
            engine:
              row.engine && row.engine !== '-' ? row.engine : hit.engine || '-',
            mvlVerified: true,
            epid: hit.epid || null,
          };
        }
      }
      return { ...row, mvlVerified: false };
    });
  }

  // Direct canonical-part lookup for product detail pages, bypassing
  // fitment-first search since the buyer already knows the exact part id.
  //
  // A part whose offers have all sold out is a 404, which is how carts, saved
  // parts and other callers learn that it is gone. The product page passes
  // `soldOut=1` to get the part anyway, its offers marked out of stock, so a
  // buyer with an old link sees "Sold out" and a way on.
  @Get('parts/:id')
  async getPart(
    @Param('id') id: string,
    @Query('soldOut') showSoldOut?: string,
  ) {
    const part = await this.prisma.canonicalPart.findUnique({
      where: { id },
      include: {
        offers: {
          where: {
            status: 'ACTIVE',
            seller: { onboardingStatus: 'ACTIVE' },
          },
          // Seller profile carries the buyer-facing policy data (returns
          // window, warranty, fulfilment SLA, country) shown on the PDP.
          include: {
            seller: { include: { profile: true } },
            inventory: { include: { warehouse: true } },
            prices: true,
            salvageUnits: {
              include: { donorVehicle: { include: { make: true } } },
            },
          },
        },
        primaryBrand: true,
        partNumbers: { include: { brand: true, vehicleMake: true } },
        media: { orderBy: { sortOrder: 'asc' } },
        salvageUnits: {
          include: { donorVehicle: { include: { make: true } } },
        },
        fitments: {
          include: {
            evidence: true,
            vehicleConfig: {
              include: {
                generation: {
                  include: { model: { include: { make: true } } },
                },
              },
            },
          },
        },
      },
    });

    if (!part) {
      throw new NotFoundException(`Part ${id} not found`);
    }

    const { offers: buyerOffers, soldOut } = partPageOffers(
      part.offers,
      showSoldOut === '1',
    );
    if (buyerOffers.length === 0) {
      throw new NotFoundException(`Part ${id} has no active offers`);
    }
    const partWithOffers = { ...part, offers: buyerOffers };

    // Flatten each fitment's vehicle chain into a friendly display string
    // (e.g. "2010-2015 Audi Q7") for the product page, without exposing the
    // full relational shape to the frontend.
    let compatibleVehicles = partWithOffers.fitments.map((f) => {
      const gen = f.vehicleConfig.generation;
      const model = gen.model;
      const make = model.make;
      const years =
        gen.startYear === gen.endYear
          ? `${gen.startYear}`
          : `${gen.startYear}-${gen.endYear}`;
      return {
        label: `${years} ${make.name} ${model.name}`,
        make: make.name,
        model: model.name,
        startYear: gen.startYear,
        endYear: gen.endYear,
        evidenceLevel: hasBuyerVerifiedFitment(f)
          ? f.evidenceLevel
          : 'C',
        confidence: hasBuyerVerifiedFitment(f)
          ? f.confidence
          : Math.min(Number(f.confidence) || 0, 0.65),
        verified: hasBuyerVerifiedFitment(f),
      };
    });

    // eBay-style per-year compatibility rows for the product page table.
    // Prefer stored compatibility JSON; fall back to expanding fitment year ranges.
    // FEBEST parts override this with a live febest.de lookup (not persisted).
    let compatibilityTable: CompatRow[] = [];

    if (
      Array.isArray(partWithOffers.compatibility) &&
      partWithOffers.compatibility.length > 0
    ) {
      compatibilityTable = partWithOffers.compatibility.map((row: any) => ({
        year: row.year ?? '-',
        make: row.make ?? '-',
        model: row.model ?? '-',
        trim: row.trim ?? '-',
        engine: row.engine ?? '-',
        source: row.source,
      }));
    } else {
      for (const v of compatibleVehicles) {
        if (!v.startYear || !v.endYear) continue;
        const from = Math.min(v.startYear, v.endYear);
        const to = Math.max(v.startYear, v.endYear);
        for (let year = from; year <= Math.min(to, from + 40); year++) {
          compatibilityTable.push({
            year,
            make: v.make,
            model: v.model,
            trim: '-',
            engine: '-',
            source: 'title',
          });
        }
      }
    }

    // Consolidate every available image: ProductMedia rows + stored imageUrls.
    // Dedupe by normalized URL (upgrade s-l variant to s-l1600) and upgrade
    // eBay thumbnails to s-l1600 for display.
    const mediaUrls = (partWithOffers.media || [])
      .map((m) => m.url)
      .filter(Boolean);
    const storedUrls = (partWithOffers.imageUrls || []).filter(Boolean);
    const normalizeUrl = (u: string) => {
      try {
        const parsed = new URL(u);
        const pathname = parsed.pathname
          .replace(/\/s-l\d+\.(jpg|jpeg|png|webp)$/i, '/s-l1600.$1')
          .replace(/\/\$_\d+\.(jpg|jpeg|png|webp)$/i, '/$_57.$1');
        return `${parsed.origin}${pathname}`.toLowerCase();
      } catch {
        return u
          .replace(/\/s-l\d+\.(jpg|jpeg|png|webp)$/i, '/s-l1600.$1')
          .replace(/\/\$_\d+\.(jpg|jpeg|png|webp)$/i, '/$_57.$1')
          .replace(/\?.*$/, '')
          .toLowerCase();
      }
    };
    const isSvgUrl = (u: string) => /\.svg(?:\?.*)?$/i.test(u);
    const seenUrl = new Set<string>();
    const dedupePush = (list: string[]) => {
      for (const u of list) {
        if (!u || isSvgUrl(u)) continue;
        const norm = normalizeUrl(u);
        if (!seenUrl.has(norm)) {
          seenUrl.add(norm);
          imageUrls.push(u);
        }
      }
    };
    let imageUrls: string[] = [];
    dedupePush(mediaUrls);
    dedupePush(storedUrls);
    imageUrls = imageUrls.map((url) =>
      url.replace(/\/s-l\d+\.(jpg|jpeg|png|webp)$/i, '/s-l1600.$1'),
    );

    const oemCrossReferences = partWithOffers.partNumbers
      .filter((number) => number.numberType === 'OEM_CROSS_REFERENCE')
      .map((number) => ({
        number: number.displayNumber,
        normalizedNumber: number.normalizedNumber,
        make:
          number.vehicleMake?.displayName || number.vehicleMake?.name || null,
        verificationStatus: number.verificationStatus,
      }));
    let enrichmentLive = false;

    // FEBEST: resolve images + compatibility live from febest.de for this PDP
    // load only. Hotlink static.febest.de URLs; do not write to Postgres.
    if (
      this.febestWebsite.isFebestPart({
        brand: partWithOffers.brand,
        primaryBrand: partWithOffers.primaryBrand
          ? {
              displayName: partWithOffers.primaryBrand.displayName,
              canonicalName: partWithOffers.primaryBrand.canonicalName,
            }
          : null,
        manufacturerPartNumber: partWithOffers.manufacturerPartNumber,
        offers: partWithOffers.offers.map((o) => ({
          sellerId: o.sellerId,
          seller: o.seller ? { name: o.seller.name } : null,
        })),
      }) &&
      partWithOffers.manufacturerPartNumber
    ) {
      const live = await this.febestWebsite.fetchLiveByMpn(
        partWithOffers.manufacturerPartNumber,
      );
      if (live) {
        enrichmentLive = true;
        if (live.imageUrls.length > 0) {
          // Merge live FEBEST images with stored ones; live take priority.
          // Re-apply SVG filter and full URL normalization so FEBEST scrape
          // can't re-introduce duplicates the earlier dedup removed.
          const merged: string[] = [];
          const seen = new Set<string>();
          for (const u of [...live.imageUrls, ...imageUrls]) {
            if (!u || isSvgUrl(u)) continue;
            const norm = normalizeUrl(u);
            if (!seen.has(norm)) {
              seen.add(norm);
              merged.push(u);
            }
          }
          imageUrls = merged;
        }
        if (live.compatibility.length > 0) {
          compatibilityTable = live.compatibility.map((row) => ({
            year: row.year,
            make: row.make,
            model: row.model,
            trim: row.trim,
            engine: row.engine,
            source: row.source,
          }));
        }
        if (live.oemNumbers.length > 0) {
          const existing = new Set(
            oemCrossReferences.map((r) => r.normalizedNumber),
          );
          for (const oem of live.oemNumbers) {
            const normalizedNumber = oem
              .toUpperCase()
              .replace(/[^A-Z0-9]/g, '');
            if (!normalizedNumber || existing.has(normalizedNumber)) continue;
            existing.add(normalizedNumber);
            oemCrossReferences.push({
              number: oem,
              normalizedNumber,
              make: null,
              verificationStatus: 'CATALOG_DECLARED',
            });
          }
        }
      }
    }

    // OE-catalog enrichment from MVL: when an OE part only has sparse
    // donor/title fitment (e.g. a single salvage year), expand to the full
    // chassis generation in MVL (trims/engines/years) — same shape as OEM
    // dealer catalog tables. Skipped when FEBEST already supplied live rows.
    if (!enrichmentLive) {
      const salvageSeeds = (
        partWithOffers.salvageUnits?.length
          ? partWithOffers.salvageUnits
          : partWithOffers.offers.flatMap((o) => o.salvageUnits || [])
      )
        .map((unit) => unit.donorVehicle)
        .filter(Boolean)
        .map((donor) => ({
          year: donor!.modelYear,
          make: donor!.make?.displayName || donor!.make?.name || null,
          model: donor!.model,
          trim: donor!.trim,
          engine: donor!.engine,
        }));

      const oeEnrichment = await this.mvlOeCatalog.enrichForPart({
        oeNumbers: partWithOffers.oeNumbers,
        genuineOemPartNumber: partWithOffers.genuineOemPartNumber,
        manufacturerPartNumber: partWithOffers.manufacturerPartNumber,
        partSource: partWithOffers.partSource,
        seeds: [
          ...compatibilityTable,
          ...compatibleVehicles.map((v) => ({
            year: v.startYear,
            make: v.make,
            model: v.model,
          })),
          ...salvageSeeds,
        ],
        existingRows: compatibilityTable,
      });

      if (oeEnrichment?.expanded) {
        enrichmentLive = true;
        compatibilityTable = oeEnrichment.rows.map((row) => ({
          year: row.year,
          make: row.make,
          model: row.model,
          trim: row.trim,
          engine: row.engine,
          source: row.source,
          mvlVerified: true,
          epid: row.epid ?? null,
        }));
        // The OE expansion broadens a vehicle catalog range from sparse seed
        // data. MVL validates those vehicle identities; it does not prove the
        // part-to-configuration relationship, so keep every expanded row
        // advisory until an exact catalog source validates that relationship.
        compatibleVehicles = oeEnrichment.compatibleVehicles.map((vehicle) => ({
          ...vehicle,
          evidenceLevel: 'C',
          confidence: Math.min(Number(vehicle.confidence) || 0, 0.65),
          verified: false,
        }));
      }
    }

    // MVL validation: verify compatibility rows against the MVL vehicle
    // catalog in batched queries. Only MVL-verified rows are shown to buyers
    // so the PDP compatibility table always reflects catalog-validated fitment.
    // Rows already stamped mvlVerified from OE-catalog expansion skip re-check.
    const ROW_VERIFY_CAP = 400;
    const alreadyVerified = compatibilityTable.filter(
      (r) => r.mvlVerified === true,
    );
    const needsVerify = compatibilityTable
      .filter((r) => r.mvlVerified !== true)
      .slice(0, ROW_VERIFY_CAP);
    const verifiedRows = await this.mvlVerifyRows(needsVerify);
    let mvlVerifiedTable = [
      ...alreadyVerified,
      ...verifiedRows.filter((r) => r.mvlVerified),
    ].sort((a, b) => {
      const ay =
        typeof a.year === 'number' ? a.year : parseInt(String(a.year), 10);
      const by =
        typeof b.year === 'number' ? b.year : parseInt(String(b.year), 10);
      if (ay !== by) return (ay || 0) - (by || 0);
      return String(a.trim || '').localeCompare(String(b.trim || ''));
    });

    // If nothing verifies (e.g. MVL has no data for this market yet), fall back
    // to the fitment-derived expansion so the page isn't empty — but mark
    // rows unverified so the frontend can distinguish them.
    if (mvlVerifiedTable.length === 0 && compatibilityTable.length > 0) {
      mvlVerifiedTable = compatibilityTable.map((r) => ({
        ...r,
        mvlVerified: false,
      }));
    }

    // Normalize itemSpecifics: the listing-pipeline stores an array of
    // { field, value } objects, but the enrich-itemspecifics script and the
    // frontend both expect a flat object keyed by camelCase property name.
    // Merge both representations so the PDP always renders correctly.
    const rawIs = (part as any).itemSpecifics;
    let normalizedItemSpecifics: Record<string, unknown> | null = null;
    let normalizedPosition = (part as any).position ?? null;
    let normalizedVehicleSystem = (part as any).vehicleSystem ?? null;
    let normalizedMaterial = (part as any).material ?? null;

    if (Array.isArray(rawIs)) {
      // Listing-pipeline array format: [{ field, value, ... }]
      const map: Record<string, unknown> = {};
      for (const entry of rawIs) {
        if (entry && typeof entry.field === 'string' && entry.value != null) {
          // Map human-readable field names to camelCase keys the frontend expects
          const key =
            FIELD_TO_KEY[entry.field] ||
            entry.field.charAt(0).toLowerCase() + entry.field.slice(1);
          map[key] = entry.value;
        }
      }
      normalizedItemSpecifics = Object.keys(map).length > 0 ? map : null;
    } else if (rawIs && typeof rawIs === 'object') {
      // Already flat object format (enrich-itemspecifics script)
      normalizedItemSpecifics = rawIs as Record<string, unknown>;
    }

    // Backfill standalone columns from normalized itemSpecifics
    if (!normalizedPosition && normalizedItemSpecifics?.position) {
      normalizedPosition = String(normalizedItemSpecifics.position);
    }
    if (!normalizedVehicleSystem && normalizedItemSpecifics?.vehicleSystem) {
      normalizedVehicleSystem = String(normalizedItemSpecifics.vehicleSystem);
    }
    if (!normalizedMaterial && normalizedItemSpecifics?.material) {
      normalizedMaterial = String(normalizedItemSpecifics.material);
    }

    // SEO provenance is internal enrichment bookkeeping and is not part of
    // the public buyer contract.
    if (normalizedItemSpecifics) delete normalizedItemSpecifics._seo;

    // Cache-aside: this view is what triggers enrichment, but the response never
    // waits on it. Not awaited, and the service swallows its own failures.
    // Cache-aside: this view is what triggers enrichment, but the response never
    // waits on it. PDP uses top queue priority and promotes any existing prewarm.
    // A sold-out part is not worth the work.
    if (!soldOut) {
      void this.enrichment.requestEnrichment(part, {
        reason: 'pdp_view',
        priority: 1,
      });
    }

    // The location diagram and SVG infographic lead the gallery. sortOrder
    // already puts them first in the common case, but the FEBEST live path
    // prepends its own scrape, so hoist explicitly rather than relying on merge.
    const locationDiagram = (partWithOffers.media || []).find(
      (m) => m.mediaType === 'LOCATION_DIAGRAM',
    );
    const infographic = (partWithOffers.media || []).find(
      (m) => m.mediaType === 'INFOGRAPHIC',
    );
    for (const lead of [infographic, locationDiagram]) {
      if (lead?.url && !isSvgUrl(lead.url)) {
        const leadNorm = normalizeUrl(lead.url);
        imageUrls = [
          lead.url,
          ...imageUrls.filter((url) => normalizeUrl(url) !== leadNorm),
        ];
      }
    }

    // Last, so that no source above can bring a blocked photo back.
    const photos = await this.photoBlocks.review(part.id, imageUrls);
    imageUrls = photos.shown;
    const [shownCover] = await this.photoBlocks.visible(
      part.id,
      part.imageUrls,
    );
    const photoHidden = await this.photoHiding.isHidden(part.id, shownCover);

    const {
      fitments: _privateFitments,
      salvageUnits: _privateSalvageUnits,
      media: _privateMedia,
      partNumbers: _privatePartNumbers,
      primaryBrand: _privatePrimaryBrand,
    } = partWithOffers as any;
    const publicCompatibilityRows = mvlVerifiedTable.map((row) => ({
      year: row.year,
      make: row.make,
      model: row.model,
      trim: row.trim,
      engine: row.engine,
    }));

    return {
      id: partWithOffers.id,
      slug: partWithOffers.slug,
      title: sanitizeBuyerText(
        partWithOffers.title,
        buyerOffers,
        partWithOffers.brand,
        false,
      ),
      description: sanitizeBuyerText(
        partWithOffers.description,
        buyerOffers,
        partWithOffers.brand,
        true,
        listingPartNumbers(partWithOffers),
      ),
      brand: canonicalizeCatalogBrand(partWithOffers.brand),
      manufacturer: sanitizeBuyerText(
        partWithOffers.manufacturer,
        buyerOffers,
        partWithOffers.brand,
        false,
      ),
      manufacturerPartNumber: partWithOffers.manufacturerPartNumber,
      genuineOemPartNumber: partWithOffers.genuineOemPartNumber,
      category: partWithOffers.category,
      categoryGroup: partWithOffers.categoryGroup,
      partSource: partWithOffers.partSource,
      partType: partWithOffers.partType,
      qualityTier: partWithOffers.qualityTier,
      oeNumbers: partWithOffers.oeNumbers,
      fitmentFlags: (partWithOffers.fitmentFlags || []).filter((flag: string) =>
        String(flag).toUpperCase().includes('UNIVERSAL'),
      ),
      createdAt: partWithOffers.createdAt,
      position: normalizedPosition,
      vehicleSystem: normalizedVehicleSystem,
      material: normalizedMaterial,
      fitmentStatus:
        partWithOffers.fitmentStatus === 'CONFIRMED'
          ? 'LIKELY'
          : partWithOffers.fitmentStatus,
      fitmentConfidence:
        partWithOffers.fitmentStatus === 'CONFIRMED'
          ? Math.min(Number(partWithOffers.fitmentConfidence) || 0, 0.65)
          : partWithOffers.fitmentConfidence,
      primaryBrand: _privatePrimaryBrand
        ? {
            displayName: _privatePrimaryBrand.displayName,
            canonicalName: _privatePrimaryBrand.canonicalName,
          }
        : null,
      partNumbers: (_privatePartNumbers || [])
        .filter(
          (number: any) =>
            !['SELLER_SKU', 'SKU'].includes(
              String(number.numberType || '').toUpperCase(),
            ),
        )
        .map((number: any) => ({
          displayNumber: number.displayNumber,
          normalizedNumber: number.normalizedNumber,
          numberType: number.numberType,
          make:
            number.vehicleMake?.displayName || number.vehicleMake?.name || null,
          brand:
            number.brand?.displayName || number.brand?.canonicalName || null,
        })),
      offers: buyerOffers.map((offer: any) => ({
        id: offer.id,
        price: offer.price,
        currency: offer.currency,
        condition: offer.condition,
        partSource: offer.partSource,
        partType: offer.partType,
        qualityTier: offer.qualityTier,
        moq: offer.moq,
        leadTimeDays: offer.leadTimeDays,
        inStock: !soldOut,
      })),
      fitments: (_privateFitments || []).map((fitment: any) => ({
        vehicleConfigId: fitment.vehicleConfigId,
        evidenceLevel: fitment.evidenceLevel,
        confidence: fitment.confidence,
        verified: hasBuyerVerifiedFitment(fitment),
      })),
      media: (_privateMedia || []).map((media: any) => ({
        url: media.url,
        altText: sanitizeBuyerText(
          media.altText,
          buyerOffers,
          partWithOffers.brand,
          false,
        ),
        isPrimary: media.isPrimary,
        isActualItem: media.isActualItem,
        sortOrder: media.sortOrder,
      })),
      itemSpecifics: sanitizeBuyerSpecifics(
        normalizedItemSpecifics,
        buyerOffers,
        partWithOffers.brand,
        listingPartNumbers(partWithOffers),
      ),
      // Always resolvable, so the PDP can render a shipping figure on first
      // paint instead of waiting on background enrichment.
      shipping: buildPartShippingSummary(part),
      imageUrls,
      // Photos of the whole car a used part came from, to be labelled as such.
      donorCarPhotos: photos.donorCar,
      // Hidden for its photos: a direct link still opens, outside Google.
      ...(photoHidden ? { seo: { robots: 'noindex' as const } } : {}),
      locationDiagramUrl: locationDiagram?.url ?? null,
      locationDiagramAlt: sanitizeBuyerText(
        locationDiagram?.altText,
        buyerOffers,
        partWithOffers.brand,
        false,
      ),
      infographicUrl: infographic?.url ?? null,
      infographicAlt: sanitizeBuyerText(
        infographic?.altText,
        buyerOffers,
        partWithOffers.brand,
        false,
      ),
      compatibleVehicles: compatibleVehicles.map((vehicle) => ({
        label: vehicle.label,
        make: vehicle.make,
        model: vehicle.model,
        startYear: vehicle.startYear,
        endYear: vehicle.endYear,
        verified: vehicle.verified === true,
      })),
      compatibilityTable: publicCompatibilityRows,
      compatibility: publicCompatibilityRows,
      oemCrossReferences,
      sourceTags: [],
      salvageUnits: (partWithOffers.salvageUnits?.length
        ? partWithOffers.salvageUnits
        : partWithOffers.offers.flatMap((offer) => offer.salvageUnits || [])
      ).map((unit) => ({
        id: unit.id,
        originalOemNumber: unit.originalOemNumber,
        conditionGrade: unit.conditionGrade,
        testedStatus: unit.testedStatus,
        damageNotes: sanitizeBuyerText(
          unit.damageNotes,
          buyerOffers,
          partWithOffers.brand,
        ),
        missingComponents: unit.missingComponents,
        warranty: unit.warranty,
        donorVehicle: unit.donorVehicle
          ? {
              make:
                unit.donorVehicle.make?.displayName ||
                unit.donorVehicle.make?.name ||
                null,
              model: unit.donorVehicle.model,
              modelYear: unit.donorVehicle.modelYear,
              trim: unit.donorVehicle.trim,
              engine: unit.donorVehicle.engine,
              mileage: unit.donorVehicle.mileage,
              mileageUnit: unit.donorVehicle.mileageUnit,
            }
          : null,
      })),
    };
  }

  /**
   * Minimal projection used by the PDP to reconcile a part after background
   * enrichment finishes. Deliberately excludes offers, fitment and the FEBEST
   * live scrape so it stays cheap enough to poll every couple of seconds.
   */
  @Get('parts/:id/enrichment')
  async getPartEnrichment(@Param('id') id: string) {
    const part = await this.prisma.canonicalPart.findUnique({
      where: { id },
      select: {
        id: true,
        title: true,
        category: true,
        weight: true,
        weightSource: true,
        weightConfidence: true,
        partClassKey: true,
        dimensions: true,
        itemSpecifics: true,
        enrichmentStatus: true,
        enrichmentVersion: true,
        enrichedAt: true,
        media: {
          where: {
            mediaType: { in: ['LOCATION_DIAGRAM', 'INFOGRAPHIC'] },
          },
          orderBy: { sortOrder: 'asc' },
          take: 4,
          select: { url: true, altText: true, mediaType: true },
        },
      },
    });

    if (!part) {
      throw new NotFoundException(`Part ${id} not found`);
    }

    const publicItemSpecifics = sanitizeBuyerSpecifics(
      part.itemSpecifics,
      [],
      undefined,
      listingPartNumbers(part),
    );

    const locationDiagram = part.media.find(
      (m) => m.mediaType === 'LOCATION_DIAGRAM',
    );
    const infographic = part.media.find((m) => m.mediaType === 'INFOGRAPHIC');

    return {
      id: part.id,
      shipping: buildPartShippingSummary(part),
      enrichmentStatus: part.enrichmentStatus,
      enrichmentVersion: part.enrichmentVersion,
      enrichedAt: part.enrichedAt,
      hasItemSpecifics: Boolean(
        publicItemSpecifics && Object.keys(publicItemSpecifics).length,
      ),
      itemSpecifics: publicItemSpecifics,
      locationDiagramUrl: locationDiagram?.url ?? null,
      locationDiagramAlt: locationDiagram?.altText ?? null,
      infographicUrl: infographic?.url ?? null,
      infographicAlt: infographic?.altText ?? null,
    };
  }

  /**
   * Live, per-destination shipping cost + lead time for a single listing.
   * Reuses checkout's ShippingService against a synthetic one-item cart so
   * the PDP can show a real price without requiring an actual cart/session.
   */
  @Get('parts/:id/shipping-quote')
  async getPartShippingQuote(
    @Param('id') id: string,
    @Query('country') country?: string,
  ) {
    const destination = (country || '').trim();
    if (!destination) {
      throw new BadRequestException('country is required');
    }

    const part = await this.prisma.canonicalPart.findUnique({
      where: { id },
      select: {
        weight: true,
        weightSource: true,
        weightConfidence: true,
        partClassKey: true,
        dimensions: true,
        enrichmentStatus: true,
        itemSpecifics: true,
        // The buy-box offer's staff-set shipping charge, when one exists.
        offers: {
          where: { status: 'ACTIVE' },
          orderBy: { price: 'asc' },
          take: 1,
          select: { shippingCost: true },
        },
      },
    });
    if (!part) {
      throw new NotFoundException(`Part ${id} not found`);
    }

    const summary = buildPartShippingSummary(part);
    const quote = this.shippingService.quoteSellerShipping(
      [
        {
          quantity: 1,
          weightKg: summary.weightKg,
          dimensionsCm: summary.dimensionsCm,
          weightSource: summary.source,
          partClassKey: summary.partClassKey,
          requiresSpecialHandling: partRequiresSpecialHandling(
            part.itemSpecifics,
          ),
          fixedShippingAed: part.offers[0]?.shippingCost ?? null,
        },
      ],
      destination,
    );

    const result = { partId: id, weightState: summary.state, ...quote };
    return result;
  }

  /**
   * Intent-based pre-warm: the buyer marketplace fires this when a product card
   * enters the viewport or is hovered, so enrichment is already running by the
   * time the PDP opens. Always returns immediately; the work is fire-and-forget.
   */
  @Post('enrichment/prewarm')
  async prewarmEnrichment(@Body() body: { partIds?: string[] }) {
    const partIds = Array.isArray(body?.partIds)
      ? body.partIds.filter(
          (id): id is string => typeof id === 'string' && id.length > 0,
        )
      : [];
    // Cap hard: a scraped results page must not enqueue the whole catalogue.
    const capped = [...new Set(partIds)].slice(0, 12);
    if (!capped.length) return { accepted: 0 };

    void this.enrichment.requestEnrichmentByIds(capped, {
      reason: 'intent',
      priority: 50,
      limit: 3,
    });

    return { accepted: capped.length };
  }

  /**
   * Renders the stored infographic spec to SVG on demand.
   *
   * Nothing is rasterised or stored: templating a card is pure string work, far
   * cheaper than the object-storage round trip it would replace, and it means a
   * redesign ships with a deploy instead of a batch re-render. Express adds an
   * ETag, so repeat views settle at a 304.
   */
  @Get('parts/:id/infographic.svg')
  @Header('Content-Type', 'image/svg+xml; charset=utf-8')
  @Header(
    'Cache-Control',
    'public, max-age=300, stale-while-revalidate=600, must-revalidate',
  )
  async getPartInfographic(@Param('id') id: string) {
    const part = await this.prisma.canonicalPart.findUnique({
      where: { id },
      select: {
        title: true,
        brand: true,
        manufacturerPartNumber: true,
        category: true,
        qualityTier: true,
        partSource: true,
        partType: true,
        itemSpecifics: true,
        infographicSpec: true,
      },
    });

    if (!part) throw new NotFoundException(`Part ${id} not found`);

    // GENUINE_OEM: suppress condition — the type badge is sufficient
    const isGenuineOem = !!(part.partType && part.partType === 'GENUINE_OEM');

    // Re-normalised on read so a spec written by an older, looser generation
    // can never emit a malformed document.
    const spec: InfographicSpec | null = normalizeSpec(part.infographicSpec);

    if (spec) {
      // Override every field the LLM could have baked in at enrichment time
      // with the live DB value, so a later brand/classification correction
      // (e.g. a mislabeled brand or partType fix) shows up immediately
      // instead of requiring every spec to be regenerated.
      if (part.title) spec.headline = part.title;
      if (part.brand) {
        const row = spec.specs.find((s) => s.label === 'Brand');
        if (row) row.value = part.brand;
      }
      spec.badge = isGenuineOem
        ? 'Genuine OEM'
        : part.partType === 'AFTERMARKET'
          ? 'Aftermarket'
          : part.partType === 'SALVAGE_OEM'
            ? 'Used Genuine OEM'
            : spec.badge;

      if (isGenuineOem) {
        // Strip any Condition row for Genuine OEM parts
        spec.specs = spec.specs.filter((s) => s.label !== 'Condition');
      } else if (part.qualityTier) {
        // Override baked-in Condition with live qualityTier from DB so the
        // card always reflects the current value, not whatever the LLM wrote
        // at enrichment time.
        const cond =
          part.qualityTier.charAt(0) + part.qualityTier.slice(1).toLowerCase();
        const row = spec.specs.find((s) => s.label === 'Condition');
        if (row) {
          row.value = cond;
        } else if (spec.specs.length < 4) {
          spec.specs.push({ label: 'Condition', value: cond });
        }
      }
      return renderInfographicSvg(spec, { brand: part.brand });
    }

    // Fall back to placeholder rendered from DB fields (condition, position, etc.)
    const specifics = (part.itemSpecifics || {}) as Record<string, any>;
    return renderPlaceholderSvg({
      title: part.title,
      brand: part.brand,
      mpn: part.manufacturerPartNumber,
      category: part.category,
      condition: part.qualityTier || null,
      partSource: part.partSource || null,
      position: specifics.placementOnVehicle || null,
    });
  }

  /**
   * Serves the AI-generated location / OEM-callout diagram PNG written by the
   * enrichment worker to the shared media volume.
   */
  @Get('parts/:id/location-diagram.png')
  @Header('Content-Type', 'image/png')
  @Header('Cache-Control', 'public, max-age=600, stale-while-revalidate=604800')
  async getPartLocationDiagram(@Param('id') id: string) {
    if (!(await locationDiagramExists(id))) {
      throw new NotFoundException(`No location diagram for part ${id}`);
    }
    const stream = createReadStream(locationDiagramFilePath(id));
    return new StreamableFile(stream);
  }

  /**
   * Generates a branded placeholder SVG for parts without seller photos.
   * Returns a self-contained SVG (no external deps) showing the part title,
   * brand, MPN, category, and a "Photo coming soon" badge.
   */
  @Get('parts/:id/placeholder.svg')
  @Header('Content-Type', 'image/svg+xml; charset=utf-8')
  @Header(
    'Cache-Control',
    'public, max-age=300, stale-while-revalidate=600, must-revalidate',
  )
  async getPartPlaceholder(@Param('id') id: string) {
    const part = await this.prisma.canonicalPart.findUnique({
      where: { id },
      select: {
        title: true,
        brand: true,
        manufacturerPartNumber: true,
        category: true,
        qualityTier: true,
        partSource: true,
        partType: true,
        itemSpecifics: true,
      },
    });
    if (!part) throw new NotFoundException(`Part ${id} not found`);
    const specifics = (part.itemSpecifics || {}) as Record<string, any>;
    // Suppress condition for GENUINE_OEM — "Genuine OEM" type badge is sufficient
    const isGenuineOem = part.partType === 'GENUINE_OEM';
    const rawCondition = part.qualityTier || null;
    const condition =
      !isGenuineOem && rawCondition
        ? rawCondition.charAt(0).toUpperCase() +
          rawCondition.slice(1).toLowerCase()
        : null;
    return renderPlaceholderSvg({
      title: part.title,
      brand: part.brand,
      mpn: part.manufacturerPartNumber,
      category: part.category,
      condition,
      partSource: part.partSource || null,
      position: specifics.placementOnVehicle || null,
    });
  }
}
