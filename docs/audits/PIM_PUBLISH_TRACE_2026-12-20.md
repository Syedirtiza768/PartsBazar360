# PIM → PartsBazar360 publish path: trace and first safeguards

**Last reviewed:** 2026-12-21

Scope: the OmniCore → PartsBazar360 channel as it exists in both checkouts today, and the first P0 safeguards. Committed locally on 2026-12-21, not pushed. Nothing was deployed or run against production data. No staging environment was available to this session, so no staging publication, correction or withdrawal has been proven.

## 1. Baseline (before this work)

| Check | Repo | Result |
|---|---|---|
| jest: `src/modules/realtrack-publish`, `src/modules/ingestion` | PartsBazar360 `apps/api` | 9 suites, 62 tests pass |
| jest: `src/channels/partsbazar360`, `src/catalog-import/pim` (`*.int.spec` excluded) | OmniCore `backend` | 4 suites, 71 tests pass |
| `tsc --noEmit -p tsconfig.json` | PartsBazar360 `apps/api` | exit 2: two errors, both pre-existing, both in spec files (`src/modules/checkout/checkout-advertising.spec.ts(117,68)`, `src/modules/sms/smsglobal.service.spec.ts(26,51)`) |
| `tsc --noEmit -p tsconfig.build.json` | OmniCore `backend` | exit 0 |

Working tree at the start: OmniCore on `fresh-from-main-20261124` with 78 dirty entries; PartsBazar360 on `agent/realtrack-bridge-deploy-2026-08-17` with 61 dirty entries. The target files in both repos had no uncommitted edits from anyone else.

## 2. Paths and names

- The PIM code is in `backend/src/catalog-import/pim/` (`pim.service.ts`, `pim.controller.ts`, `pim-publish.ts`, `pim-import.ts`, `pim-fields.ts`). The spec's `backend/src/pim/` does not exist in the checked-out tree.
- `pim-catalog-sync.ts` and `pim-sources.ts` are not in the checked-out source tree. Side copies in `analysis_tmp/pim-main-workspace-fix/` and `backend/.pim-main-check/` contain a `pim-analysis.ts` and `PimProductSources` migrations. They are not treated as source here until someone confirms their status.
- The receiver is `apps/api/src/modules/realtrack-publish/` plus `apps/api/src/modules/ingestion/`, as the spec says.

## 3. Publish path as traced

1. The catalog's "Publish to PartsBazar360" enqueues a job. `PartsBazar360Service.publish()` (`backend/src/channels/partsbazar360/partsbazar360.service.ts:188`) loads the listing from `listing_records` by id (`:194`), then a `catalog_products` row by id or by SKU (`:196-202`).
2. `buildPartsBazarPushItem()` (`partsbazar360-listing.mapper.ts:381`) builds the `PartsBazarPushItem`.
3. `client.push` sends `POST {PARTSBAZAR360_API_URL}/integrations/realtrack/listings`, gets `202 queued`, then `awaitOutcome` polls and `applyRemote` records the result (`service.ts:262-263`).
4. Receiver: `RealtrackPushGuard` → `validatePushedListing` (`apps/api/src/modules/realtrack-publish/realtrack-publish.validation.ts:10`) → BullMQ `push-listing` on `ingestion` → `IngestionProcessor.processPushedListing` (`apps/api/src/modules/ingestion/ingestion.processor.ts:435`) → `processListing(..., {push: true})`. Any outcome other than `imported` calls `deactivateOfferForListing` (`:471-472`).
5. The receiver writes its push status to Redis (`ingestion.processor.ts:447-452`; the API doc says 7 days). That is not a durable record.

The payload is built from `listing_records` (eBay-derived listing rows) and `catalog_products`. The channel does not read the PIM master. Section 9 records what the PIM reader found.

## 4. Field map, channel side (verified in code)

| Push field | Source (first present wins) | Null or invalid, before | After this change |
|---|---|---|---|
| `title` | override → `listing.title` → `catalog.optimizedTitle` → `catalog.title` | no title: refused | unchanged |
| `price` | override → listing → catalog; string, `toFixed(2)`, seller price | null or ≤ 0: refused | unchanged |
| `quantityAvailable` | override → `listing.quantityNum` → `listing.quantity` → `catalog.quantity`; the first present value decides | missing: **1** (warning only). Negative: skipped, falls through to **1**. Fractional: skipped, falls through to **1** | must be an integer ≥ 0, otherwise refused. Explicit 0 is sent |
| `currency` | store config `currency`, default `USD` (`service.ts:649-651`) | — | receiver requires USD |
| `condition` | `conditionId` → catalog `conditionId` → `conditionLabel` → catalog label, through `mapToEbayConditionEnum` | missing: "published as Used". Unrecognised text: `USED_GOOD` | missing or unrecognised: refused |
| `hints.qualityTier` | from the mapped condition; `partSource` and `partType` only for NEW | used parts: the receiver's salvage default applies | unchanged for recognised conditions |
| `listingStatus` | `status`: `published` → active; `sold`, `delisted`, `archived` → ended | **any other status → active**, so draft and ready listings went live | published → active; sold, delisted, archived → ended; anything else refused |
| `imageUrls` | stored photos via `publicImageUrls` | none usable: refused | unchanged. Every refusal now also withdraws a live offer |
| `description` | listing → catalog; sliced to 40,000 chars (mapper `:96`), then `fitToBudget` trims to 8,000 chars (`:97`) | trimmed silently in the payload; a warning is stored on the instance | unchanged (lossy, see G3) |
| `compatibility` | only MVL-validated rows (`compatibilityOf`, `:323`); otherwise null | fitment halved when the payload exceeds 90,000 bytes (`:95`, `fitToBudget` `:337`) | unchanged (lossy, see G3) |
| `sku`, `brand`, `mpn`, `oeNumbers`, `itemSpecifics`, `categoryName`, `ebayItemId`, `listingUrl` | listing → catalog fallbacks | — | unchanged |

