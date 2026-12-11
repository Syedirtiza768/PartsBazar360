import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../../prisma.service';
import { OpenSearchService } from '../search/opensearch.service';
import { VehicleLexicon } from '../search/query/vehicle-reading.util';
import {
  CatalogConfigurationRow,
  PickerConfiguration,
  PickerOption,
  PickerYear,
  UNDATED_YEAR,
  VehicleCatalog,
  generationYears,
} from './vehicle-catalog.util';

// Mirrors OpenSearchService#indexPart's buyer-visibility rule: a part with
// no ACTIVE offer from an onboarded, non-seed seller is removed from the
// index entirely, so it can never appear in search results.
const BUYER_VISIBLE_OFFER = {
  status: 'ACTIVE',
  sellerId: { not: 'seed-febest-inventory-supplier' },
  seller: {
    onboardingStatus: 'ACTIVE',
    NOT: {
      name: {
        contains: 'febest inventory supplier',
        mode: 'insensitive' as const,
      },
    },
  },
};

// Mirrors the guaranteed-fit criteria OpenSearch indexing uses (see
// opensearch.service.ts indexPart): only A/B evidence at >=0.8 confidence
// ever surfaces in search results, and only for parts with a buyer-visible
// offer. A config whose only fitments fall short of either bar would let a
// buyer complete the picker and land on an empty search page, so the
// picker must require exactly what search requires.
const SEARCH_GRADE_FITMENT = {
  evidenceLevel: { in: ['A', 'B'] as string[] },
  confidence: { gte: 0.8 },
  canonicalPart: { offers: { some: BUYER_VISIBLE_OFFER } },
};

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
/** The catalogue is served stale while it refreshes, so this only sets how
 *  soon a newly listed vehicle appears in the picker. */
const CATALOG_TTL_MS = 10 * 60 * 1000;
/** After a failed build, wait before trying again so a down index is not hammered. */
const CATALOG_RETRY_MS = 60 * 1000;
const CONFIG_LOOKUP_CHUNK = 2000;

interface CacheEntry<T> {
  data: T;
  expires: number;
}

type VehicleOption = { id: string; name: string };

@Injectable()
export class VehicleService {
  private readonly logger = new Logger(VehicleService.name);
  private makesCache: CacheEntry<unknown[]> | null = null;
  private makesLoading: Promise<VehicleOption[]> | null = null;
  private modelsCache = new Map<string, CacheEntry<unknown[]>>();
  private gensCache = new Map<string, CacheEntry<unknown[]>>();
  private configsCache = new Map<string, CacheEntry<unknown[]>>();

  private catalog: VehicleCatalog | null = null;
  private catalogExpires = 0;
  private catalogRetryAt = 0;
  private catalogBuilding: Promise<VehicleCatalog | null> | null = null;

  constructor(
    private prisma: PrismaService,
    @Optional() private readonly openSearch?: OpenSearchService,
  ) {}

  private getCached<T>(entry: CacheEntry<T> | null | undefined): T | null {
    if (entry && entry.expires > Date.now()) return entry.data;
    return null;
  }

  // ── Catalogue built from the search index ──────────────────────────────

  /**
   * The picker catalogue, or `null` when it cannot be built (search index
   * unreachable). Callers then fall back to the vehicle tables.
   *
   * Stale-while-revalidate: once a catalogue exists it is always returned
   * immediately and refreshed in the background, so the picker never waits
   * on a rebuild. It is built on the first picker request rather than at
   * start-up, because the worker and the CLI tools load this module too.
   */
  private async getCatalog(): Promise<VehicleCatalog | null> {
    const now = Date.now();
    if (this.catalog) {
      if (now >= this.catalogExpires && now >= this.catalogRetryAt)
        void this.buildCatalog();
      return this.catalog;
    }
    if (!this.openSearch || now < this.catalogRetryAt) return null;
    return this.buildCatalog();
  }

