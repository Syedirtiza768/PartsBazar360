# api

**Last reviewed:** 2026-12-29

NestJS backend for the whole marketplace. Lives at `apps/api`.

## Stack

- NestJS (`@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express`)
- Prisma 7 + Postgres (`@prisma/client`, `@prisma/adapter-pg`)
- OpenSearch (`@opensearch-project/opensearch`) for search
- Redis + BullMQ for background jobs (`@nestjs/bullmq`, `bullmq`, `ioredis`)
- Shared types from [[../packages/catalog-contracts]]

The Compose Postgres service is given a 1 GiB `/dev/shm` allocation. The
default 64 MiB Docker mount is insufficient for concurrent Prisma/Postgres

## 2026-08-26 content and buyer-policy module

ContentModule provides the public GET /policy/shipping response and the
published-only blog endpoints GET /blog/posts and GET /blog/posts/:slug. Admin
users use GET/POST /admin/blog/posts, GET/PATCH/DELETE
/admin/blog/posts/:id to maintain BlogPost records. The BlogPost model and
migration keep title, unique slug, plain-text content, excerpt, optional cover
and SEO fields, draft/published status, and publication timestamps.

Shipping policy handling is data-driven: active SellerOffer.leadTimeDays values
are preferred, active seller fulfillment SLA hours are converted to working-day
values when offer data is absent, and the production three-working-day
statement is the safe fallback during schema/data transitions. The API response
also centralizes the 2:00 PM GST cutoff and carrier/coverage clauses consumed
by the buyer page.

queries and reports as `No space left on device` even when the host disk has
free capacity.

Run modes: `start:dev` (web process, watch), `start:worker` (background job worker — separate process, see `src/worker.js`).

## RealTrack publish endpoint (`realtrack-publish`)