Receiver side (PartsBazar360):

| Check | Where | Before | After |
|---|---|---|---|
| `currency` | `realtrack-publish.validation.ts:30-35` | missing: accepted | required, USD |
| `quantityAvailable` | `realtrack-publish.validation.ts:37-45` | missing: accepted, "worker decides" | required, whole number ≥ 0 |
| stock on import | `listing-eligibility.util.ts:20-29` (`listingQuantity`), `:77-80` (`stockQuantityForImport` returns **1** when missing) | pull sync and push both could sell 1 | push: `skipped_unknown_stock`, never imported. Pull sync unchanged (G4) |
| zero or negative stock | `isImportableListing` `:70-75` | excluded, offer deactivated | unchanged |

## 5. Changes made (on this branch, not pushed, 2026-12-21)

OmniCore (`F:\apps\realtrackapp`):
- `backend/src/channels/partsbazar360/partsbazar360-listing.mapper.ts`: `quantityOf` refuses rather than defaulting (`:146`). New `listingStatusOf` (`:240`) and `conditionRecognised` (`:259`). `conditionRecognised` detects the `mapToEbayConditionEnum` fallback by comparing two different fallbacks, so the shared util is unchanged. Condition and status refusals are added, and the payload's `listingStatus` comes from the helper (`:469`).
- `backend/src/channels/partsbazar360/partsbazar360.service.ts`: `refuseWithoutPhotos` is renamed `refuseAndWithdraw` (`:530`). Every mapper refusal now goes through it (`:226`), so a live offer is taken off sale (`client.end`, `:539`) before the refusal is recorded. The branch returns the promise, so TypeScript keeps `mapped` narrowed.
- Specs: `partsbazar360-listing.mapper.spec.ts` (refusal table extended; the "warns and assumes Used" test replaced; explicit-zero and published-active cases added). `partsbazar360.service.spec.ts` (a live offer is withdrawn on a missing stock count and on draft status).
- Docs: `docs/integrations/partsbazar360-publish.md` (mapping rules, last reviewed), `CHANGELOG.md` (2026-12-20 entry).

PartsBazar360 (`F:\apps\PartsBazar360`):
- `apps/api/src/modules/realtrack-publish/realtrack-publish.validation.ts`: currency and quantity required (`:30-45`).
- `apps/api/src/modules/realtrack-publish/realtrack-publish.validation.spec.ts`: the test that accepted a listing with no quantity or currency is replaced by two rejection tests.
- `apps/api/src/modules/ingestion/ingestion.processor.ts`: `processPushedListing` records `skipped_unknown_stock` for a push with no stock count (`:463`). The existing non-imported branch (`:471-472`) then takes the offer off sale.
- `apps/api/src/modules/ingestion/ingestion.push.spec.ts`: the shared fixture carries `quantityAvailable: 2`; a new test covers a push with no count.
- `apps/api/src/modules/ingestion/listing-eligibility.util.ts`: `DELISTED` joins the inactive list (`:51`), with tests in `listing-eligibility.util.spec.ts` and `ingestion.zero-stock.spec.ts`. No RealTrack sender emits that literal status, so this is a guard, not a fix of a live path.
- `apps/api/src/modules/ingestion/realtrack-push.contract.ts`: new `isPushOwnedOffer` (spec `realtrack-push.contract.spec.ts`). New `apps/api/src/modules/ingestion/reconcile-selection.util.ts` (spec alongside) holds the two selections that `apps/api/src/reconcile-realtrack-reports.cli.ts` and `apps/api/src/reconcile-active-listings.cli.ts` now use. Neither selection takes a pushed offer, and each script prints how many pushed offers it keeps. Not run against production.
- `apps/api/src/cli-no-workers.ts` (new, with a spec) and `apps/api/src/modules/ingestion/ingestion-worker-mode.ts` (new, with a spec): the reconcile CLIs import the first one before anything else. `ingestion.module.ts` and `ingestion.processor.ts` take the processor's registration and its worker's `autorun` from the second. Neither CLI starts a queue consumer, the enrichment worker or the search outbox drain now. Not run against production.
- The other 16 CLIs under `apps/api/src/`, and the root `apps/api/seed-marketplace.ts`, now import `cli-no-workers.ts` first. `realtrack-migration.cli.ts` no longer sets the flag inside `main()`. `backfill-targeted-listings.cli.ts` is left unguarded on purpose: its processor is registered only outside the api container, so the api container still refuses to run it. `cli-wiring.spec.ts` (replacing `reconcile-cli-wiring.spec.ts`) checks every entry point, and leaves `main.ts`, `worker.ts` and the backfill with their own settings. Not run against production.
- `apps/api/src/modules/merchant/uploads.service.ts`: `processUpload` takes `awaitCompletion` (PB-D-17), for IMMEDIATE uploads only, and the two seed CLIs pass it. For a seed, an earlier FAILED or PROCESSING job of the same file is replaced in one transaction, together with its OPEN review tasks (`replaceStaleUploadJob`); a COMPLETED or NEEDS_REVIEW job is returned; any other job is refused. The replacement is awaited-only: the web path still fails on the unique index for those jobs (PB-D-18). A failed awaited run marks its job FAILED with the counts it reached and rethrows. The warehouse step runs before the job row is created, on both paths. Rows skipped for zero stock are counted in `report.rowsSkipped` and still count as inserted (PB-D-22). `modules/seed/activate-superior-offers.ts` takes `sweepJobStatus`; the Dynatrade seed passes false after its import. `modules/seed/upload-job-result.ts` (`uploadFailure`) makes a seed record a FAILED import as an error. `modules/seed/wipe-marketplace-inventory.ts` no longer wipes Superior (PB-D-21), and deactivates rather than deletes an offer that has orders (PB-W-25). The Dynatrade seed's pre-run delete of Dynatrade jobs is gone; the replacement covers the same file. Specs: `uploads.process-upload.spec.ts`, `modules/seed/activate-superior-offers.spec.ts`, `modules/seed/upload-job-result.spec.ts` and `modules/seed/wipe-marketplace-inventory.spec.ts`.
- `apps/api/scripts/apply-granular-categories.mjs`: off-list ACTIVE offers are set to INACTIVE, never deleted (PB-W-28). Planning and the one offer write are in `apply-granular-categories.lib.mjs`, tested by `apply-granular-categories.test.mjs` (run with `node --test`). Superior's offers are excluded from the pass.
- Docs: `docs/apps/api.md` (receiver validation, `skipped_unknown_stock`, last reviewed), `docs/decisions.md` (2026-12-20 entry), this file.