  private buildCatalog(): Promise<VehicleCatalog | null> {
    if (this.catalogBuilding) return this.catalogBuilding;
    const started = Date.now();
    const building = this.loadCatalog()
      .then((catalog) => {
        this.catalog = catalog;
        this.catalogExpires = Date.now() + CATALOG_TTL_MS;
        this.logger.log(
          `Vehicle picker catalogue: ${catalog.makeCount} makes, ${catalog.configurationCount} configurations with parts (${Date.now() - started} ms)`,
        );
        return catalog;
      })
      .catch((error: Error) => {
        this.catalogRetryAt = Date.now() + CATALOG_RETRY_MS;
        this.logger.warn(
          `Vehicle picker catalogue build failed, using ${this.catalog ? 'the previous catalogue' : 'the vehicle tables'}: ${error?.message}`,
        );
        return this.catalog;
      })
      .finally(() => {
        this.catalogBuilding = null;
      });
    this.catalogBuilding = building;
    return building;
  }

  private async loadCatalog(): Promise<VehicleCatalog> {
    if (!this.openSearch) throw new Error('search index not available');
    const counts = await this.openSearch.vehicleConfigPartCounts();
    if (counts.size === 0)
      throw new Error('the search index lists no vehicle configurations');
    const ids = [...counts.keys()];
    const rows: CatalogConfigurationRow[] = [];
    for (let i = 0; i < ids.length; i += CONFIG_LOOKUP_CHUNK) {
      const chunk = await this.prisma.vehicleConfiguration.findMany({
        where: { id: { in: ids.slice(i, i + CONFIG_LOOKUP_CHUNK) } },
        select: {
          id: true,
          trim: true,
          engine: true,
          transmission: true,
          generation: {
            select: {
              id: true,
              name: true,
              startYear: true,
              endYear: true,
              model: {
                select: {
                  id: true,
                  name: true,
                  make: { select: { id: true, name: true } },
                },
              },
            },
          },
        },
      });
      rows.push(...chunk);
    }
    const catalog = new VehicleCatalog(rows, counts);
    if (catalog.makeCount === 0)
      throw new Error('no indexed configuration matched the vehicle tables');
    return catalog;
  }

  // ── Vehicle names for search ───────────────────────────────────────────

  private lexicon: { from: VehicleCatalog; value: VehicleLexicon } | null =
    null;