RealTrack's "Publish to PartsBazar360" channel pushes listings here. Routes (public path is
`/api/integrations/realtrack/listings…`; nginx strips `/api`), all behind `RealtrackPushGuard`
(`Authorization: Bearer` or `x-api-key` = `REALTRACK_PUSH_API_KEY`, constant-time compare; **503 when
the variable is unset** — the feature is off, never open):

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/health?storeId=` | Key check; with `storeId`, also that a seller is mapped to it |
| POST | `/` | Upsert up to 20 listings `{ storeId, listings: [{ sourceListingId, listing, hints? }] }` → `202` with per-item `queued` / `rejected` |
| POST | `/end` | Take listings off sale `{ storeId, sourceListingIds[] }` (scoped to that seller) |
| GET | `/:storeId/:sourceListingId` | `queued` / `imported` / `rejected` (+`outcome`) / `failed` / `ended`, plus offer, part id and storefront URL once the SEO slug exists |

`storeId` must equal a `Seller.storeId`; anything else is a 404, so the shared key cannot write
into an unmapped seller. Structural problems are rejected up front, per item: no title, no price,
a currency other than USD (a missing currency is refused too), no whole-number
`quantityAvailable` (zero is valid; a missing count is never read as 1), a `listingStatus` other than
`active` or `ended`, or no `condition` on a listing that goes on sale. A listing that is ended or has
zero stock needs no condition, so a missing fact never keeps a sold part on sale. Business eligibility
is decided by the worker.

**Retired sellers** (`seed/retired-sellers.util.ts`, today Salvage): the endpoint rejects any listing that
would go on sale, and `processListing` returns `skipped_retired_seller` for one that arrives by pull or
replay. Sold-out and ended listings still pass, so parts keep coming off sale. Offers already live are
not touched by this rule. It does not cover admin listing edits, SalvageOS stock events or CLIs.

Flow: the API container cannot run `IngestionProcessor` (`RUN_INGESTION_WORKER=0`), so the endpoint
validates and enqueues a `push-listing` job on the `ingestion` queue. The worker
(`IngestionProcessor.processPushedListing`) runs the same `processListing` as the pull sync with
`id = push:<storeId>:<sourceListingId>`, records the outcome in Redis (`rtpush:status:<storeId>:<id>`,
7 days), and deactivates the offer if a re-push is no longer eligible (qty 0, ended, non-English…). A push with
no stock count is recorded as `skipped_unknown_stock`: it is never imported, and any offer it left
on sale is taken down. The pull sync still treats a missing quantity as in stock; only pushes refuse it.
A push also **replaces** the part's image list with the pushed gallery (the pull sync only adds), so re-hosted or removed photos do not linger. Unlike the bulk pull sync, a push also writes the legacy `canonical_parts` index immediately (the buyer's `/search/parts` reads it, and no bulk reindex follows a single push). Pushed offers are exempt from `tombstoneUnseenOffers`, and `hints.qualityTier/partSource/partType`
override the salvage-OEM defaults so a new aftermarket part is not stored as used. Pushed
`listing.price` is the seller base price; `PricingService.quote` applies the marketplace policy.

**Feed locks (`CanonicalPart.feedLockedFields`, 2026-11-18).** Pull and push ingestion
(`processListing`) and RealTrack Trading enrichment (`EnrichmentProcessor`) rewrite a part's
`title`, `brand`, `category`, `description` and `imageUrls` from the feed on every run. A part can
list any of those five names in `feedLockedFields` (`imageUrls` since 2026-12-05, set by admin
Listings photo edits). The feed writers spread `preserveFeedLockedFields(part)`
(`ingestion/feed-locks.util.ts`) last in their update, so locked columns keep their stored value.
A title lock also keeps `normalizedTitle`. Unknown names are ignored. Everything else
(price, stock, offers, weights, compatibility) still syncs; offer prices have their own lock,
`SellerOffer.priceLockedAt`. Staff paths (admin listings,
merchant uploads) do not read the locks. To let the feed own a field again, remove it from the
array. The repaired Superior Auto Parts listings are the first users of these locks (see
[[decisions]] 2026-11-18).

**Legacy browse document (`canonical_parts`).** `/search/parts` reads the legacy index.
`LegacyBrowseRefreshService` (`search/legacy-browse-refresh.service.ts`) rebuilds a part's document from
Postgres: on a push end (job `browse-refresh-parts`), on a seller's suspension or reactivation (job
`browse-refresh-seller`, rebuilt in batches of 200 parts; queued on every status write, so a retry after a failed queue queues it again), and on a merchant review (inline). The document
keeps only offers that are ACTIVE, sold by an ACTIVE seller and in stock (the sum of their stock rows, the total the cart checks), and it is removed when none is left.
`OpenSearchService.indexPart(part, { throwOnError })` and `removePart` raise failures when asked, so a job
retries. A seller import does not use that path. It writes each row through `writeLegacyIndex` (`merchant/uploads.service.ts`), with `requestOptions` (`IMPORT_INDEX_REQUEST_OPTIONS`: 10 s per request, no retries) and a 10 s deadline on the whole call (`withDeadline`), because the client's timeout does not cover a response body that stalls. The write sits under a per-run `IndexBreaker` (`search/import-index-breaker.ts`). After five index outages in a row, the rest of that run skips the legacy write, except one probe a minute. A failed or skipped write never fails the row; it is logged and counted in the job's `report.indexWrites`. `reindex-legacy` with `REASON=SELLER_UPLOAD` rebuilds every part a seller upload has written, the missed ones included, so that run can be large; it keeps the client defaults, so it is not bounded. A part whose compatibility is a title-parsed vehicle (an object, not rows) is indexed with no compatibility and no fitments; its make still feeds the make facet (PB-D-24). The four operator scripts that write the legacy index (`reindex-legacy`,
`reconcile-active-listings`, `reconcile-realtrack-reports`, `cleanup-ebay-feed`) rebuild each part the same way,
one part at a time, and list the parts that failed. Price changes made by the merchant inventory edit, reprice-from-file and the operator's seller-wide reprice queue a
rebuild. Known gap: a price pulled from eBay reaches the document with the bulk rebuild that follows each
sync-all-us run, because pulled listings skip the per-listing
write while `SKIP_OS_INDEX_ON_INGEST=1`.

Stock is part of the rule. Every stock change queues the same rebuild, once its transaction has committed: a SalvageOS `inventory.updated` event (a failed queue fails the event, so its replay queues the parts again); a checkout commit or cash-on-delivery confirmation, and a restock by a cash-on-delivery refusal or cancellation or by an admin cancellation of a card-paid order (`restockOrder`; the card path leaves the items of a seller order that SalvageOS accepted, whose job is SENT, to SalvageOS, and skips orders created before 2026-08-07 13:47:44 +05:00), where a failed queue is logged and the order still stands; and a pulled or pushed listing that is no longer importable, whose existing offer's stock is set to zero (`zeroStockForListing`). During a bulk sync a pulled listing queues nothing, and the bulk rebuild that follows reads the stock. `scripts/reindex-active-from-db.mjs` applies the same rule and reports the offers it left out. Known gaps: after a failed queue, a checkout or restock leaves the document stale until the part is next rebuilt; a seller order cancelled on its own returns no stock until the whole order is cancelled; the cash-on-delivery restock runs only when the cancel moves a processing seller order, so an order whose seller orders were all cancelled first gets none; the refund runs before the cancellation transaction, so a failed transaction leaves a refunded order that is still open until a retry; two cancels that overlap can both call the provider refund; the admin refund route (`refundOrder`) sets REFUNDED without restocking; settlement does not check the order status, so a card payment that succeeds after its order was cancelled while pending can still take stock; reprice-from-file queues a rebuild for every part with a file price, not only the parts whose price changed, so a re-run after a failed queue completes.

Limits: Express' 100 kB JSON body (RealTrack trims its payload to 90 kB), batch ≤ 20 (RealTrack
sends one per request). Client-side guide: RealTrack repo `docs/integrations/partsbazar360-publish.md`.
Set `REALTRACK_PUSH_API_KEY` on the `api` service only; the worker never needs it.

## Purchase tracking payload

`GET /checkout/orders/:orderId` includes `ecommerce: null` until both the
parent order is `PAID` and its payment intent is `SUCCEEDED`. Once both are
true, the API builds the purchase payload from the immutable order snapshot:
the public order number (UUID fallback), charge currency and total, every
order item's canonical part identity/unit price/quantity, and seller-order
shipping totals. Tax is derived from the charged total after item subtotal,
coupon discount, and shipping because tax is not currently stored as a
separate order column.

## 2026-12-25 category placement by title

On 2026-12-25, 62,471 of 106,671 live parts sat outside the category pages: the group was
empty (45,333) or "General" (17,138). Three causes, all read from production that day:

- the import set `category` by substring guess from ten words and never set
  `categoryGroup` ("Trim" contains "rim", so a pillar trim was filed under Wheels; "motor"
  made a window motor an Engine part);
- the PIM's own category does not arrive: the pushed listing carries `categoryName` and
  `categoryId` empty for about nine in ten of the staged rows behind those parts (37,390 of
  39,778 checked), and the names that do arrive do
  not match the PIM's (id 33571 arrives as "Shock Absorbers");
- vendor feeds carry supplier words ("Suspension and Steering") the storefront has no
  page for.

`@repo/catalog-contracts` now reads the part out of the title (`category-placement.ts`,
table in `category-rules.ts`): whole words, the longest name wins, a general name ("trim
cover") loses to any specific one, text after "with" or "for" is read only when nothing
before it names a part, and a title that names nothing is not placed. Category names are
the storefront's existing ones. Measured on that day's titles: 51,452 of the 62,471 placed
(82%); on 6,367 parts that already had a specific category, 97.5% matched and 96% landed
in the same group.

Where it runs:

- **Import.** `categoryForImport` (in `ingestion/listing-parser.util.ts`) is used by the
  RealTrack pull and push and by the spreadsheet upload: a feed category the storefront
  already uses is kept with its group; otherwise the title decides; otherwise the old
  value with no group. `categoryUpdateForImport` protects an existing part: a part already
  in a real group, or whose category staff locked, keeps both columns. Before this, every
  re-import overwrote `category` with the keyword guess.
- **Backfill.** `scripts/place-uncategorised.mjs` (library and test beside it) places live
  parts whose group is empty, "General" or "Other". It always writes its plan as CSV first
  (old and new values, the undo record), changes nothing without `CONFIRM=1`, repeats the
  "still unplaced" condition in each update, and queues each changed part in `SearchOutbox`.
  `SKIP_LOCKED=1` leaves category-locked parts (68,928 parts carry that lock). **It has not
  been run.**
- **Weight class.** `resolvePartClassKey` falls back from a specific category to its
  group's class ("Brake Pads" to the Brakes class). Without this a placed part with no
  title keyword would drop to the generic class. Parts that already had a specific
  category gain the same fallback, so their estimated weight can change where the part
  has no stored weight.
- **Pricing.** `PricingService.quote` can match an assignment by category. Production had
  no pricing policies or assignments on 2026-12-25, so placement changes no price today; a
  future category assignment must name the stored category.

## 2026-12-25 trade desk

`modules/trade`, three additive tables (migration `20261225130000_trade_desk`).

- **Trade account** (`TradeAccount`, one per user): `GET /trade/account`, `POST /trade/account`
  (JWT, `BUYER`). Status `PENDING`, `APPROVED` or `REJECTED`. Changing an approved account's
  company name, licence or tax number sends it back to `PENDING`; changing the city does not.
  A new or re-opened application emails the admin inbox.
- **Staff:** `GET /trade/admin/accounts?status=`, `POST /trade/admin/accounts/:id/decision
  { status, note }` (JWT, `ADMIN`).
- **Quotes** (`Quote`, `QuoteLine`): `GET /trade/quotes`, `POST /trade/quotes`,
  `GET /trade/quotes/:id`, `DELETE /trade/quotes/:id`. Up to 50 lines. Each line is matched
  here, five at a time, by the rule the form shows: the first browse result, unless the
  search loosened the words or failed. The listing id, its title and the first in-stock
  offer's price are kept as a record of that day. Nothing reserves stock or holds a price.

Approval changes no price, and there are no trade prices, quantity breaks or credit terms.

## 2026-12-25 part alerts

`modules/alerts`: `GET /alerts`, `POST /alerts { query }`, `DELETE /alerts/:id` (JWT, role
`BUYER`). An alert is a search the buyer wants to hear about: a part number, or a name and a
car. One per buyer and search (compared without case or extra spaces), twenty per buyer, 3 to
120 characters. Table `PartAlert` (migration `20261225120000_part_alert`, additive).

`PartAlertsRunner` runs in the worker and is **off unless `PART_ALERTS_ENABLED=true`**. Every
five minutes (`PART_ALERTS_TICK_MS`) it takes up to 25 alerts not looked at in the last half
hour and runs each as a normal browse query, newest first. A listing counts only if it was
created after the alert (or after its last message), has an offer in stock, and matched the
search as typed: a result the search had to loosen is ignored, and so is a failed search. The
buyer gets one message per alert per day and three in all, then the alert is removed. It goes
by email (`EmailService.sendPartAlert`) when the account has a real address, otherwise by text
(`SmsGlobalService.sendPartAlertSms`) to its number. Staff accounts are never written to.

With the switch off, buyers can set and remove alerts and nothing is sent.

Sign-in by code also now finds a checkout customer whose number was stored without its "+"
("971501234567", "00971501234567") and rewrites it to the proved form. A local form
("0501234567") names no country and is never linked.

## 2026-12-25 sign-in by mobile number and code

`POST /auth/phone/request { phone }` texts a six-digit code and answers
`{ challengeId, maskedPhone, expiresInSeconds, resendAfterSeconds }`. It says nothing about
whether the number has an account and creates no account. `POST /auth/phone/verify
{ challengeId, code }` answers the same `{ user, accessToken }` as the password login.
Service: `auth/phone-sign-in.service.ts`; table `SignInChallenge` (migration
`20261225110000_phone_sign_in`).

- Limits match the checkout code: 5 minutes to use it, 45 seconds between sends, 5 sends per
  number and 20 per network address in 15 minutes, 5 wrong tries. Only a hash of the code is
  stored; the address and device are stored hashed.
- **No bypass.** `CHECKOUT_OTP_BYPASS` does not apply here. If the text cannot be sent the
  answer is 503 and nobody is signed in.
- The account opened is the buyer account carrying the number, else the one linked to the
  number's checkout `Customer`, else a new one linked to it. That link is what makes guest
  orders appear (`listCustomerOrders` reads by `customerId`).
- **Buyers only.** A staff or seller account carrying the number is refused.
- **`User.phoneProvenAt`** records that the number was proved by a matched code. The migration
  fills it for accounts whose customer has a checkout with an `otp_verified` event. An account
  made while the checkout code was switched off has it null; the first sign-in by code retires
  that account's password (`passwordHash = null`), because whoever set it never showed they
  hold the number.
- `CheckoutIdentityService.createAccount` no longer sets a password on an account that already
  exists unless that checkout matched a code. With the code switched off it answers
  `accountExists` and changes nothing.

Needs the SMS provider working in the environment. The older `sendPhoneOtp` / `verifyPhoneOtp`
methods on `AuthService` are still unrouted and should not be wired up: they create an account
at send time and keep the code in clear.

## 2026-12-25 what a buyer account remembers

`modules/garage` now serves both lists a signed-in buyer keeps (JWT, role `BUYER`):

- `GET /garage`, `POST /garage`, `PATCH /garage/:id` (rename), `DELETE /garage/:id`. Saving a
  vehicle the account already holds returns that entry, so two devices with the same car leave
  one row. Responses carry the make, model and generation names.
- `GET /saved-parts`, `PUT /saved-parts/:partId`, `DELETE /saved-parts/:partId` and
  `POST /saved-parts/merge` (`{ partIds }`, up to 200). Each answers the account's whole list
  as `{ partId, savedAt }`, newest first. Ids that are not parts are skipped; saving twice or
  merging the same list again changes nothing.

New table `SavedPart` (migration `20261225100000_saved_part`, additive): one row per buyer
and part, removed with the buyer or the part. The API keeps ids only; the storefront reads
each part's live record, so a saved part that has sold shows as sold.

## 2026-12-25 buyer browse: the "recommended" order

`GET /search/parts?sort=recommended` is the order of a category, brand or vehicle page when
the buyer has chosen none (`BrowseSort` in `search/opensearch.service.ts`): listings with a
photo, then newest. When every chosen category is a wear or service category
(`isServiceCategory` in `@repo/catalog-contracts`, for example Brake Pads, Oil Filters,
Struts & Shocks) and no condition filter is set, parts with a new offer come first, by a
nested script sort on `offers.condition`. Used listings stay in the list and in the count.
With a search term, vehicle scope or brand scope it means Best match. `newest`, `price_asc`
and `price_desc` are unchanged.

The shared SEO helpers changed with it: `primaryPartNumber` ignores a number field that holds
a word ("USED"), and `scoreRelated` no longer accepts a shared category alone. Slugs are
assigned once (`ensureSlug`), so existing page addresses do not change.

## 2026-12-12 storefront search index v4: builder and rebuild job (code only)

Slice B3 of the search plan. Nothing here is deployed, no index exists yet, and nothing a buyer
sees changes. Background: the storefront route reads `canonical_parts`, which has four writers
with four document shapes (see the plan, sections 8.2 and 8.10).

- `search/index/storefront-index.schema.ts`: mapping of `canonical_parts_v4`. Strict. Every
  field the route reads keeps its name, type and analyser (still `text` with a `keyword`
  sub-field), so the same compiled query runs on either index. New fields nothing reads yet:
  `searchNumbers` (with a prefix sub-field), `offers.priceAed`, `minPriceAed`,
  `vehicleModels`, `vehicleModelYears`, `fitmentsListed`, `fitmentsConfirmed`, `partTypeKey`,
  `side`, `positions`, `brandKind`, `title.stem`, `updatedAt`, `indexedAt`. Not mapped:
  descriptions, raw number rows, the raw compatibility JSON, seller SKUs.
- `search/index/storefront-document.builder.ts`: `buildStorefrontDocument(part, context)`, a
  pure function. `fitments` is "a fitment row at level A or B with confidence 0.8 or more, any
  source" (the vehicle filter, not a fit claim); `fitmentsListed` is the subset from a
  catalogue or compatibility list; `fitmentsConfirmed` is the subset from an approved exact-fit
  source and is empty today. Numbers come from the part's own columns plus number rows; seller
  SKU rows are never indexed; placeholder numbers are dropped by `identifier-sanitize.util.ts`.
  Model and year keys use `vehicleKey` and the picker's `generationYears`, so the index agrees
  with what the search reads and the picker shows. A compatibility-list model is indexed only
  when the vehicle tables hold it for that make.
- `search/index/storefront-part.loader.ts`: the one loader (`findMany` only) for the bulk job
  and the single-part write.
- `search/index/storefront-rebuild.ts` and `src/rebuild-storefront-index.cli.ts`
  (`npm run rebuild:storefront-index`): full build, `--since` catch-up, `--dry-run`. Writes to
  `canonical_parts_v4` only (`writableIndex()` refuses any other name), never moves an alias,
  never deletes an index, and opens PostgreSQL with `default_transaction_read_only=on`. It does
  not load the Nest app. Run it as a standalone container; the command is in the CLI's header.
- `search/index/storefront-indexer.service.ts`: shadow writer. With
  `STOREFRONT_INDEX_SHADOW_WRITE=1` the search outbox also writes each part's v4 document. It
  never fails the outbox row and never creates the index. Off by default.
- `buyerVisibleOffers` (staff index builder) gained a `keepUnpriced` option; its default
  behaviour is unchanged.
- `part-type-classifier.ts` no longer reads the spelling groups `light`, `aluminum` and `center`
  as part types. This applies to the staff index's part-type facet as well.
- A read-only dry run on 2026-12-12 built all 106,671 documents from production rows with no
  failures; figures are in the plan, section 7.
- `GET /v1/search`, the keyed RealTrack route and `canonical_parts_v3` are untouched: RealTrack's
  staff search uses them.

## 2026-12-12 buyer search: product brand read from the query

`browsePartsReadingQuery` (`search/reading-browse.util.ts`, renamed from
`browsePartsReadingVehicle` / `vehicle-browse.util.ts`) now also calls `readBrandQuery`
(`search/query/brand-reading.util.ts`) on what the vehicle reading left, or on the whole search
when no vehicle was read.

- Brands come from the reviewed list in `search/query/product-brands.ts` (name, typed forms,
  listed spellings, `notInTitle`). The catalogue's brand field is not used as the list: it holds
  makes, placeholders and part names. Vehicle makes are not on it; they are the vehicle.
- `browseParts` gained `brandScope: { filter, boosts? }`, applied like `vehicleScope` to the
  results and to every facet, the brand facet included. The filter is "the brand field or the
  title names the brand" (`match_phrase` on `brand` and `title`).
- The response may carry `brandReading: { typed, text, part, label, brands, words,
  preferredWords?, wider? }`. `text` is the search without the brand (vehicle words kept),
  `part` is the part alone. With both readings, `vehicleReading.text` keeps the brand words.
- Not read when a `brand` filter is already chosen, when `synonyms=off`, or when the search
  contains a part number. A brand typed alone with nothing listed under it is searched as words.
- A search read entirely into a scope (`q` empty after reading) is ordered as Best match:
  preferences, photo, then newest.
- The "without filters" count in a no-match answer now keeps the vehicle and brand scopes.
- Rules and reasons: `docs/decisions.md`, 2026-12-12.

## 2026-12-11 buyer search: vehicle read from the query

`GET /search/parts` goes through `browsePartsReadingQuery` (`search/reading-browse.util.ts`;
called `browsePartsReadingVehicle` in `vehicle-browse.util.ts` until 2026-12-12), which calls
`readVehicleQuery`
(`search/query/vehicle-reading.util.ts`) and then `browseParts` with two new options:
`vehicleScope` (a filter that also scopes every facet, plus score-only `boosts`) and
`relaxOnNoMatch`. The response may carry `vehicleReading: { typed, text, label, make, model?,
chassis?, year?, words, yearIsPreference, wider? }`.

- Vehicle names come from `VehicleService.getSearchLexicon()`, built from the picker's
  catalogue (`VehicleCatalog.lexiconInput()`). `SearchController` looks the service up through
  `ModuleRef` because `VehicleModule` already imports `SearchModule`. If the lookup or the
  catalogue is unavailable the search runs as typed.
- `CHASSIS_CODES` entries gained optional `model` and `years`; the vocabulary gained GCC models
  (Sunny, Tiida, Yukon and others) and the codes W213, Y62 and J200.
- Count-only requests are read the same way, so a count matches the page it previews.
- Rules and reasons: `docs/decisions.md`, 2026-12-11.

## 2026-12-10 buyer search: partial part numbers

When a part-number-only query on `GET /search/parts` matches nothing, the response may carry
`numberSuggestions: [{ number, total }]`: up to five listed numbers that start with the typed
one (`startsWithPattern` and `partialNumberForms` in `search/browse-identifiers.util.ts`), each
with the total a search for it returns under the same filters. Two extra count-only requests,
only in that case.

## 2026-12-10 buyer search: price filter

`GET /search/parts` takes `priceCurrency` (a code in `FX_TO_AED`, default `AED`) alongside
`minPrice` and `maxPrice`. The range is converted for each offer currency by
`offerPriceRangeQuery` (`search/offer-price.util.ts`) and applied to results, facets and the
price sort; `sanitizeSearchItems` takes the same `priceCurrency` so card offers respect it.
`priceCurrency` is part of the result cache key only when a range is set.

## 2026-12-10 buyer search: price sort

`sort=price_asc` and `sort=price_desc` on `GET /search/parts` order by the cheapest offer that
passes the active offer filters, converted to AED with `FX_TO_AED` (`OFFER_PRICE_IN_AED_SCRIPT` in
`opensearch.service.ts`, a nested `_script` sort). The top-level `minPrice` field is no longer
used for sorting: it has no currency. `minPrice` / `maxPrice` filters still compare the bare
number (see `docs/decisions.md`, 2026-12-10).

## 2026-12-10 buyer search: synonyms

`GET /search/parts` also matches listings that name a part differently. The vocabulary is
`SYNONYM_GROUPS` in `search/query/automotive-vocabulary.ts`; the query-side reading of it is
`search/browse-synonyms.util.ts` (longest phrase first, one-way words, run-together spellings).

- The typed query is unchanged; a `synonym` clause is added to it (phrase match on `title` and
  `category`, every other word still required, half weight).
- Response field `synonyms: [{ term, also: [...] }]` lists what was also searched. Absent when
  nothing was expanded.
- `?synonyms=off` switches it off. A query that is only part numbers is never expanded.
- To add a pair, add a group to `SYNONYM_GROUPS`. If one of the words means several things on
  its own, add it to `ONE_WAY_TERMS` in the util.

## 2026-12-10 buyer search: no-match handling

`GET /search/parts` no longer pads an empty result with loosely related parts. When a
descriptive query matches nothing, the response carries `relaxation`:

| Field | Meaning |
|---|---|
| `applied` | Present when results are shown for an adjusted query: `{ kind: "spelling" \| "dropped", query, corrections?, dropped? }`. `relaxed` is true only in this case |
| `unknownTerms` | Words of the query no buyer-visible listing mentions |
| `alternatives` | Up to three shorter searches with results: `{ query, dropped, total }`, counted under the current filters |
| `withoutVehicle`, `withoutFilters` | Matches for the typed query once the vehicle, or every filter, is removed (only when one is active) |

`searchFailed: true` marks a search that errored; such a response is not cached. Rules and
thresholds are in `browse-relaxation.util.ts`; reasons in `docs/decisions.md` (2026-12-10).

## 2026-12-10 vehicle picker catalogue

`modules/vehicle` now serves the picker from an in-memory catalogue (`vehicle-catalog.util.ts`)
built from the search index, not from fitment rows in Postgres. `VehicleModule` imports
`SearchModule` for `OpenSearchService.vehicleConfigPartCounts()`.

| Route | Returns |
|---|---|
| `GET /vehicles/makes` | Makes that have at least one configuration with parts, duplicate spellings merged |
| `GET /vehicles/makes/:makeId/models` | Models of the make group, duplicate spellings merged |
| `GET /vehicles/models/:modelId/years` | `[{ value, label }]`, newest first; `undated` when a generation has no years |
| `GET /vehicles/models/:modelId/years/:year/configurations` | Configurations whose generation covers the year, with `generationName`, `startYear`, `endYear` and `partCount`, most parts first |
| `GET /vehicles/models/:modelId/generations`, `GET /vehicles/generations/:id/configurations` | The older steps, still table-backed, kept for browsers on the previous bundle |

The catalogue is built on the first picker request (not at start-up, because the worker and CLI
tools load the module too), cached 10 minutes and served stale during a refresh. If the index is
unreachable the make and model routes fall back to the vehicle tables and the year routes are
derived from generation rows. Reasons are in `docs/decisions.md` (2026-12-10).

## 2026-12-10 buyer search: one browse query

`GET /search/parts` now runs every request through `OpenSearchService.browseParts`.

- `vehicleConfigId` is a filter (`term` on `fitments`), combined with every other filter. The
  response is the normal browse envelope, with facets, in vehicle mode too.
- `condition` (comma list of `NEW`, `USED`, `REMANUFACTURED`, `REFURBISHED`) filters the nested
  offer, together with price and source tag, so all three constrain the same offer. Cards are
  priced from the matching offers (`sanitizeSearchItems` takes `conditions`).
- `facets.conditions` counts parts with at least one offer in that condition.
- Facets are computed under a `global` aggregation so a facet's own selection does not remove its
  other options.
- Identifiers: `browse-identifiers.util.ts` reads part numbers out of the query, whatever the
  separators, prefixes ("OEM", "part no") or surrounding words, and treats a comma-separated list
  as several numbers. The response carries `partNumbers` (normalised) and `identifierQuery`
  (the query was numbers only; it is not relaxed, so an unknown number returns zero).
- `partNumberVariants` also offers the `A`-prefixed form of a bare ten-digit number.

Live index facts behind this are in `docs/decisions.md` (2026-12-10).

## 2026-10-09 buyer safety projections

Buyer-facing search responses are allowlisted in
`modules/search/buyer-visible-offers.util.ts`. PDP, enrichment, cart, order and
public support receipt routes project only fields needed by the buyer; private
seller relations remain available inside checkout, settlement and staff
operations. Public fitment responses use a controlled evidence category and
never return raw source/reason strings. Only A/B evidence at the confidence
threshold from an approved exact-application source may be described as
confirmed; title/MVL identity matches stay advisory.

`POST /cart/:cartId/items` accepts an optional canonical
`vehicleConfigId`. PDP adds pass the selected garage configuration; an explicit
null records no-vehicle intent. The same offer stays on separate cart lines
when intended for different vehicles, and stock availability is checked
against the combined quantity across those lines. Existing lines can change
intent through `PATCH /cart/:cartId/items/:itemId/vehicle`; checkout still
computes and enforces the authoritative per-line decision.

Shipping quotes return an unavailable reason with no payable amount or ETA for
unsupported destinations. Explicit special-handling flags require review, and
checkout re-evaluates both shipping and freight eligibility before reservation
and on payment retry. International quotes extend the EMX rate sheet's 2 kg
slope linearly for heavier parcels, so they get a freight cost rather than a
quote (see [[../decisions]], 2026-11-18). UAE parcels above the
25 kg flat tier add AED 3 per started kg and show no delivery time, so no weight
needs a quote. Above 2 kg, Saudi Arabia, Kuwait, Qatar, Bahrain and Oman pay the lower of
the extended EMX price and the shipping-policy price (`gulf-rate-sheet.ts`). Rate, dangerous-goods, origin, packaging, quote expiry and
unknown-restriction profiles still require operations-owned policy and data.
The legacy search writer now indexes manufacturer/OE identifiers in its
normalized exact-number field; existing documents require a controlled
reindex before that change affects search.

## 2026-10-09 per-line checkout review

`POST /checkout/:cartId/validate` creates a ten-minute, one-use server review
bound to the cart, checkout session, item revisions, intended vehicle, exact
fitment evidence, stock, delivery quote, address, currency, provider, coupon,
and policy version. Buyer responses expose only the decision and an opaque
fingerprint. `POST /checkout/:cartId` ignores client fitment claims, compares
the review fingerprint with a fresh server evaluation, requires an exact set of
acknowledgments for unresolved lines, and rejects explicit conflicts or
unavailable shipping before stock reservation or provider-session creation.

Each cart line stores its intended `VehicleConfiguration` and purchase intent;
changing the active garage vehicle does not rewrite other lines. Order, seller
shipment, order-line, and payment-attempt records retain the internal decision
and quote snapshots. Decline retries and resumes of unpaid hosted sessions
re-check cart identity, address, current fitment, shipping, item prices and the
stored payable total before exposing a payment URL. Checkout drafts retain only
bounded UUID acknowledgment IDs and a SHA-256 fingerprint; these values are
never authorization and must match a newly validated review.

The additive migration is `20261009170000_add_per_line_checkout_validation`.
It has been schema-validated locally but not applied to any database. High-
value used-assembly risk thresholds, quote/rate expiry and operational shipping
profiles still require approval from the responsible data and fulfillment
owners.

Order creation starts checkout but does not send an order notification. The
notification service suppresses legacy `ORDER_CREATED` events, while the
existing `PAYMENT_STATUS_CHANGED` event with `PAID` sends the buyer confirmation
and operations update after the payment transition succeeds. Payment-failure
and later fulfillment notifications remain separate lifecycle events.

## Modules (`src/modules/*`)

- `admin-listings` — admin-only listing search/edit/create and listing photo upload; see "Admin listing management" below
- `auth` — authentication (see [[../decisions]] re: email vs SMS OTP)
- `cart`
- `catalog-import` — bulk catalog import pipeline
- `checkout`
- `discount-coupon` — admin-only coupon CRUD and audit logging
- `email`
- `enrichment` — data enrichment (brand mapping, item specifics, etc. — ties into [[../packages/scraper-engine]] and root-level enrich/import scripts)
- `garage` — buyer's saved vehicles ("garage")
- `ingestion`
- `integration`
- `inventory`
- `listing-pipeline`
- `merchant`
- `operations`
- `order`
- `pricing`
- `realtrack-publish` — inbound `/integrations/realtrack/listings` endpoint RealTrack publishes into (queues to the ingestion worker); see "RealTrack publish endpoint" above
- `private-image-proxy` — buyer listing photos under the approved private S3 folders are served by the internal image-proxy service; see [[private-image-proxy]]
- `realtrack-bridge` — admin-only selection, pricing preview, and transfer of PartsBazar offers into the existing RealTrack listing API
- `search` — see [[../SEARCH_OVERHAUL_AUDIT_AND_PLAN]], [[../SEARCH_PHASE1_AUDIT]], [[../SEARCH_PHASE2_RESULTS]]
- `seed` — marketplace seeding, see [[../SEEDING_AND_IMPORTS]]
- `sms` — SMSGlobal REST API (see [[../decisions]])
- `vehicle`

The `sms` module records bounded, redacted provider diagnostics when an
SMSGlobal send fails, including the HTTP status and safe response details.

## Seller file prices

A file upload and `POST` reprice set listing price = file price x `VENDOR_PRICE_MULTIPLIER`, in decimal
arithmetic, rounded once (`pricing/vendor-price.util.ts`). It applies to every seller's file. The value is
set only in the server environment, because this repository is public. Without it, uploads and reprice
answer 503 and change nothing. A row with no usable price gets no invented price.

## Coupon checkout

Checkout exposes `POST /checkout/:cartId/coupon` for buyer-side code validation and preview, then revalidates the entered code during final order creation. Discounts apply to the item subtotal only, not shipping; the applied code and discount are snapshotted on `Order` and `SellerOrder` while seller payout fields remain unchanged. The marketplace seed upserts the active 20% codes `PBAUG26` and `PBSEP26`.

The admin console manages the same `DiscountCoupon` rows through the
admin-only `GET/POST /admin/coupons` and `PATCH /admin/coupons/:id` endpoints.
Codes are normalized to uppercase, percentage discounts are constrained to
0.01–100, and optional start/end dates must form a valid window. Admin writes
are recorded as `COUPON_CREATED` or `COUPON_UPDATED` audit events. Coupons are
deactivated rather than deleted so order history remains intact.

## Admin listing management

`admin-listings` backs the admin console's Listings page. All routes are
`ADMIN`-only except the public photo read:

- `GET /admin/listings` — paged offer search (title, MPN, SKU, offer or part
  ID; seller and status filters).
- `PATCH /admin/listings/:offerId` — buyer price, `shippingCost` override,
  `priceLocked` and status. A price edit keeps seller cost/proceeds and
  recomputes `marketplaceFee`. It also sets `SellerOffer.priceLockedAt`
  (unless the body sends `priceLocked: false`); `priceLocked: false` on its
  own hands pricing back to the feed. `imageUrls` replaces the part's whole
  gallery in display order (≤1000). URLs already on the part pass as stored;
  added ones must match `LISTING_IMAGE_URL_RE` (an uploaded photo or https).
  A gallery edit adds `imageUrls` to `CanonicalPart.feedLockedFields` unless
  `imagesLocked: false` is sent; `imagesLocked` alone toggles that lock. The
  gallery belongs to the part, so every offer of the part shows it (the list
  response carries `part.listingCount`).
- `POST /admin/listings` — creates a `CanonicalPart` (with a `BRAND_MPN` part
  number, slug and `READY` classification), a `SellerOffer`
  (`sourceKey` `ADMIN_MANUAL:<uuid>`) and one `Inventory` row on the seller's
  first warehouse.
- `POST /admin/listings/images` — multipart `files` (≤8 × 8 MB, JPEG/PNG/WebP
  checked by magic bytes). Files are written to
  `$ENRICHMENT_MEDIA_DIR/listing-uploads/<uuid>.<ext>` on the persistent
  `enrichment_media` volume and returned as `/api/listing-images/<file>`,
  which `GET /listing-images/:file` serves with immutable caching.

Every write records `LISTING_CREATED` / `LISTING_UPDATED` audit events and
re-syncs search (outbox + live index) and the buyer cache.

### Staff price lock

`SellerOffer.priceLockedAt` (migration `20261205120000_add_offer_price_lock`)
marks a price staff set by hand. While it is set, these automated writers leave
`price`, `sellerBasePrice`, `marketplaceFee`, `sellerProceeds`, the pricing
policy fields, `pricedAt` and `currency` alone:

- RealTrack pull/push ingestion (`IngestionProcessor.processListing` spreads
  `feedOfferPriceFields(offer, quote, currency)` from `feed-locks.util.ts`).
  The rest of the offer, including stock and `status: 'ACTIVE'`, still syncs.
- `PricingService.repriceSeller` (operations pricing-policy apply).
- `UploadsService.repriceFromFilePrices`.

Deliberate single-offer edits (admin Listings, merchant
`PricingService.repriceOffer` with an explicit price) still write through.

### Per-listing shipping override

`SellerOffer.shippingCost` (AED, per unit) is optional. `null` keeps the
weight/destination quote; `0` is free shipping. `ShippingService` quotes the
remaining lines of a seller shipment normally and adds the fixed charges, so
mixed shipments work. The destination must still be supported (UAE or an EMX
rate-sheet country) and restricted items still go to specialist review. The
PDP estimate (`GET /search/parts/:id/shipping-quote`) uses the lowest-priced
active offer's override.

## Admin Stripe Payment Links

`POST /admin/payment-links` accepts `ADMIN` and `PAYMENT_LINKS_ADMIN` and creates a fixed-price
Stripe Payment Link from the submitted description, amount, and AED/USD
currency (Stripe's published minimums are 2.00 AED and 0.50 USD; settlement
conversion can require more). The API creates the Stripe Product and Price,
then caps the link at one completed checkout session. An optional reference is
copied into Stripe metadata. The generated link, amount, currency, reference,
and acting admin are recorded in `AuditEvent` as
`STRIPE_PAYMENT_LINK_CREATED`.

`PAYMENT_LINKS_ADMIN` is a scoped staff role that can use only the Payment Links
page and endpoint. `npm run seed:payment-links-admin` grants it to an existing
account only after its email is verified and a password is set. The command
does not reset credentials, refuses to replace another scoped staff role, and
records the grant in `AuditEvent`.

These are standalone payments: the Stripe webhook checkout flow only updates a
marketplace order when its internal payment-intent metadata is present, so a
manual link payment does not create, fulfill, or mark an `Order` paid. Reconcile
these payments in Stripe unless a separate order-linked payment flow is added.

## Orders, fulfillment, and confirmations

Cash on delivery (`paymentProvider: cod`, UAE and AED only, off by default,
switched and capped from admin via `PaymentSettingsService` and the
`AppSetting` table, the home for future runtime switches) commits the
order at checkout through the same `commitConfirmedOrder` step a paid webhook
uses, then leaves it `PENDING_PAYMENT` until staff record the collection.
`GET /checkout/payment-options` tells the storefront whether to offer it.
Details and the admin settle endpoints are in [[CHECKOUT_GUEST_FIRST]].

The parent `Order.status` is the payment lifecycle (`PENDING_PAYMENT`,
`PAID`, `PAYMENT_FAILED`, `CANCELLED`, `REFUNDED`). Delivery is tracked
independently on each `SellerOrder`, because one checkout may contain
shipments from several sellers. Admin/fulfillment staff update a seller
shipment through `PATCH /operations/seller-orders/:sellerOrderId/fulfillment`;
the API validates the next allowed transition, writes an audit event for
status changes, and uses a compare-and-update guard so stale admin screens
cannot overwrite a newer status.
That logic lives in `SellerOrderFulfillmentService` (order module), which the
SalvageOS event processor also uses, so SalvageOS status events follow the same
transitions, audit trail and buyer notifications. See
[[SALVAGEOS_FULFILMENT_DESIGN]] for the webhook receiver and event processing.
Staff endpoints for it are under `/operations/salvageos` (`ADMIN`, `FULFILLMENT_OPERATOR`):
`GET summary`, `GET order-jobs?view=attention|all`, `POST order-jobs/:id/retry`,
`GET events?status=FAILED`, `POST events/:id/retry`. Retries are audited.
`Inventory.quantitySource` (`FEED` by default, `SALVAGEOS` once a SalvageOS
`inventory.updated` event sets the row) decides who owns a stock count: the RealTrack
feed does not overwrite a `SALVAGEOS` row.

After the payment provider confirms success, checkout sends the order
confirmation to both the verified customer email (SendGrid) and phone
(SMSGlobal) when those channels are available. It resolves contacts from the
guest-first `Customer` identity as well as the legacy linked `User`, so a
guest checkout is not skipped. Notification delivery is best-effort and does
not roll back a paid order; payment-claim idempotency prevents webhook races
from sending duplicate confirmations.

`OrderNotificationService` fans out payment and later order lifecycle events:
payment success/failure/retry, cancellation, refund, seller shipment/delivery
status, and tracking-detail changes. It ignores legacy `ORDER_CREATED` events,
so creating an unpaid order sends no buyer or operations notification. The
existing `PAYMENT_STATUS_CHANGED` event with `PAID` sends the confirmation
after payment succeeds. Later events are sent by SMSGlobal and SendGrid when a
channel is available and are copied to `info@partsbazar360.com`.
`SellerOrder.trackingUrl` is validated as an HTTP(S) URL and included in
customer/admin messages. Database writes complete before notification delivery;
provider failures are logged independently and do not roll back the order
mutation.

`OrderNotificationService` also fans out the full order lifecycle: creation,
payment success/failure/retry, cancellation, refund, seller shipment/delivery
status, and tracking-detail changes. Each event is sent to the customer by
SMSGlobal and SendGrid when a channel is available and is always copied to
`info@partsbazar360.com`. `SellerOrder.trackingUrl` is validated as an HTTP(S)
URL and included in customer/admin messages. Database writes complete before
notification delivery; provider failures are logged independently and do not
roll back the order mutation.

New orders also receive a public `orderNumber` such as `PB1110`. The number
is allocated from a singleton Postgres counter inside the same transaction as
the parent order, so concurrent checkouts cannot collide and failed/idempotent
replays do not consume a number. The numeric suffix is unpadded and may grow
beyond four digits. The existing UUID `Order.id` remains the internal,
payment-provider, callback, route, and legacy-order identifier; historical
orders are not backfilled and continue to fall back to that UUID in displays.

## Guest-first checkout

Checkout identity is separate from account authentication. Customer owns the
checkout phone identity and order history; normal verification stores a strict
E.164 phone and a User password account is optional. Short-lived CheckoutSession
tokens authorize one transaction without exposing account data. OTP challenges
are hashed, rate limited, attempt limited, and consumed once. For temporary
operations, CHECKOUT_OTP_BYPASS=1 disables only the guest checkout OTP
challenge, accepts any non-empty phone-like value, and records its
format-normalized value without country or length validation; it defaults to 0.
Customer resolution, cart/session checks, and order idempotency remain active. A
checkout token is still issued silently and protects post-order access.
Order creation is idempotent and payment retries create `PaymentAttempt` audit
rows on the same order. See [[../CHECKOUT_GUEST_FIRST]].

The hidden payment-verification part is a deliberate checkout-only exception:
`PAYMENT_TEST_PART_ID` contributes zero chargeable shipping weight, so its
shipping quote is free. If it is combined with normal items from the same
seller, only those normal items contribute to the seller shipment quote.

_(This list is mechanically generated from the folder structure — module responsibilities beyond the name are TODO. Fill in as you touch each one.)_

## Seed / import / enrichment CLIs

A large surface of one-off `npm run` scripts lives here for populating data from external sources: `seed:realtrack-dynatrade`, `seed:salvagea`, `seed:blackline`, `enrich:febest`, `enrich:dxb`, `import:mvl`, `backfill:compat-mvl`, `enrich:itemspecifics`, `cleanup:ebay-feed`, `export:salvage`. See `apps/api/package.json` for the full, current list — supplier integrations churn, so treat that file as the source of truth over this note.

`scripts/tavily-image-superior-listings.mjs` is a conservative production utility
for active `Superior Auto Parts` offers whose canonical part has no image. It
uses Tavily image-enabled search, requires exact brand + MPN evidence in both
the image metadata and a source result, rejects known placeholders and vehicle
photos, validates the image URL, then writes `CanonicalPart.imageUrls` and
`ProductMedia` without replacing an existing image. Use `--limit` for a pilot
and `--after` as a UUID cursor for resumable batches; pass the API key only as
the runtime `TAVILY_API_KEY` environment variable.

`scripts/enhance-superior-imaged-luna.mjs` is the GPT-5.6 Luna quality pass for
all active Superior products. It validates the current primary image when one
exists, sends the image plus catalog evidence to OpenRouter, and publishes only
high-confidence identity matches with no contradictions. Existing image URLs are
never replaced; no-image rows can receive factual SEO content but remain noindex
until the image gate passes. The worker persists an `_seo` evidence block inside
`itemSpecifics`, strips an MPN duplicated in the OE array, and writes sectioned
SKU-specific descriptions only from supplied evidence; it does not invent fitment,
OE references, dimensions, or axle/set language. Review rows are reported without
catalog writes. Run bounded windows and preserve the backup/report paths.

`scripts/rectify-febi-images-luna.mjs` is the evidence-first repair worker for
active listing images. It can target a brand or a deduplicated `IDS_PATH` of
candidate parts (used for Superior proposals that were not fully approved),
reviews every distinct URL from both `imageUrls` and `ProductMedia` in parallel,
and sends current catalog metadata, offer metadata, and compatibility evidence
with each image. It removes only a high-confidence Luna mismatch or unusable
image, leaves REVIEW results untouched, writes a JSONL backup/report, and
enqueues changed parts through `SearchOutbox` so buyer search is refreshed.
Run a small `DRY_RUN=1` pilot before the live pass; use bounded `WORKERS` and
keep the backup/report files with the operational record.

### Image URL safety

The API rejects legacy `/api/search/parts/:id/catalog-image/:index` values at
both search-index and PDP response boundaries. Those paths were written by an
older Parts Finder import, but no serving route exists for them. Production
repair must replace them with validated absolute URLs already present in
`ProductMedia`; the filter remains in place so stale search documents cannot
reintroduce a dead image as the primary card image.

`scripts/apply-superior-official-recovery.mjs` is the write-side of the
no-image official-brand recovery pass. The connected You.com lookup layer must
first return an official manufacturer page, an exact brand + manufacturer-part-
number match in that page, and an image URL extracted from that same page. The
script rechecks the official hostname, exact part number, image-page linkage, and
direct image content type before asking Luna to create the PDP update. It writes
only an approved exact match, stores the source and match evidence in
`itemSpecifics._official`, updates `_seo` to the official recovery source, and
adds the validated image to `ProductMedia`; unmatched, ambiguous, missing-image,
or unsupported-brand rows are skipped and reported. For no-image rows, an exact
official image is accepted as the image match when the URL is valid and tied to
the exact official page; stale catalog claims are corrected when the official
evidence resolves them, while unresolved contradictions still route to review.
Set `OFFICIAL_WORKERS` to a bounded value for concurrent Luna/database workers;
each worker uses its own database client and the row-level image/identity gates
remain unchanged. The feed remains deliberately separate from the API
container so lookup evidence can be reviewed and replayed without exposing
provider credentials to application code.

`scripts/mvl-oe-recovery-job.mjs` is the resumable server-side worker for
vehicle compatibility recovery. `--init` creates a durable Postgres job and
queues active Superior Auto Parts canonical parts that still have OE/MPN input;
`--status JOB_ID` reports processed counts, attached MVL rows, heartbeat, rate,
and ETA; `--export` and `--ingest` provide a feed boundary for the connected
You.com lookup layer; and `--run --no-research` validates ingested applications
against exact `MvlVehicle` make/model/year rows before writing fitments and
evidence transactionally. When `YDC_API_KEY` is configured in the production
worker, as it is for the current production job, `--run` performs the Research
API calls directly. If the key is unavailable, the server job remains queued
while task-side You.com results are ingested. Claims
use `FOR UPDATE SKIP LOCKED`, so bounded parallel workers can process the same
job safely and retries survive container replacement.

`modules/vehicle/vehicle-config-identity.util.ts` (`resolveVehicleConfiguration`)
is the single get-or-create path for `VehicleConfiguration` rows (QA-03,
2026-08-20). Identity is the generation plus case-insensitive, NULL/''-normalized
display fields (trim, engine, transmission, drivetrain, fuel); `market` and
`epid` are provenance only. It replaces the three old findFirst-then-create
sites (merchant uploads, ingestion processor, MVL fitment service) that raced
under parallel workers and produced buyer-indistinguishable duplicate configs
with fitments split across the twins. The
`VehicleConfiguration_display_identity_key` expression index makes a lost
create race raise P2002, which the resolver converts into returning the
winner's row; `scripts/dedupe-vehicle-configs.mjs` (dry-run default, `APPLY=1`)
collapses pre-existing duplicate groups before the migration can be applied.
Run order on the server: dedupe script → `prisma migrate deploy` → API/worker
deploy.

`scripts/run-superior-official-recovery-job.mjs` is the resumable server-side
coordinator for this pass. It selects the next active no-image rows by UUID
cursor, sends one batched discovery query to You.com's MCP `you-search` with
livecrawl enabled, validates exact first-party pages and MPN-tied images, then
hands only the accepted evidence to the write-side Luna script. It stores
`status.json`, `events.ndjson`, and the current feed under
`OFFICIAL_JOB_STATE_DIR` (the production worker's persistent enrichment volume),
uses a lock to prevent duplicate runs, and resumes safely after interruption.
Run it in the worker container with `OFFICIAL_JOB_WORKERS=4` and
`OFFICIAL_YOU_WORKERS=4`; set `YDC_API_KEY` in the server `.env` for paid MCP
limits, otherwise it uses You.com's keyless free MCP profile and records that
mode in the status file. No reseller page or image is accepted as a substitute.

## Consumers

`scripts/repair-mpn-dedup-merges.mjs` repairs the historical brand-blind MPN
merge batch. It is dry-run by default; `APPLY=1` applies only redirects with a
structured identity blocker and no ambiguous offer mapping. It restores offers
using upload candidate IDs or unique seller-title evidence, moves brand-scoped
part numbers where evidence exists, writes `REPAIR_MPN_DEDUP` audit events, and
queues source and target parts for search indexing. Review the generated report
before applying it in production.
All four frontend apps ([[buyer-marketplace]], [[seller-portal]], [[admin-portal]], [[workshop-portal]]) call this API.

## Internal search for Omni Core (2026-10-26)

`src/modules/search/internal/` serves Omni Core's Parts Search portal (`/parts-search` in
Omni Core). Machine-to-machine only:

| Route (nginx adds `/api`) | Returns |
|---|---|
| `GET /integrations/realtrack/search` | Same params and envelope as `GET /v1/search` (`SearchQueryDto`, `SearchV1Service`), plus per result `internalOffers` (≤ 25) and `internalOfferCount`, and `meta.audience = "internal"` |
| `GET /integrations/realtrack/search/parts/:id` | Part fields, every offer (`internalOffers`) and up to 100 `SourceRecord`s (no `rawPayload`), plus `publicUrl`; since 2026-10-27 also `crossReferences`, structured `fitments` / `fitmentCount`, `itemSpecifics`, `genuineOem` (see "Cross-reference sources") |
| `GET /integrations/realtrack/search/health` | `{ ok: true }` when the key is accepted |

- Guard: `RealtrackSearchGuard` — `REALTRACK_SEARCH_API_KEY` as `Authorization: Bearer` or `x-api-key`, constant-time compare. Unset key ⇒ 503 (off, never open). Deliberately separate from `REALTRACK_PUSH_API_KEY`. Responses are `Cache-Control: private, no-store`.
- Ranking, interpretation and facets come from the unchanged v1 path, so internal and public results always agree on *which* parts match. Offers are then reloaded from Postgres (`SellerOffer` + `Seller` + `Inventory`/`Warehouse`), any status, each flagged `buyerVisible` (same checks as `isBuyerVisibleIndexedOffer`) and `outrankedBySuperior` (same rule as `applySuperiorPriority`), sorted live-first then by price. Fields: seller name/store id/status, offer status, price, `sellerBasePrice`, currency, condition, source tag and key, seller SKU/title, external offer id, lead time, summed and per-warehouse stock, `updatedAt`.
- Part detail reads Postgres directly, so a part whose offers all ended still resolves (public `/search/parts/:id` 404s with "has no active offers").
- Tests: `internal/internal-search.spec.ts`.
- Observed on production 2026-10-26 while building this: the public `/search/parts/:id` response includes `sellerBasePrice`, `marketplaceFee`, `sellerProceeds`, `sourceKey` and `sellerSku` on offers, and the public v1 search still returns `seller`/`sourceTag` facets. If those should be staff-only, the internal endpoint is now the place for them and the public responses can be trimmed.

### Options search — every sellable option (2026-10-27)

`GET /integrations/realtrack/search/options` (same guard) answers "what can we sell for this request" for staff. Code: `src/modules/search/internal/options/`.

- **Params:** `q`; vehicle as `vehicleConfigId`, or `makeId`/`modelId`/`year`, or `make`/`model`/`year`, plus optional `engineLitres` (VIN decode or picker). A year/make/model typed in `q` is used when no vehicle is passed. `drop=number,make,model,year,side,position` ignores parts of the interpretation. `includeUnavailable`, and `page`/`pageSize` for text queries.
- **Number queries** (`86401-12020`, `86401 12020`, `A 221 820 02 64`, partial `86401`). Candidates come from the index (`searchNumbers`) *and* Postgres, because the index drifts: `CatalogPartNumber.normalizedNumber` and the `pb_part_numbers()` GIN index (see "Cross-reference sources" below; until that migration exists the service falls back to whole-value MPN / `oeNumbers` matching). Each part is classified by how it carries the number (`number-graph.ts`):
  - **exact:** MPN / BRAND_MPN / OEM;
  - **superseded;**
  - **oem_equivalent:** an OEM part listing it among its OE numbers;
  - **aftermarket_equivalent:** an aftermarket part declaring it replaces it;
  - **possible:** one hop further through an unverified number, or the same digits on another make.

  Further hops go only through verified references; *verified* superseded chains are followed to depth 10. Seller-declared superseded numbers (listing item specifics) count as "superseded" only one hop from an exact match; reached any other way they are "possible", and they are never chained (2026-10-27: chaining them made `BP4K-56-453B` return 99 "superseded" parts in 49 s). VIN-shaped numbers (17 characters, seen stored as an MPN) are never expanded through. Numbers under 5 characters, numbers without digits and seller SKUs are never expanded through. A part whose makes conflict with the context is excluded from the equivalents (`summary.excludedOtherMake`). The context is the query or vehicle make, or else the clear majority of the exact matches, compared by manufacturer family (`makeFamilies`: GM, VAG, Toyota/Lexus, Hyundai/Kia, …), because `VehicleMake.manufacturerGroup` is empty. Equivalents whose part carries no make data stay, but are flagged "vehicle make not documented — verify". Every item carries a `match.trail` of ready-to-render steps.
- **Text queries** use the unchanged v1 ranking (`SearchV1Service`) for candidates, keep its facets and pagination, and are grouped by fitment verdict when a vehicle is known. Titles that do not name the part asked for (the parser's part terms and synonyms, e.g. headlight / headlamp / head light) go to a collapsed `related` group, so a fender never outranks a headlight for "left headlight 2018 Audi Q5".
- **Availability** is decided from `SellerOffer` + `Inventory` rows at query time (`availability.ts`): `in_stock` (active, priced offer from an active seller with quantity), `can_source` (active offer, no stock, lead time) or `not_available`. Not-available items are counted but hidden unless `includeUnavailable`.
- **Fitment verdicts** (`fitment-verdict.ts`) depend on the *kind* of evidence, not the letter grade:
  - **Strong evidence:** Febest catalogue, eBay compatibility table (`EBAY_MVL`), catalogue imports (e.g. `LEMFORDER_FCPEURO_MVL`), manual/VIN/OEM.
  - **Medium evidence:** title-derived `TITLE_MVL`, back-filled `MVL_MATCH`, other `TITLE_PARSE`, and grade C/D.
  - **The rules:** `fits` needs strong evidence and either the selected engine or every engine of that model year (engines compared in litres parsed from free-text configuration strings). `likely` covers medium evidence or an unknown engine. A missing row is `unverified`, never `does_not_fit`; the latter is used for explicit conflicts such as the wrong side.
- **Sorting** within a group (deterministic): verdict, availability, (text: relevance), best condition, lowest price, id.
- **Response:** `summary.sentence` (e.g. "12 options: 4 in stock that fit your 2018 Audi Q5, …"), `didYouMean` (fuzzy on `searchNumbers`) when a number matches nothing, and per item `numbers` (normalized) so Omni Core can merge its own warehouse stock.
- **Tests:** `options-rules.spec.ts` (rules) and `portal-options.service.spec.ts` (expansion against a mocked catalogue: separator forms, other-make exclusion, unverified hop, ended offers).

### Cross-reference sources (2026-10-27, second pass)

Every place a part's numbers and fitment live is now read, by role:

| Source | Roles | Notes |
|---|---|---|
| `manufacturerPartNumber` | MPN (identity) | |
| `CatalogPartNumber` | BRAND_MPN, OEM, OEM_CROSS_REFERENCE, INTERCHANGE, SUPERSEDED | Today: 60.7k BRAND_MPN (seller spreadsheets), 4.8k OEM_CROSS_REFERENCE (Febest). |
| `itemSpecifics` (listing aspects) | BRAND_MPN, OE, INTERCHANGE, SUPERSEDED | Keys in `ITEM_SPECIFIC_NUMBER_KEYS`, incl. de/fr/it/es variants (`oE/OEMTeilenummer`, `numeropartesostituito`, …). ~20k parts carry interchange numbers and ~19k superseded numbers. `partOutID`, `referenceNumber` (a quantity) and `vINNumber` are deliberately ignored. "Genuine OEM: Yes" / "OEM: Ja" marks the part genuine. |
| `oeNumbers` | OE | Comma/semicolon/newline lists are split. Importers copied most item specifics here, which lost the role, so role-tagged refs are read first and win (`strongestRef`). |
| `compatibility` (JSON list) + `Fitment` rows | vehicles | Both feed the make context and the "Fits: …" summary (`mergeCompatRows`); only list rows count as "appears in the compatibility list". 1.6M `Fitment` rows cover ~190k parts, many with no list. |

- **Lookup:** migration `20261027120000_part_numbers_lookup` adds `pb_part_numbers(mpn, oeNumbers, itemSpecifics)` (immutable SQL: split + normalize, ≥ 3 chars with a digit) and a GIN index on it. Measured on production: it makes 21,312 part-number pairs on 9,268 parts reachable that whole-value matching missed (numbers inside comma-joined `oeNumbers` entries, and numbers only in item specifics); a full scan instead takes ~5.5 s. **Keep the SQL key list in sync with `ITEM_SPECIFIC_NUMBER_KEYS`** — `options-rules.spec.ts` fails if they differ.
- **Part detail** (`GET /integrations/realtrack/search/parts/:id`) now also returns `crossReferences` (`[{number, normalized, role, source, verified}]`, one per number, strongest role), `fitments` (structured rows: make, model, generation, years, trim, engine, evidence level, verification, source; strongest evidence first, ≤ 1000) with `fitmentCount`, `itemSpecifics` and `genuineOem`.
- **Building the index on a live database:** create it `CONCURRENTLY` by hand first (the function body is in the migration), then let `migrate deploy` run. Its `IF NOT EXISTS` makes it a no-op. Building it inside the migration transaction blocks writes to `CanonicalPart` for ~30 s.

### Production rollout (2026-10-27)

**How it was deployed:** the server checkout (`/home/ubuntu/PartsBazar360`, branch `agent/realtrack-bridge-deploy-2026-08-17` plus uncommitted local changes, including the untracked `realtrack-publish` module) is what the live image is built from. So the options search was **not** deployed with `update.sh` (`git pull` + rebuild everything). Instead:
- `git diff 93a6290..cea9dbc -- apps/api/src/modules/search` was applied to that working tree (patches in `/home/ubuntu/pb-search-options-20261027*.patch`).
- `REALTRACK_SEARCH_API_KEY` was added to `docker-compose.yml` (api service) and `.env`.
- Only `api` was rebuilt and recreated, then nginx was reloaded.

**Images:** `partsbazar360-api:latest` = `11a96fd28c4c`. Rollback tags: `partsbazar360-api:search-options-20261027-r1` (first options build), `partsbazar360-api:rollback-pre-search-options-20261027` (before any of this). Backups: `/home/ubuntu/docker-compose.yml.pre-search-options-20261027`, `/home/ubuntu/.env.pb360.pre-search-options-20261027`.

**Cross-reference pass (2026-10-27, main 894393a + 0aaaa5b):**
- **Index:** `pb_part_numbers()` and `"CanonicalPart_part_numbers_gin"` were created by hand with `CREATE INDEX CONCURRENTLY` (45 s, 14 MB, lookup 0.17 ms). Script: `/home/ubuntu/pb-xref-index-20261027.sql`.
- **Migration record:** production runs `SCHEMA_MODE=skip`, so `20261027120000_part_numbers_lookup` was recorded with `prisma migrate resolve --applied`.
- **Patches:** `/home/ubuntu/pb-xref-20261027.patch` and `…-r2.patch` (search module + migration only) were applied to the server tree, and only `api` was rebuilt and recreated, then nginx was reloaded.
- **Images:** `partsbazar360-api:latest` = `728b5f918f12`. Rollback: `partsbazar360-api:rollback-pre-xref-20261027` (`65b3987018fc`, the image running before). The first build (`xref-20261027-r1`, `70d77bbaa02a`) chained seller-declared superseded numbers (`BP4K-56-453B`: 99 "superseded" parts, 49 s) and was replaced within minutes by the r2 fix (212 ms, 2 real superseded parts).
- **Checks on production:**
  - `5N1419502B` is superseded by `5N1419502M` (11 options).
  - `13501711` gives 20 exact plus the Febest equivalent.
  - `3815A195` gives 5 in stock.
  - The part detail returns `crossReferences`, `fitments` and `itemSpecifics`.
- **The index is independent of the image.** Rolling back the image leaves the index harmless; the old code doesn't use it.

**Acceptance on production data:**
- The three separator forms of `86401-12020` return identical results.
- `13501711` returns 20 exact parts plus a Febest aftermarket equivalent.
- `3815A195` for a 2010 Mitsubishi Montero gives "2 in stock that fit".
- "front left headlight 2018 Audi Q5": right-side parts go to `does_not_fit`, non-headlights to `related`.
- The four `86401-12020` offers that the index still shows are `INACTIVE` in Postgres, and are reported as not available.
- `8640112029` gives `didYouMean` 8640112020.
- **Timings (warm):** number queries 50–310 ms; text + vehicle 430–630 ms.

## Report-driven RealTrack reconciliation

`reconcile-realtrack-reports.cli.ts` reconciles operator-supplied eBay
active-listings CSVs with the store-scoped RealTrack mirror and PartsBazar
offers. CSV rows are matched by store plus SKU, title, current price, and
available quantity when those fields are present; this avoids importing
unrelated same-SKU variants. The configured report scopes are:

| Scope | Seller | RealTrack store | Report environment variable | Offer source tag |
| --- | --- | --- | --- | --- |
| `BLK` | Blackline Auto Parts | `d16199c4-55b5-429e-ad27-892bed94e00d` | `BLACKLINE_FILE` | `BLK` |
| `SAL` | Salvage Auto Parts | `1ee76e27-7da8-4429-9cc7-0ee8be42c880` (was SalvageA `3b84b063-…` before 2026-11-13) | `SALVAGE_FILE` | `SAL` |
| `STX` | Superior Auto Parts | `c6e35671-50d4-4920-a5f7-8dc870a157c7` | `SUPERIOR_FILE` | `STX` |

The job is dry-run by default. `CONFIRM=1` is required to import missing or
reactivated listings and mark stale scoped offers `INACTIVE`; offers are never
deleted, preserving order and audit history. The supplied CSVs render eBay
item numbers in scientific notation, so this workflow uses the authoritative
RealTrack store boundary and report SKU fallback rather than trusting
truncated item IDs. Deactivation is blocked unless the report is non-empty,
every row has a SKU, the complete store scan succeeds, and at least one source
listing matches. Offers still keyed by a push (ids starting `push:`) are never
marked `INACTIVE` here, because the push path owns them. A pushed offer that
RealTrack stops publishing without calling the end endpoint stays `ACTIVE`, and
this script does not clean it up. A pull sync can re-key a pushed offer to its
raw id (audit PB-D-16), after which this script can switch it off. Both reconcile scripts (`reconcile-realtrack-reports.cli.ts` and `reconcile-active-listings.cli.ts`) import `apps/api/src/cli-no-workers.ts` first, so no queue consumer or outbox drain starts during a dry run.

CSV reports are filtered at the file boundary using the `Listing site` column;
only `US`/`EBAY_US` rows are admitted. Snapshot rows are independently
restricted to `EBAY_MOTORS_US`. Apply runs use bounded parallel ingestion
(`RECONCILE_IMPORT_CONCURRENCY`, default 4 and capped at 8) while retaining
the normal description, item-specifics, image URL, inventory, pricing, and
compatibility/fitment processing path.
During this bulk path, sibling-image aggregation is skipped because each
source listing already supplies its complete image URL array; the canonical
part still receives those source URLs and no image binaries are copied.

RealTrack authentication has a bounded timeout and retry backoff so a
transient gateway or network failure does not turn a complete reconciliation
into a false empty-source result. When the API is unavailable, an operator may
set REALTRACK_SNAPSHOT_DIR to a mounted directory containing sal.jsonl,
blk.jsonl, and stx.jsonl. These snapshots are produced by a read-only
store-scoped database join against the report SKUs; they are complete only
when the source query finishes, and the same deactivation guard applies.

The importer stores and deduplicates image URLs only. It does not download or
upload image binaries, so RealTrack and PartsBazar can continue referencing the
same shared S3 objects without redundant copies. Long runs belong in the
dedicated worker/background container and should be started through the
repository deployment workflow.

**Current US listing-sync configuration (reviewed 2026-11-06, status 2026-11-13):**

- 2026-11-13 status: `mhn.realtrackapp.com` no longer resolves, so production listing sync was failing with `Authentication error: fetch failed`. On `app.omnicoreholding.com` the existing read-only feed account gets **401** at `/auth/login`. Provision working feed credentials as `REALTRACK_API_EMAIL` / `REALTRACK_API_PASSWORD` in the server `.env` **before** deploying this configuration; Compose no longer carries a credential fallback.

- The isolated repair release targets https://app.omnicoreholding.com/api through REALTRACK_API_URL and REALTRACK_BRIDGE_API_URL. Production runtime provisioning and per-store verification are still pending.
- Supply REALTRACK_API_EMAIL and REALTRACK_API_PASSWORD through the protected server .env for the read-only listing feed; keep credential values out of Compose and source control.
- The marketplace sync map is limited to Blackline US (`d16199c4-55b5-429e-ad27-892bed94e00d`) and Salvage US (`1ee76e27-7da8-4429-9cc7-0ee8be42c880`). The former SalvageA ID from the July baseline is superseded.
- The bridge falls back to the read-only feed account when no `REALTRACK_BRIDGE_EMAIL` / `REALTRACK_BRIDGE_PASSWORD` override is configured. Bridge writes and optional eBay publishing still require a separately authorized account with `listings.create` and `ebay.publish`.
- Verify one read-only feed page for each current store before any full marketplace sync. The full sync can change offer visibility for listings missing from the feed.
- **Listing currency (2026-12-10):** eBay Motors US listings can be priced in GBP, EUR, AUD or CAD, and the feed reports this in `listing.currency`. The pull path (`IngestionProcessor.processListing`) converts the price to USD with `listingPriceUsd` (`listing-eligibility.util.ts`) before pricing the offer. The rates are the `FX_TO_AED` table in `checkout/currency.util.ts`. A listing priced in a currency with no rate is skipped and its offer deactivated, so the price is never guessed. `RawStagingListing` keeps the listing's own price and currency. The push path still accepts USD only.

## RealTrack listing bridge

`realtrack-bridge` exposes `GET /admin/realtrack-bridge/offers` plus admin-only
`POST /admin/realtrack-bridge/preview` and `/transfer` routes. The admin portal
uses these routes from `/realtrack-bridge` to select active seller offers and
review the calculated price before writing to RealTrack. The offers list is
pageable with `page` and `limit` and accepts `search`, `brand`, `sourceTag`,
`sellerId`, `status`, `sourceCurrency`, `targetCurrency`, and
`includeOutOfStock`; the admin UI surfaces these filters.

The bridge uses `SellerOffer.sellerBasePrice` as cost, falling back to
`SellerOffer.price` when no base cost is stored. Each offer's actual currency
is converted to USD before applying the inclusive bands: 5–15 → 38.00,
16–21 → 45.99, 22–25 → 49.99, and above 25 → cost × 2; converted costs below
5 USD are skipped. USD output is enforced at the API boundary. Rates use the
configured `REALTRACK_BRIDGE_FX_RATES` map when present, otherwise the
ExchangeRate-API open-access USD table, cached in-process. Missing rates are
skipped safely as `currency_conversion_unavailable`. The source-currency UI
field is an optional list filter, not a conversion requirement.

The bridge loads the complete canonical image gallery, stored item details,
stored compatibility JSON, and every relational fitment row with vehicle
configuration details. The RealTrack listing-create contract accepts the full
gallery (`imageUrls`, mirrored to `itemPhotoUrl`) and raw `fitmentData` /
`fitmentRows`; the listing write also upserts the matching
`catalog_products` row, which is the canonical source used by eBay publishing.
When eBay publishing is enabled, raw PartsBazar fitment rows are additionally
normalized to RealTrack's accepted `compatibility.compatibleProducts` shape and
sent through `publish-batch`.
Transfer defaults to dry-run at the API boundary;
the UI sends an explicit live transfer only after selection. A filtered
transfer can set `selectAll: true` with `maxItems` up to 5,000, so it resolves
the complete server-side result rather than only the visible page. Live
transfers are queued on BullMQ and processed by the dedicated worker at one
remote write at a time; the RealTrack client spaces requests and retries 429
responses using `Retry-After` and exponential backoff. Optional eBay
publishing delegates to RealTrack's existing `channels/ebay/publish-batch`
route and requires store IDs plus a RealTrack account with the relevant write
permissions. `GET /admin/realtrack-bridge/transfer/:jobId` reports progress and
the completed transfer result.

The bridge uses `REALTRACK_BRIDGE_*` credentials when supplied, otherwise it
reuses the existing `REALTRACK_API_EMAIL` / `REALTRACK_API_PASSWORD` values.
Those credentials must have `listings.create` for transfer and `ebay.publish`
for optional eBay publishing; a reader-only account will receive a permission
error. Credentials remain environment-only and are never placed in source
control.

## Open questions / TODO

- Document the auth flow end to end (session model, roles per portal).
- Document how `listing-pipeline` and `ingestion` relate (pipeline stages?).

## 2026-12-29 write-route authorization

Every POST route under `/seo/*` and `/listing-pipeline/*` requires an `ADMIN`
bearer token (`JwtAuthGuard` + `RolesGuard`); their GET routes stay public.
There is no global guard, so a new write route must declare its own.
Covered by `src/modules/auth/write-route-auth.spec.ts`.

## SEO module (`src/modules/seo/`)

Owns the SEO _lifecycle_ — the [[../SEO_ARCHITECTURE|engine]] itself lives in
[[../packages/catalog-contracts]].

- `SeoSlugService` — assigns a canonical slug once per part and then freezes it;
  `regenerateSlug` retires the old slug to `CanonicalPartSlug` so an old URL
  301s in one hop; `resolve()` maps a current slug, a retired slug, or a legacy
  UUID to a part plus a redirect instruction.
- Sold-out parts (2026-12-24): `partPageOffers()` in `search/buyer-visible-offers.util.ts` decides which
  offers a part page shows. `GET /search/parts/:id` is a 404 when nothing is in stock, unless `soldOut=1`,
  which returns the offers with `inStock: false`. `INDEXABLE_PART_SQL` applies the same stock rule, so
  sitemaps and taxonomy counts leave sold-out parts out.
- `SeoCatalogService` — sitemap chunks (cached windowed chunk boundaries, so
  chunk N is one bounded keyset read rather than N queries) and taxonomy
  aggregation with index-eligibility. Cold-cache callers share one in-flight
  aggregate, and expired entries use stale-while-revalidate; this prevents a
  crawler burst from running duplicate full-catalog scans and starving the
  vehicle picker of database connections.
- The API worker and standalone `seo-backfill` CLI set `SEO_CACHE_PRIME=0`.
  Only the request-serving API primes the SEO cache; otherwise each process
  would independently scan the fitment graph at startup.
- `VehicleService.getMakes()` reads the small make table directly so the
  vehicle picker can open without a cold full-fitment scan. Model, generation,
  and configuration results still require search-grade fitments.
- `SeoHealthService` — per-listing validation, counters, duplicate detection.
- `SeoController` — `/seo/*` (resolve, sitemap feeds, taxonomy, health,
  overrides, regenerate-slug, cache invalidate, config).

**The load-bearing wiring:** `SearchIndexerService.indexPart` calls
`ensureSlug()` before indexing. Every write path already reaches the indexer via
`SearchOutbox`, so a part cannot become buyer-visible without a canonical URL —
and a _future_ import path inherits that without knowing SEO exists. This is why
`SearchModule` imports `SeoModule`.

Backfill for the existing catalog: `npm run seo:backfill` (run as a standalone
container, not `docker exec`).

### Operational CLIs

| Script                 | Purpose                                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------------- |
| `seo:backfill`         | Assign canonical slugs to parts that lack one; prints an SEO health report.                 |
| `backfill:has-image`   | Populate the indexed `hasImage` projection so browse can float imaged listings first.       |
| `grade:browse-rank`    | Grade cover photos and set the "Recommended" order. `--site <url>` reads new covers.        |
| `payment:test-product` | Create/refresh the hidden 1 AED payment-verification item (`--deactivate` to take it down). |

The same job marks listings with no usable photo, which an admin switch can hide (see [[decisions]], 2026-12-27).

"Recommended" is ordered by `coverGrade`, then `browseSlot` (sources take turns). Both depend
on the whole catalogue, so `grade:browse-rank` writes them and `indexPart` carries them over
while the cover photo is unchanged. Run it with `--site` after release and daily: an
ungraded listing sorts after the graded ones. It reads pictures itself (`cover-look.util.ts`),
with no outside model. See [[decisions]].

Two lessons these cost, both worth remembering for any future job of this shape:

- **Bulk OpenSearch writes must be async tasks.** The client's default request
  timeout is 30s. A synchronous `_update_by_query` over ~100k documents closes
  the socket mid-run and reports _no error_ — the first run left 6,037 of
  107,543 documents populated and looked like it had succeeded. Submit with
  `wait_for_completion: false` and poll the task.
- **Nest CLIs must exit explicitly.** `app.close()` does not tear down the
  BullMQ/Redis connections an application context opens, so the process hangs
  after its work is done and a job container never exits.

And, as elsewhere: run long jobs as a standalone `docker run` container, not
`docker compose exec` — an exec session dies when the container is recreated.

## Lemforder controlled production import

The approved Lemforder production path is intentionally separate from the
ordinary generic MVL backfill. The enrichment-workbench builds a deduplicated
payload from the FCPEuro Luna evidence and application compatibility sidecar;
`apply-lemforder-production-replacement.mjs` validates the exact active
Superior scope, writes a rollback snapshot, replaces canonical/offer content
and media transactionally, and queues `SearchOutbox` entries.

`backfill-lemforder-compat-from-mvl.mjs` stages application and FCPEuro vehicle
text against `MvlVehicle`, deduplicates at market/year/make/model granularity,
bulk-upserts the vehicle hierarchy and verified `Fitment`/`FitmentEvidence`
rows, and marks only matched parts `MVL_VERIFIED`. It is dry-run by default;
`--apply` is required. `backfill-lemforder-url-compatibility.mjs` is the
narrow fallback for verified FCPEuro vehicle text that has no MVL match. It
writes `FCPEURO_URL_DECLARED` compatibility for source traceability, never creates
an unverified year/configuration fitment, and also requires `--apply`.

The 2026-08-15 run updated 1,430 canonical parts and 1,431 active offers, created
95,799 MVL-backed `Fitment` rows across 910 parts, and added 15 confirmed
FCPEuro product-title/application compatibility rows across four parts. Final
production verification is 938 `CONFIRMED`, 492 with source enrichment still pending, 495 empty
compatibility arrays, zero prohibited fitment-warning titles, and 934 parts with
relational `Fitment` rows. The targeted 499-request FCPEuro gap refresh cost
$0.15614822; four product URLs were verified and the remaining requests were
blocked or returned 404/429, so no compatibility was invented from an MPN alone.
The gap-refresh and prior MVL rollback backups remain in the enrichment-workbench
temporary area. The `SearchOutbox` indexer and `/v1/search` use the `parts_search` alias
(`canonical_parts_v3`). The buyer's `/search/parts` (`OpenSearchService`) still reads the
legacy `canonical_parts` index. So a bulk database repair needs both an outbox UPSERT per part
and an upsert-only `scripts/reindex-active-from-db.mjs` run (`SKIP_DELETE=1`, standalone
container). Without the second step, buyer search keeps serving the old text (seen 2026-11-18).

The live buyer marketplace no longer renders the `unknown` fitment badge, so the
warning pill is removed altogether; compatibility tables remain
available as the evidence view. The schema-compatible reindex worker processed all
1,430 active Lemforder parts through `parts_search` with eight parallel workers,
400-row batches, and zero OpenSearch failures after refresh.

## RealTrack server-side migration bundles

`migration:realtrack` exports a filtered, self-contained migration bundle from
the source database. The exporter reuses the bridge's ACTIVE-offer eligibility,
available-inventory check, USD conversion, tiered pricing, image mapping, and
fitment-row mapping. It does not call the RealTrack HTTP API.

The destination-side runner is deliberately separate from the API route. It
boots the RealTrack application context and calls the same `ListingsService`
create transaction used by the listing business rules, so catalog-product
upserts, image galleries, fitment JSON, revisions, and database triggers remain
consistent while the HTTP throttler is bypassed. Bundles are capped at 5,000,
validated for the USD pricing rule, and imported idempotently by target SKU with
an audit mapping table. The runner is dry-run by default; `--commit` is required
to write listings.

The live FEBI repair also uses `backend/src/scripts/realtrack-media-backfill.cli.ts`.
It resolves source article-page URLs to actual image files, mirrors those files
through `StorageService.mirrorRemoteImages()` into the configured S3 bucket,
updates both `catalog_products.image_urls` and listing `itemPhotoUrl`, and queues
the normal responsive variants. The catalog detail UI renders `fitmentRows` with
`fitmentData` fallback in both the full-page detail and inventory modal; a
partial source response is never allowed to replace a product gallery. The
frontend nginx image-proxy location uses `^~` so its S3-backed `.jpg`/`.png`
requests are not captured by the generic static-file regex and returned as 404.

## 2026-08-15 active-catalog reindex and facet mapping

The active-catalog rebuild deletes and recreates `canonical_parts` with text fields carrying the
`.keyword` subfields consumed by browse/facet queries (`category`, `categoryGroup`, `partType`,
`makes`, `conditions`, and `sourceTags`). It reads only canonical parts with an ACTIVE offer from
an ACTIVE seller, indexes bounded batches with `WORKERS`/`REINDEX_WORKERS` (capped at 16), refreshes
once, and compares the final OpenSearch count to the Postgres eligible count.

## Advertising delivery

A consent record is referenced by an HTTP-only cookie and expires in 90 days.
GET /advertising/consent exposes only readiness and consent state.
POST /advertising/consent requires the storefront origin. Withdrawal closes
pending deliveries and removes saved checkout attribution for the grant.

The cart, checkout and freight ticket write paths add provider-specific rows to
AdvertisingDelivery under a savepoint. A conversion can continue without
tracking if advertising capture fails. The paid-order producer is inside the
common Stripe/Tamara payment transition after it claims the first successful
payment. AdvertisingCheckout keeps the consent reference and allowed
attribution for up to seven days. The worker rechecks consent before send,
claims a short lease, retries bounded transient failures, and checks provider
response bodies. IDs are unique per provider and event. The paid confirmation
uses the same recorded event only with the matching active grant, within the
delivery age limit and after account or checkout-token authorization. Terminal
records lose attribution immediately and are pruned after two days.

Server events carry advanced matching: `withCustomer()` /`matchUser()` in
`advertising-payload.ts` normalize and SHA-256 hash customer details into
`AdvertisingContext.user` before anything is stored, so attribution rows only
ever hold digests (and are cleared when delivery finishes). Meta receives
`em`, `ph` (digits with country code), `fn`, `ln`, `ct`, `zp`, `country`,
`external_id`; TikTok receives `email`, `phone` (`+` E.164) and `external_id`.
Sources: AddToCart — the cart's signed-in account; InitiateCheckout — account
plus the checkout draft (saved with the checkout attribution); Purchase — the
order's `shippingAddress` name/email/phone/city/postal code/country, falling
back to `verifiedPhone`, with the account (or customer) ID as `external_id`;
Lead — the ticket email, name and shipping country.

Production activation uses API and worker environment settings in
`docker-compose.yml`:

- `ADVERTISING_ENABLED=1` after the consent and policy review.
- `ADVERTISING_META_TOKEN` and `ADVERTISING_TIKTOK_TOKEN` from the approved
  production secret channel into the worker only. Use a fresh TikTok token.
- Set ADVERTISING_META_CONFIGURED=1 or ADVERTISING_TIKTOK_CONFIGURED=1 on the
  deployment after validating the corresponding worker token and catalog.
- `ADVERTISING_META_VERSION` with a supported Graph API version verified in the
  destination's Test Events.
- `ADVERTISING_META_CATALOG_KEY` and `ADVERTISING_TIKTOK_CATALOG_KEY` set to
  `partId` or `offerId` only after verifying actual feed records. A different
  catalog ID shape needs an explicit mapping before launch.
- `ADVERTISING_META_CURRENCIES` and `ADVERTISING_TIKTOK_CURRENCIES` with verified
  uppercase, comma-separated codes. A destination skips unmapped item events or
  unsupported totals.
- `ADVERTISING_TRUST_NGINX=1` only after confirming the API is reached through
  Nginx and its overwritten `X-Real-IP` is the visitor address. The default
  omits IP. The worker never uses its own IP as visitor metadata.
- `ADVERTISING_META_TEST_CODE` and `ADVERTISING_TIKTOK_TEST_CODE` are for the
  isolated test rollout. Clear them before ordinary live delivery.

Deploy through `update.sh` with the API and worker on the same revision.
Production used `SCHEMA_MODE=skip` on 2026-11-15, so the API entrypoint skipped
schema migrations. In that mode, check the pending list with
`prisma migrate status`. Apply the release migrations from the running API service using

```sh
docker compose -f docker-compose.yml -f docker-compose.private-images.yml exec -T api ./node_modules/.bin/prisma migrate deploy
```

Verify that the advertising migration is recorded before enabling delivery.
Verify both destinations and automatic tracking settings, the current catalog
mapping, and account permissions. Compare provider Test Events before and after
repeated actions. Check the worker's non-identifying delivery results independently
from dashboard deduplication.

Rollback delivery by setting `ADVERTISING_ENABLED=0` and applying the supported
deployment workflow to reload API and worker configuration. For an application
regression, revert the release commit and deploy that reviewed reversal through
`update.sh`. The additive advertising tables can remain in place.

## Tests and CI

`npm test --workspace=api` runs the jest suite under `apps/api/src`. The granular-category script test runs separately, with `node --test apps/api/scripts/apply-granular-categories.test.mjs`, because jest does not pick it up. The placement script test (`apps/api/scripts/place-uncategorised.test.mjs`) runs the same way. `.github/workflows/api-tests.yml` runs both on every pull request, after the Dockerfile's build steps. The check blocks a merge only once branch protection marks it as required. The 2026-12-22 entry in [[../decisions]] explains what it leaves out.

## 2026-12-28 what counts as a missing photo

The photo grading (`cover-look.util.ts`) calls a photo missing on 404 or 410, on
a page sent where a photo should be, and on 403 from our own storage. A
supplier's 403 is "not checked": several suppliers refuse our server but serve
shoppers, and the storefront loads those directly. A photo sent as plain binary
is read, not treated as missing.