Verification after the changes:
- OmniCore channel jest: 3 suites, 75 tests pass.
- PartsBazar360 realtrack-publish and ingestion jest, re-run 2026-12-21 after the reconcile change: 12 suites, 90 tests pass.
- OmniCore `tsc -p tsconfig.build.json`: exit 0.
- PartsBazar360 `apps/api` `tsc`: exit 2 with the same two pre-existing spec errors and no new ones.
- After the DELISTED change (2026-12-21): PartsBazar360 `apps/api` jest, 103 suites and 1,206 tests pass; `tsc` exit 2 with the same two pre-existing spec errors.
- After the reconcile change (2026-12-21): PartsBazar360 `apps/api` jest, 105 suites and 1,220 tests pass; `tsc` exit 2 with the same two pre-existing spec errors.
- After the worker-mode change (2026-12-21): PartsBazar360 `apps/api` jest, 110 suites and 1,232 tests pass; `tsc` exit 2 with the same two pre-existing spec errors. Each mutation of the wiring fails its own test: a forced autorun, a helper that ignores idle, a side effect without the enrichment flag, the guard moved below dotenv, and the module gate reading the consumer flag.
- After the all-CLI change and the review fixes (2026-12-21): PartsBazar360 `apps/api` jest, 110 suites and 1,254 tests pass; `tsc` exit 2 with the same two pre-existing spec errors. `cli-wiring.spec.ts` passes 24 tests.
- After reverting the backfill guard (2026-12-21): PartsBazar360 `apps/api` jest, 110 suites and 1,254 tests pass; `tsc` exit 2 with the same two pre-existing spec errors.
- After the seed upload await (2026-12-21): PartsBazar360 `apps/api` jest, 111 suites and 1,261 tests pass; `tsc` exit 2 with the same two pre-existing spec errors.
- After the review fixes on the seed upload (2026-12-21): PartsBazar360 `apps/api` jest, 112 suites and 1,271 tests pass; `tsc` exit 2 with the same two pre-existing spec errors. Fourteen single-defect mutations, each applied to a scratch copy on its own, fail at least one spec: await removed, FAILED write not awaited, skipped rows counted as imported, progress not kept, staged job accepted, stale job kept, IMMEDIATE guard removed, web path awaiting, controller passing the flag, the two seeds without the flag or the await, the Dynatrade sweep flag, and the sweep made unconditional. The seed report saves and the FAILED-as-error check are covered by no test; they were checked by reading.
- After the second review fixes (2026-12-21): PartsBazar360 `apps/api` jest, 114 suites and 1,288 tests pass; `tsc` exit 2 with the same two pre-existing spec errors. Seven single-defect mutations, each applied to a scratch copy on its own, fail at least one spec: the replaced job's review tasks kept; the job removed without its status condition; zero-stock rows no longer counted as inserted; the marketplace seed not throwing on a FAILED job; the Dynatrade post-import sweep switched on; the wipe including Superior by id; and the wipe including Superior by name. The FAILED check is now covered by a helper spec and a source check that its result is thrown on. The seed report saves are still covered by no test.
- After the order-history wipe change (2026-12-21, option A): PartsBazar360 `apps/api` jest, 114 suites and 1,290 tests pass; `tsc` exit 2 with the same two pre-existing spec errors. Three single-defect mutations of the wipe fail its spec: order items deleted again, offers with orders deleted, and deactivation set to ACTIVE.
- After the seller check on the job and row routes (2026-12-21): PartsBazar360 `apps/api` jest, 115 suites and 1,296 tests pass; `tsc` exit 2 with the same two pre-existing spec errors. Three single-defect mutations fail the ownership spec: the job read without the seller filter, the row read without it, and the commit route without the caller. Jest did not report a parameter-order error that `tsc` did, so `tsc` remains the type gate.
- After the PB-W-28 fix (2026-12-21): the module test for the granular-category script passes (4 tests, run with `node --test`; it is not part of the jest suite). Two single-defect mutations fail it: a delete in place of the update, and an inverted keep-list. Nothing under `src` changed, so the last full jest run (115 suites, 1,296 tests) and `tsc` still stand.
- After the Superior exclusion in the granular-category script (2026-12-21): the module test passes (6 tests, `node --test`). The scope mutation, where the helper returns every offer, fails two of them.

Not verified: any real publish, any staging run, the storefront effect of a withdrawal, or the buyer page. The reconcile scripts were not run, not even as dry runs (PB-R-03). The seeds and the wipe were not run against a database: the awaited import and the wipe are covered only by specs with mocked Prisma and by source checks on the seed files. The wipe's order-history rule is checked against mocked order items only.

## 6. PIM master baseline (read-only aggregates, Omni Core connector, generated 2026-12-20 02:16 UTC)