  /**
   * The makes and models search reads out of a typed query, or `null` when
   * the catalogue is not built yet. A search never waits long for it: the
   * first request after a start gets `null` (and searches as typed) while
   * the catalogue builds in the background.
   */
  async getSearchLexicon(maxWaitMs = 1500): Promise<VehicleLexicon | null> {
    let timer: NodeJS.Timeout | undefined;
    const waited = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), maxWaitMs);
    });
    try {
      const catalog = await Promise.race([
        this.getCatalog().catch(() => null),
        waited,
      ]);
      if (!catalog) return null;
      if (this.lexicon?.from !== catalog) {
        this.lexicon = {
          from: catalog,
          value: new VehicleLexicon(catalog.lexiconInput()),
        };
      }
      return this.lexicon.value;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  // ── Picker steps ───────────────────────────────────────────────────────

  async getMakes(): Promise<PickerOption[] | unknown[]> {
    const catalog = await this.getCatalog();
    if (catalog) return catalog.makes();
    return this.getMakesFromTables();
  }

  async getModelsByMake(makeId: string): Promise<PickerOption[] | unknown[]> {
    const catalog = await this.getCatalog();
    const fromCatalog = catalog?.models(makeId);
    if (fromCatalog) return fromCatalog;
    return this.getModelsFromTables(makeId);
  }

  /** Years a model has configurations for, newest first. */
  async getYearsByModel(modelId: string): Promise<PickerYear[]> {
    const catalog = await this.getCatalog();
    const fromCatalog = catalog?.years(modelId);
    if (fromCatalog) return fromCatalog;

    const generations = await this.getGenerationsByModel(modelId);
    const currentYear = new Date().getFullYear();
    const years = new Set<number>();
    let undated = false;
    for (const generation of generations) {
      const covered = generationYears(
        generation.startYear,
        generation.endYear,
        currentYear,
      );
      if (covered.length === 0) undated = true;
      for (const year of covered) years.add(year);
    }
    const options: PickerYear[] = [...years]
      .sort((a, b) => b - a)
      .map((year) => ({ value: String(year), label: String(year) }));
    if (undated)
      options.push({ value: UNDATED_YEAR, label: 'Year not listed' });
    return options;
  }

  /** Configurations of a model whose generation covers the year. */
  async getConfigurationsByModelYear(
    modelId: string,
    year: string,
  ): Promise<PickerConfiguration[]> {
    const catalog = await this.getCatalog();
    const fromCatalog = catalog?.configurations(modelId, year);
    if (fromCatalog) return fromCatalog;

    const wanted = year === UNDATED_YEAR ? null : Number(year);
    if (wanted !== null && !Number.isInteger(wanted)) return [];
    const currentYear = new Date().getFullYear();
    const generations = await this.getGenerationsByModel(modelId);
    const result: PickerConfiguration[] = [];
    for (const generation of generations) {
      const covered = generationYears(
        generation.startYear,
        generation.endYear,
        currentYear,
      );
      const matches =
        wanted === null ? covered.length === 0 : covered.includes(wanted);
      if (!matches) continue;
      const configs = await this.getConfigurationsByGeneration(generation.id);
      for (const config of configs) {
        result.push({
          id: config.id,
          trim: config.trim ?? null,
          engine: config.engine ?? null,
          transmission: config.transmission ?? null,
          generationId: generation.id,
          generationName: generation.name,
          startYear: generation.startYear ?? null,
          endYear: generation.endYear ?? null,
          // Not known without the index; the option is still selectable.
          partCount: 0,
        });
      }
    }
    return result;
  }

  // ── Vehicle tables (fallback, and the older generation-based endpoints) ─

  private async getMakesFromTables(): Promise<VehicleOption[] | unknown[]> {
    const cached = this.getCached(this.makesCache);
    if (cached) return cached;
    if (this.makesLoading) return this.makesLoading;

    // The make table is tiny, while checking every fitment graph edge is a
    // million-row cold scan. Load makes directly; the dependent model,
    // generation, and configuration lookups still enforce SEARCH_GRADE_FITMENT.
    // Share this request across SSR, browser, and crawler callers as well.
    const pending = this.prisma.vehicleMake
      .findMany({
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      })
      .then((data) => {
        this.makesCache = { data, expires: Date.now() + CACHE_TTL_MS };
        return data;
      });
    const shared = pending.finally(() => {
      this.makesLoading = null;
    });
    this.makesLoading = shared;
    return shared;
  }

  private async getModelsFromTables(makeId: string) {
    const cached = this.getCached(this.modelsCache.get(makeId));
    if (cached) return cached;

    const data = await this.prisma.vehicleModel.findMany({
      where: {
        makeId,
        generations: {
          some: {
            configurations: {
              some: { fitments: { some: SEARCH_GRADE_FITMENT } },
            },
          },
        },
      },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
    this.modelsCache.set(makeId, { data, expires: Date.now() + CACHE_TTL_MS });
    return data;
  }

  async getGenerationsByModel(modelId: string): Promise<
    Array<{
      id: string;
      name: string;
      startYear: number | null;
      endYear: number | null;
    }>
  > {
    const cached = this.getCached(this.gensCache.get(modelId));
    if (cached) return cached as any;

    const data = await this.prisma.vehicleGeneration.findMany({
      where: {
        modelId,
        configurations: { some: { fitments: { some: SEARCH_GRADE_FITMENT } } },
      },
      select: { id: true, name: true, startYear: true, endYear: true },
      orderBy: { name: 'asc' },
    });
    this.gensCache.set(modelId, { data, expires: Date.now() + CACHE_TTL_MS });
    return data;
  }

  async getConfigurationsByGeneration(generationId: string): Promise<
    Array<{
      id: string;
      trim: string | null;
      engine: string | null;
      transmission: string | null;
    }>
  > {
    const cached = this.getCached(this.configsCache.get(generationId));
    if (cached) return cached as any;

    const data = await this.prisma.vehicleConfiguration.findMany({
      where: { generationId, fitments: { some: SEARCH_GRADE_FITMENT } },
      select: {
        id: true,
        trim: true,
        engine: true,
        transmission: true,
      },
    });
    this.configsCache.set(generationId, {
      data,
      expires: Date.now() + CACHE_TTL_MS,
    });
    return data;
  }
}
