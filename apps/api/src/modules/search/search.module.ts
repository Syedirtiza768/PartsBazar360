import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { OpenSearchService } from './opensearch.service';
import { LegacyBrowseRefreshService } from './legacy-browse-refresh.service';
import { SearchController } from './search.controller';
import { FebestWebsiteService } from './febest-website.service';
import { BuyerCacheService } from './buyer-cache.service';
import { PhotoHidingService } from './photo-hiding.service';
import { PhotoBlockService } from './photo-block.service';
import { MvlOeCatalogService } from './mvl-oe-catalog.service';
import { SearchV1Service } from './v1/search-v1.service';
import { SearchV1Controller } from './v1/search-v1.controller';
import { SearchIndexerService } from './index/search-indexer.service';
import { SearchOutboxService } from './index/search-outbox.service';
import { SearchOutboxRunner } from './index/search-outbox.runner';
import { StorefrontIndexerService } from './index/storefront-indexer.service';
import { InternalSearchService } from './internal/internal-search.service';
import { InternalSearchController } from './internal/internal-search.controller';
import { RealtrackSearchGuard } from './internal/internal-search.guard';
import { PortalOptionsService } from './internal/options/portal-options.service';
import { EnrichmentModule } from '../enrichment/enrichment.module';
import { CheckoutModule } from '../checkout/checkout.module';
import { SeoModule } from '../seo/seo.module';

@Module({
  // SeoModule supplies SeoSlugService to SearchIndexerService, so every
  // indexed part gets a canonical slug regardless of how it was created.
  // The `ingestion` queue carries browse rebuild jobs (price, seller and offer changes).
  imports: [
    EnrichmentModule,
    CheckoutModule,
    SeoModule,
    BullModule.registerQueue({ name: 'ingestion' }),
  ],
  providers: [
    OpenSearchService,
    PhotoHidingService,
    PhotoBlockService,
    // Rebuilds the legacy browse document from Postgres (offer status, seller status).
    LegacyBrowseRefreshService,
    FebestWebsiteService,
    BuyerCacheService,
    MvlOeCatalogService,
    SearchV1Service,
    SearchIndexerService,
    // Shadow writer for canonical_parts_v4; off unless
    // STOREFRONT_INDEX_SHADOW_WRITE=1.
    StorefrontIndexerService,
    SearchOutboxService,
    // Only ticks where RUN_SEARCH_OUTBOX_WORKER is enabled (the worker
    // process), so the API does not compete for the same outbox rows.
    SearchOutboxRunner,
    // Omni Core's staff search: same v1 query path, all offers from Postgres.
    InternalSearchService,
    PortalOptionsService,
    RealtrackSearchGuard,
  ],
  // SearchV1Controller is additive: the existing /search/* routes are
  // untouched so the current buyer app keeps working during rollout.
  controllers: [SearchController, SearchV1Controller, InternalSearchController],
  exports: [
    OpenSearchService,
    PhotoHidingService,
    PhotoBlockService,
    LegacyBrowseRefreshService,
    FebestWebsiteService,
    BuyerCacheService,
    MvlOeCatalogService,
    SearchV1Service,
    SearchIndexerService,
    SearchOutboxService,
  ],
})
export class SearchModule {}