- 123,617 products. eBay readiness: ready 30,550, optimize 86,718, blocked 6,349. This is eBay readiness, not PartsBazar360 eligibility; the spec says a readiness flag cannot authorize this channel.
- Quality bands: A 87,082, B 31,336, C 4,452, D 747. Average 91.3.
- Stock: 1,026,378 units, value 63,716,946.13 (currency not stated in the digest), 3,207 products out of stock.
- Field coverage: brand 100%, MPN 100%, eBay category id 100%, condition known 94.2% (7,143 unknown), at least one photo 98.3% (2,159 with none), at least four photos 80.2%, fitment 79.2% (97,945), donor VIN 4.8%, live on eBay 79.4% (98,106).
- Products by source: csku 81,409; vendor 22,060; catalog-db-20261214 12,214; febest-folder-20261214 7,591; catalog-sync 343.
- Largest findings (products): bulk_price 41,097 (a price shared by more than 1% of the catalogue, a placeholder-price signal); no_oem_reference 35,654; duplicate_part 34,430; thin_description 28,229; no_fitment 25,656; few_images 21,281; generic_category 17,000; shared_images 16,568; condition_unknown 7,143; invalid_price 2,315; no_images 2,159.
- Last PIM import: `pim_products.json.gz`, completed 2026-12-13, 103,469 rows read and upserted. The master now holds 123,617 products. The difference is not explained by this trace and needs reconciling.

Implication: once the PIM feeds the channel, the 7,143 products with no known condition, and any product with no price or no stock, would be refused by the new rules. Counts for the live listing set are still needed (section 7).

## 7. Dry run required before deploy

The change withdraws live offers for listings with no stock count, a missing or unrecognised condition, or a status other than published, sold, delisted or archived. Before deploy, run a read-only count over live `listing_records`, by seller and by refusal reason, and compare it with the live PartsBazar360 offers. This session did not run that count. The spec requires previewing the impact before changing visibility.

## 8. Gap register

| ID | Gap | Evidence | Status |
|---|---|---|---|
| G1 | The channel's source is `listing_records`, not the PIM master. There is no PIM-only publication contract yet. | `service.ts:194-202`; channel doc | Open. Blocks spec §0.2 |
| G2 | Push status is Redis-only with a TTL | `ingestion.processor.ts:447-452`; `docs/apps/api.md` | Open |
| G3 | Large payloads are trimmed (description to 8,000 characters, fitment halved), not chunked; a warning is the only signal | `partsbazar360-listing.mapper.ts:95-97,337`; 100 kB receiver body limit | Open (spec §0.3.3) |
| G4 | The pull sync still treats a missing quantity as in stock | `listing-eligibility.util.ts:68,77-80` | Open for the pull path. Push path fixed |
| G5 | No revision check beyond `instance.lastPushedVersion` is applied on the receiver | `service.ts:236` | Open |
| G6 | The shared condition util falls back to `USED_GOOD` for eBay | `ebay-listing-condition.util.ts:55-58` | Left as is; eBay path |
| G7 | No staging environment was identified; no staging publish, correction or withdrawal has been proven | — | Blocker |
| G8 | 103,469 PIM rows imported against 123,617 products in the master | PIM digest | Open |
| G9 | 7,143 PIM products have no known condition | PIM digest | Data issue |

## 9. Verified trace findings

Method: five read-only readers, one per subsystem, each wrote claims with file:line evidence. Three adversarial verifiers then re-opened every cited line. Result: 167 claims checked, 150 confirmed, 17 partly confirmed with a correction, none refuted. Some files changed during the run because of this session's edits, so those verdicts were checked against the post-change files, and the corrections below say so where it matters. Ids refer to the workflow output (`wf_f6a3e2b4-64e`).

### 9.1 Routes that write PartsBazar360 without the channel's rules

| Id | Risk | Finding | Where |
|---|---|---|---|
| RT-PB-01 | high | SKU-page End for a PartsBazar360 store only sets the local instance to `ended`. The PartsBazar360 offer stays live, so buyers can still order stock that has been ended. Confirmed. | `backend/src/channels/stores.service.ts:578-602`; `src/components/sku/ChannelStorePanel.tsx:116-124` |
| RT-PB-02 | medium | SKU-page Publish and Publish-all send PartsBazar360 store ids to `publish-multi-store`, which calls `publishInstance`, which calls the eBay publisher. The PartsBazar360 mapper, refusals and photo checks are skipped. Confirmed. | `stores.service.ts:500-520`, `606-659` |
| RT-PIM-01 | high | The PartsBazar360 publish path applies no PIM gate. Offline-only stock, ENG WD engines, unapproved Catalog or engine rows and zero-quantity Catalog rows are not held for PartsBazar360. The gate runs only on the three eBay call sites. Confirmed. | `channel-publish.processor.ts:91-94`; `catalog-import/pim/pim-publish.ts` |
| RT-PIM-02 / RT-PB-03 | medium | The stock sweep calls `PartsBazar360Service.publish()` directly, with no queue and no PIM gate. Zero stock calls `end()`. Confirmed. | `stock/channel-stock-sync.service.ts:245-248` |
| RT-PB-04 | medium | A stock-out end is never reversed. A restock finds no target, so the row becomes `no_target`. Confirmed. | `partsbazar360.service.ts:328`; `channel-stock-sync.service.ts` |
| RT-PIM-03 | high | The eBay `update` job hard-codes quantity 1 and calls `publishListing`. Whether that is a simulated publish depends on `CHANNEL_DEMO_MODE`, which the repo docs say defaults on. The production value is unknown. Confirmed. | `channel-publish.processor.ts:245`; `realtrackapp/docs/decisions.md:409` |

### 9.2 What a listing change reaches in buyer browse

| Id | Risk | Finding | Where |
|---|---|---|---|
| PB-SRCH-01 | high | Buyer browse reads `canonical_parts`. The outbox worker writes `parts_search` or `canonical_parts_v3`, so outbox-only changes never reach browse. Partly confirmed: line references corrected, conclusion holds. | `opensearch.service.ts:276`; `search.controller.ts:226` |
| PB-SRCH-02 | high | The compose worker sets `SKIP_OS_INDEX_ON_INGEST=1`, so a pulled listing gets no per-listing browse write. Only pushes bypass the flag. Confirmed. | `docker-compose.yml:198`; `ingestion.processor.ts:1198` |
| RT-RCV-26 / PB-SRCH-05 | high | Every push, and every merchant spreadsheet upload, replaces the browse document with one holding only the pushed seller's offer. A multi-seller part therefore shows one seller in browse. Partly confirmed: Superior priority also applies at index and read time. | `ingestion.processor.ts:1198-1224`; `uploads.service.ts:1437` |
| PB-SRCH-03 | medium | A push end sets offers INACTIVE and enqueues only an outbox row. The ended listing stays in `canonical_parts`. Confirmed. | `realtrack-publish.service.ts:129-132` |
| PB-SRCH-06 | high | Changing a seller's onboarding status writes nothing that reaches an index, so a suspended seller's offers can stay in browse. Confirmed. | `operations/sellers.controller.ts:116-123` |
| PB-SRCH-07 / 08 | medium | Price changes reach no index (three paths). Stock is in no index, and `inStock` is always true. Confirmed. | `pricing.service.ts:174-187`; `search-document.builder.ts:28` |
| PB-SRCH-09 | medium | The full rebuild deletes the live browse index unless `SKIP_DELETE=1`, and the worker does not set it. Confirmed. | `ingestion.processor.ts:657`; `reindex-active-from-db.mjs:367` |
| PB-SRCH-10 / 11 | medium | The legacy writer swallows errors with no retry. The only reconciler checks the wrong index. Confirmed. | `opensearch.service.ts:618-620`; `reconcile-search-index.cli.ts:30-38` |
| PB-PDP-01 | medium | The part page keeps offers that have no Inventory rows and reports `inStock: true` for every offer. Confirmed. | `search.controller.ts:584`, `:1043` |
| PB-SHIP-02 | medium | The shipping quote takes fixed shipping from the cheapest ACTIVE offer, with no seller-status or stock check. Confirmed. | `search.controller.ts:1248` |
| PB-EXPO-01 | medium | Surfaces where an ended, withdrawn, suspended-seller or sold-out offer can still be shown: search, part page, and cached pages within their revalidate windows. Confirmed. | `search.controller.ts:226-376` |
| PB-EXPO-02 | none | Cart and checkout refuse non-ACTIVE offers and inactive sellers, so a withdrawn offer cannot be bought there. Confirmed. | `cart.service.ts:228-231`; `checkout.service.ts:327` |

**Status after the browse fix (committed locally 2026-12-21, not pushed).** RT-RCV-26 and PB-SRCH-05 are fixed for the ingestion and
merchant-upload writers, which now rebuild from every offer. PB-SRCH-03 (push end) and PB-SRCH-06 (seller
suspension or reactivation) now rebuild the document, through jobs on the `ingestion` queue. A merchant review
that pauses or ends an offer also rebuilds it. The four operator scripts that wrote the legacy index now rebuild through the same service. Price changes in the merchant, reprice-from-file and operator paths now queue a rebuild (PB-SRCH-07); a price pulled from eBay still waits for the bulk rebuild. These fixes rely on `indexPart` keeping only ACTIVE offers of
ACTIVE sellers, which is now pinned by tests. Stock (PB-SRCH-08) is fixed for the legacy browse index: an offer with no stock leaves it, and each stock change queues a rebuild (see the decision of 2026-12-21). The v3 and v4 indexes still carry no stock, and `inStock` is still always true. Fixed for the card-paid cancel (2026-12-21): the units go back, except the units of a seller order SalvageOS accepted and orders created before 2026-08-07 (see the decision of 2026-12-21). A seller order cancelled on its own still returns no stock until the whole order is cancelled. Still open: PB-SRCH-01 and PB-SRCH-02 (browse reads the legacy
index, which the outbox never writes, and pulled listings skip the per-listing write), PB-SRCH-04 (read-time
checks see no status), PB-PDP-01 and PB-SHIP-02 (part page and
shipping quote), and the feeds and caches named under PB-EXPO-01.

### 9.3 Writers that can reactivate, end or destroy offers

| Id | Risk | Finding | Where |
|---|---|---|---|
| RT-RCV-01 | medium | Withdrawal is not durable. An older, queued or retried upsert can set an offer back to ACTIVE, because the push path has no revision or timestamp check. Confirmed. | `realtrack-publish.service.ts:129` |
| RT-RCV-03 | medium | A push refused by receiver validation is answered `rejected` and never queued, so a live offer is not withdrawn. Confirmed. | `realtrack-publish.service.ts:66-69` |
| RT-RCV-12 | medium | One shared key authorises every mapped store, so any holder can publish, end and read offers for any store. Confirmed. | `realtrack-publish.guard.ts:23` |
| RT-RCV-07 | medium | The payload's `ebayItemId` is used as a global `CanonicalPart` key, so a push can rewrite a part shared with other sellers. Confirmed. | `ingestion.processor.ts:868` |
| PB-W-01 / PB-D-01 | medium | Pull, push and reconcile set status ACTIVE on any matched offer, including offers an admin or seller held as PAUSED, REVIEW or OUT_OF_STOCK. Confirmed. | `ingestion.processor.ts:974` |
| PB-D-02 | medium | The pull path does not end ACTIVE offers whose listing is still in the feed but is ended, zero-quantity or otherwise not importable. Confirmed. Partly fixed (committed locally, 2026-12-21): the existing offer's stock is set to zero, so browse drops it. The offer is still not ended. | `ingestion.processor.ts:733` |
| PB-D-03 | medium | Fail-open defaults in listing eligibility: a missing or unknown status is active, and a missing quantity becomes stock of 1. Partly fixed (committed locally, 2026-12-21): `DELISTED` is inactive now. Partly confirmed: the quantity default is pull-only, because the push validator rejects a missing quantity. The status default still applies to pushes, because the receiver does not check `listingStatus`, so any other unknown status is active. | `listing-eligibility.util.ts:62,73,79` |
| PB-W-13 / 14 | medium | Fixed on this branch, not pushed (2026-12-21). The merchant job and row routes took only a job or row id, with no ownership check, so a seller who held another seller's job id could read, map, commit or review that job. The job or row must now belong to one of the caller's sellers (from `CurrentUser`); otherwise it is not found, the same answer as a missing job. The seller portal sends the seller's own token and needed no change. Confirmed before the fix. | `merchant/uploads.controller.ts`; `merchant/uploads.service.ts` (`getJob`, `updateMapping`, `commitJob`, `reviewRow`); `merchant/uploads.job-ownership.spec.ts` |
| PB-W-15 | medium | Merchant PATCH writes an unvalidated status string, so a seller can reactivate an offer that admin held. Confirmed. | `merchant/inventory.controller.ts:78-90` |
| PB-W-25 | high | `wipeMarketplaceSellerInventory` deletes `OrderItem` (order history), `CartItem`, `SalvageUnit`, `Inventory`, `OfferPrice` and `SellerOffer` rows for the named sellers. A seed path, and it conflicts with the rule to keep order history intact. Confirmed. Fixed on this branch, not pushed (2026-12-21), option A, as chosen: an offer that has orders is deactivated (status INACTIVE) instead of deleted, and its order items are never deleted. Offers without orders are deleted as before. `OrderItem.sellerOfferId` is required, so the old wipe had to remove the orders to delete an offer; that no longer happens. The repo's rule is to deactivate rather than delete (`docs/apps/api.md`, "deactivated rather than deleted so order history remains intact"). Not covered: the check and the deletes are not one transaction, so an order placed for a wiped offer during the run is not guarded against; run the wipe when no orders are being placed for Salvage or Blackline. The seed does not refresh the search index, here or for the old deletes, so a deactivated offer can remain in search results until the index is next updated. | `seed/wipe-marketplace-inventory.ts`; `seed/wipe-marketplace-inventory.spec.ts` |
| PB-W-28 | high | Fixed on this branch, not pushed (2026-12-21). `apply-granular-categories.mjs` with `CONFIRM=1` hard-deleted ACTIVE SellerOffer rows, with their inventory, for every seller when a CSV keep-list omitted them and no order or cart referenced them. Those deletes cannot be restored from the database. The script now sets every such offer to INACTIVE, including offers with no orders, and deletes nothing; a wrong keep-list is corrected by setting the status back. The planning and the one offer write moved to `apply-granular-categories.lib.mjs`, which is tested with a client that has no delete method. Confirmed before the fix. Superior's offers are excluded from the whole pass, as the wipe excludes them (decided 2026-12-21): they are neither deactivated nor used for categories. Still open: the search index is not refreshed. | `apps/api/scripts/apply-granular-categories.mjs`; `apps/api/scripts/apply-granular-categories.lib.mjs`; `apps/api/scripts/apply-granular-categories.test.mjs` |
| PB-W-40 | high | Documented production writes were applied by scripts that are not in this checkout: 2026-12-07 re-listed 12,864 Blackline and Salvage offers, and 2026-12-09 changed 45,743 SellerOffer rows. Production state cannot be rebuilt from this repo. Confirmed against `docs/decisions.md`. | `docs/decisions.md:624-626`, `:1814-1821` |
| PB-D-12 | high | Seed defaults are unsafe. Wipe and legacy deactivation default on in `seed-marketplace`. `seed-cleanup-auth` deactivates unconditionally. Superior activation in the Dynatrade seed is unconditional. Partly confirmed: the Dynatrade sweep is bounded only when `SEED_EBAY_LISTING_LIMIT` is set. | `seed/seed.config.ts:58`; `seed-marketplace.cli.ts:159,164` |
| PB-D-04 | medium | The tombstone does not protect spreadsheet and admin offers. They carry `externalOfferId` and are set INACTIVE on a full store sweep. Partly confirmed: the tombstone has three conditions, and these offers pass all three. | `ingestion.processor.ts:1402-1406` |
| PB-D-14 | medium | `reconcile-active-listings` with `CONFIRM=1` has no row-count guard. A header-only export deactivates every BLK or SAL offer that has an eBay item id and is not a pushed offer. Partly confirmed: the column check exists, the count check does not. | `reconcile-selection.util.ts` (`offersToDeactivateFromExport`); `reconcile-active-listings.cli.ts` |
| PB-R-01 | medium | The repo describes several reconciliations that switch offers off or on: `reconcile-active-listings`, `reconcile-realtrack-reports`, `backfill-targeted-listings`. Confirmed. | `docs/decisions.md:632` |
| PB-R-02 | high | Both reconcile CLIs set ACTIVE offers to INACTIVE with `CONFIRM=1` when the offer is missing from their input. The RealTrack-report script's scan never matched a pushed id, so before the fix every ACTIVE pushed offer in its scope went off sale when the guard allowed it, live ones included. Fixed on this branch, not pushed (2026-12-21): neither script selects a pushed offer, as the pull tombstone does. Trade-off: a pushed offer that RealTrack stops publishing without calling the end endpoint now stays ACTIVE, and neither script cleans it up. Both scripts still switch off offers missing from the US report, so they stay do-not-run (`docs/decisions.md`, 2026-12-07 entry). Found by a read-only review on 2026-12-21; not run. | `reconcile-selection.util.ts`; `reconcile-realtrack-reports.cli.ts`; `reconcile-active-listings.cli.ts` |
| PB-D-15 | medium | The pull path's non-importable branch (ENDED or OUT_OF_STOCK rows) zeroes the stock of offers keyed by the pulled row's RealTrack listing id and leaves them ACTIVE. An offer a push created for the same eBay item keeps its stock. Found by a read-only review on 2026-12-21; not run, not yet quantified. Not caused by the DELISTED change. | `ingestion.processor.ts:752-760`, `:1299-1322` |
| PB-D-16 | high | The pull path's ebayItemId fallback re-keys an ACTIVE pushed offer to its raw RealTrack id: `externalOfferId` and `sourceKey` are overwritten. From then on neither the reconcile skip nor the tombstone skip covers it, so a reconcile run can switch it off. The reverse also happens: a push can take over an ACTIVE pull-created offer for the same item, and the next pull sweep re-keys it back. Reachable only when the push payload carries an eBay item id. Pre-existing and not fixed: a fix changes which offer a pull row adopts, and a plain block would create a second offer for the same item. | `ingestion.processor.ts:974-1004` |
| PB-R-03 | high | A dry run was not read-only: unless the environment set `RUN_INGESTION_WORKER=0`, the reconcile CLI process also started the ingestion worker and consumed queued jobs, and the enrichment worker (which calls paid providers) did too. Pre-existing. Fixed on this branch, not pushed (2026-12-21): both reconcile scripts import `cli-no-workers.ts` first, which sets `RUN_INGESTION_WORKER=0`, `RUN_ENRICHMENT_WORKER=0`, `RUN_SEARCH_OUTBOX_WORKER=0` and `INGESTION_WORKER_IDLE=1`. The processor stays registered for `app.get`, but its BullMQ worker is created with `autorun: false`, so it never consumes. Jobs that the apply path adds wait for the worker container. | `cli-no-workers.ts`; `modules/ingestion/ingestion-worker-mode.ts`; `ingestion.processor.ts` (decorator); `ingestion.module.ts` |
| PB-R-04 | high | `realtrack-migration.cli.ts` sets `RUN_INGESTION_WORKER=0` inside `main()`, after `app.module` has loaded `ingestion.module.ts`, `enrichment.module.ts` and `realtrack-bridge.module.ts`. They read the flags when their files load. Unless the environment already sets them, the export starts the ingestion, enrichment and bridge workers, although its own comment says the export must not enqueue or transfer jobs. Pre-existing. Fixed on this branch, not pushed (2026-12-21): the CLI imports `cli-no-workers.ts` first and no longer sets the flag inside `main()`. | `realtrack-migration.cli.ts`; `ingestion.module.ts:16`; `enrichment.module.ts:18`; `realtrack-bridge.module.ts:10` |
| PB-R-05 | medium | Other CLIs that boot `AppModule` started the ingestion and enrichment workers unless the environment set the flags. Fixed on this branch, not pushed (2026-12-21): the 17 other entry files (16 under `apps/api/src` and the root `seed-marketplace.ts`) import `cli-no-workers.ts` first. The backfill (`backfill-targeted-listings`) is left out on purpose: its processor is registered only outside the api container, so that container still refuses to run it. `cli-wiring.spec.ts` checks every entry point. Behaviour change: these CLIs no longer drain the search outbox in-process. The rows they write (seeds, `payment-test-product`, `reconcile-search-index`) are written by the CLI and drained by the worker container, so the search index updates only while a worker runs. Their processor calls still run in the CLI. | `apps/api/src/*.cli.ts`; `apps/api/seed-marketplace.ts` |
| PB-D-17 | medium | Fixed on this branch, not pushed (2026-12-21). The seed imports started the spreadsheet upload in the background and did not await it, so `seed-realtrack-dynatrade` could activate Superior offers and write its report before the import finished, and the import could be cut off. `seed-marketplace` had the same pattern. Both seeds now pass `awaitCompletion: true` to `processUpload`, which takes IMMEDIATE uploads only. The rows finish before the seed reads the job. A failed run marks its in-progress job FAILED with the counts it reached and rethrows to the seed's report. For a file already in the database, a COMPLETED or NEEDS_REVIEW job is returned, an earlier FAILED or PROCESSING job is replaced (with its OPEN review tasks, in one transaction), and any other job (such as a staged preview) is refused with a conflict. The Dynatrade activation after its import no longer rewrites the job status. The seeds save their report as they go, and record a FAILED import as an error. The web upload still returns at once. On the web path the only change is that the default warehouse is created before the job row, so a failed warehouse create leaves no job in progress. Pre-existing, not caused by the guard. The staged commit (`commitJob`) is also fire-and-forget; no seed calls it. Found by two read-only reviews on 2026-12-21, whose findings were checked against the code. Fixed here: PB-D-21 and the seed and replacement defects. Open: PB-D-18 to PB-D-20 and PB-D-22 to PB-D-23. | `seed-realtrack-dynatrade.cli.ts` (the `processUpload` call and the activation after it); `seed-marketplace.cli.ts` (the spreadsheet loop); `uploads.service.ts` (`processUpload`, `replaceStaleUploadJob`, `processUploadRowsBackground`); `modules/seed/activate-superior-offers.ts`; `modules/seed/upload-job-result.ts`; `uploads.process-upload.spec.ts` |
| PB-D-18 | medium | Open. The web upload of a file whose earlier job is FAILED or PROCESSING still fails with a unique-constraint error (P2002) instead of replacing that job, because the index allows one job per seller and file. Pre-existing for PROCESSING and for all-invalid FAILED jobs. The seed path now replaces such jobs. Whether the seller path should, and what happens to a staged preview, is a product decision. | `uploads.service.ts` (`processUpload`, the dedupe and the create); `prisma/schema.prisma` (`@@unique([sellerId, fileChecksum])` on `SellerUploadJob`) |
| PB-D-19 | low | Open. The seed now waits for each row's OpenSearch index call. The client keeps the default 30 s request timeout and retries, so one hung call can hold an import for about two minutes per row, and nothing bounds the total. Indexing is best-effort, so a timeout does not fail the import. A shorter timeout for index writes would bound it. | `search/opensearch.service.ts` (client without a request timeout); `uploads.service.ts` (`processRow` calls `search.indexPart`) |
| PB-D-20 | low | Open. Two awaited seed runs over the same file can replace each other's in-progress job, and its rows go with it. A seed run can also replace an in-progress web upload of that file; the web path cannot replace a job (PB-D-18). Until upload jobs have a lock, run one seed at a time. | `uploads.service.ts` (`replaceStaleUploadJob`, called from `processUpload`) |
| PB-D-21 | high | Fixed on this branch, not pushed (2026-12-21). `wipeMarketplaceSellerInventory`, which runs by default on each marketplace seed run, deleted Superior's offers and their inventory: its seller set matched Superior, and only the deletion of Superior's upload jobs was commented out. The comment in that file (last changed in 8088e84, 2026-07-31) says Superior must not be wiped. Superior's jobs stayed COMPLETED, so the next import returned them without importing, and nothing restored the offers: a re-run left Superior with no offers while the seed reported success. Superior is now excluded from the wipe, matched by id and by name, and the wipe spec tests each. The wipe still removes RealTrack-backed offers as before. Found by the second review and confirmed against the code. Decided on 2026-12-21, as recommended: Superior's offers stay out of the wipe. The order-history problem in the same function is PB-W-25, which this change does not touch. | `modules/seed/wipe-marketplace-inventory.ts`; `modules/seed/wipe-marketplace-inventory.spec.ts` |
| PB-D-22 | low | Open decision. A row skipped for zero or missing stock writes no offer, but it still counts as `insertedRows`, and so as `rowsImported`, on both the web and the seed path. The seller portals show that count as imported. Counting those rows correctly would change numbers sellers already see, so the count is left as it was. `report.rowsSkipped` says how many such rows a file had. | `uploads.service.ts` (`processUploadRowsBackground`, the SKIPPED count); `apps/seller-portal/src/app/uploads/page.tsx` (the imported totals) |
| PB-D-23 | medium | Open. Each row's writes are separate, not one transaction. A run that fails between the writes for one part (for example, after the CanonicalPart insert and before its BRAND_MPN number) leaves a partial part, and a replacement run cannot find it by its number, so it creates a second CanonicalPart for the same number. The replaced run's review tasks are removed (see PB-D-17), but FitmentEvidence has no reference to the job, so a re-run adds its evidence rows again. The fix is one transaction per row, which needs `processRow` to take a transaction client. | `uploads.service.ts` (`processRow`: the CanonicalPart, number and evidence writes); `prisma/schema.prisma` (`FitmentEvidence` has no upload-job reference) |
| RT-PIM-13 | medium | `clearAllCatalog` deletes every catalog row and cascades into listing records. It is admin-only and requires the phrase `DELETE_ALL_CATALOG`. Confirmed. | `catalog-import/catalog-import.service.ts:312-364` |

### 9.4 PIM master (OmniCore)

- IDs survive re-import. A row matches by UPC (global), then SKU (organisation and vertical scoped), then normalised MPN, and is updated in place. Confirmed.
- No reviewed-over-raw precedence exists for title, description, MPN, OE numbers, condition, category or image order. The source depends on whether the caller passed a listing id or a catalog id. Only fitment has a validated-over-raw rule. Confirmed.
- Approval is required only for Catalog-production rows and engines. Studio, bumper and other parts publish whatever their review state. Confirmed.
- Rows with a non-automotive vertical skip every gate, and a null vertical is treated as automotive. Confirmed.
- Publish writes into the PIM master. It creates catalog rows with synthetic SKUs `listing:<id>` when nothing matches. Partly confirmed: backfilling title or image URLs on a row that is not pending resets its review state to pending.
- The database trigger that resets approval omits brand, placement, category, price, quantity and fitment rows. Confirmed.
- `pim-sources.ts` exists in the side copies `analysis_tmp/pim-main-workspace-fix`, `backend/.pim-main-check` and several `.claude/worktrees` copies, but not in the checkout. Partly confirmed (the worktree copies were missing from the first claim).
- There is no review queue table, no stored reason codes and no PIM audit history. Review state is one column and one overwritten JSON object. Confirmed.

### 9.5 Corrections to sections 3 to 8

- RT-PB-10 / RT-PIM-11: the draft and ready gap was real on the PartsBazar360 path and is now refused. The eBay publish path writes `published` and is not affected.
- RT-PIM-29: the line references were stale. A missing quantity is refused now, and zero is still sent.
- PB-W-19: the COD-refused route allows ADMIN and FULFILLMENT_OPERATOR, not ADMIN alone.
- PB-W-35: only the febi replacement script sets offers INACTIVE. The lemforder script rewrites titles and `partSource`, and deletes ProductMedia rows.
- RT-RCV-20: the receiver does read `itemSpecifics`. The doc drift is real, but the claim was overstated.
- RT-PB-19: the channel doc was stale, and the update in this change corrects it.

### 9.6 Unknowns that block the release decision

- `CHANNEL_DEMO_MODE` in production. It decides whether `publishInstance` and the eBay update are simulated (RT-PIM-03).
- The production values of `SKIP_OS_INDEX_ON_INGEST`, `SKIP_DELETE`, `PARTSBAZAR360_MIRROR_IMAGES` and `stock_channel_push`. Only variable names were read.
- Live counts: listings linked to two or more PartsBazar360 sellers, listing records with no stock count or no recognised condition (section 7), and browse documents that belong to suspended sellers.
- The PIM import of 103,469 rows against 123,617 products (G8).

### 9.7 Not done in this session

- No production or staging system was queried. The SSH details in the brief were not used.
- No browser run of the buyer journey, and no checkout or quote check.
- The SKU-page routes (RT-PB-01, RT-PB-02) are fixed in the OmniCore working tree, uncommitted. Outside demo mode, publish and End for a PartsBazar360 store go through `PartsBazar360Service` (OmniCore changelog, 2026-12-20). Demo mode still simulates both, and `CHANNEL_DEMO_MODE` defaults to on when unset, so the environment value must be checked.
