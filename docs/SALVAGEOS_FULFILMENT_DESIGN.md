# SalvageOS fulfilment and stock design

**Last reviewed:** 2026-12-22
**Status:** Partly confirmed. SalvageOS's API spec (`SalvageOS <-> PartsBazar360 API Specification`, received 2026-12-19) confirms the order endpoints, webhook events and rules in this note. Items marked *open* are still unconfirmed. Built so far, each off by default: the signed webhook receiver, the processor that applies order events to seller orders, and the order sender. The sender also cancels in SalvageOS when an order is cancelled or refunded here. Staff see held orders, refused or failed cancellations and failed status updates at `/salvageos` in the admin portal, with retry actions. `inventory.updated` events set stock for the configured sellers' offers, matched by `SellerOffer.sellerSku` (assumed, see open decisions).

> **2026-12-22:** the owner decided that Omni Core's PIM replaces SalvageOS at cutover (see [[decisions]]). Until then this note stays valid. The order sender can already target Omni Core with `SALVAGEOS_ORDERS_TARGET=omnicore`, which also sends cash-on-delivery orders and orders with missing fields. The switch-on steps are in the Omni Core repo, `docs/integrations/partsbazar360-orders.md`.

## Context

When a buyer pays on PartsBazar360, the order has to reach the warehouse that will pick and ship it. Three systems are involved:

- **SalvageOS** is the central inventory and warehouse system. It is the source of truth for sellable stock. It holds counts per warehouse and the bin and shelf of each unit. Bin and shelf are for the internal team only. It is hosted on the Seller Pundit marketplace host (`marketplaces.sellerpundit.com`).
- **Omnicore** (the RealTrack platform, `app.omnicoreholding.com`) publishes listings to eBay. It keeps a mirror of SalvageOS counts for eBay quantities.
- **PartsBazar360** sells to buyers, sends paid orders to SalvageOS, and mirrors stock and fulfilment status from SalvageOS.

Today PartsBazar360 has no link to either fulfilment path. Stock enters through the Omnicore published-listings feed, which is read-only for us. Fulfilment is manual: an operator updates a SellerOrder through the admin PATCH endpoint.

## Decisions

1. **SalvageOS is the sellable-stock authority.** When SalvageOS and Omnicore disagree about a count, SalvageOS wins. Omnicore's count never approves or blocks a PartsBazar360 sale. *(Confirmed by SalvageOS: "SalvageOS is the source of truth for stock.")*
2. **Omnicore is a mirror.** SalvageOS pushes every count change to Omnicore so eBay listings stay accurate.
3. **Stock is reserved at payment, not at checkout.** Paid orders go to SalvageOS, which reserves stock when it accepts them. *(Confirmed by SalvageOS: "Stock is reserved immediately.")*
4. **Orders are all-or-nothing.** If any line cannot be filled, SalvageOS refuses the whole order with 422 and reserves nothing. *(Confirmed.)* A paid order that SalvageOS refuses goes to the exception queue, and the refund path applies.
5. **The push is automatic.** Payment success creates the fulfilment work. No operator action is needed to send the order to the warehouse.
6. **Bin and shelf are internal only.** SalvageOS does not send bin or shelf in its order responses or webhooks. The stock-read endpoint returns `location` and `location_code`, which we store internally and never expose to buyers or sellers.
7. **One order per seller shipment, keyed by SellerOrder ID.** The SalvageOS `orderId` is our SellerOrder ID. *(Proposed; open with SalvageOS. Their spec only says "your order id, max 100 characters".)*

## Current state (verified in code)

| Area | Where | What it does today |
|---|---|---|
| Order and SellerOrder | `apps/api/prisma/schema.prisma` | `Order` tracks payment. `SellerOrder` tracks fulfilment per seller, with one carrier and tracking number. `OrderItem` links to `sellerOfferId`. |
| Payment success | `apps/api/src/modules/checkout/checkout.service.ts` (`SUCCEEDED` branch, around line 2069) | Releases cart reservations and sends notifications as fire-and-forget `void` calls. Nothing is queued for a warehouse. |
| Manual fulfilment | `apps/api/src/modules/operations/operations.controller.ts` (line 443) | `PATCH /operations/seller-orders/:id/fulfillment`, for `ADMIN` and `FULFILLMENT_OPERATOR`. |
| Transitions | `apps/api/src/modules/order/order-status.service.ts` | AWAITING_PAYMENT → PROCESSING → SHIPPED → DELIVERED. CANCELLED is allowed before shipping. |
| Stock | `Inventory` (unique per warehouse and offer), `Warehouse` (has `externalKey`) | Quantity is written by the ingestion processor from the Omnicore feed (`ingestion.processor.ts`, around lines 771, 798, 1005, 1012). |
| Cart reservation | `reservationService.releaseStock` in checkout | A cart-level hold, separate from any SalvageOS reservation. It must be reconciled with this design. |
| Inbound fulfilment webhooks | none | The only inbound webhook is the payment webhook. No receiver for SalvageOS events exists. |
| Shipments | none | No model for multiple parcels per SellerOrder. |
| Omnicore access | RealTrack published-listings reader | Read-only (`published_listings.view`). The bridge writes listings to Omnicore, but nothing writes stock. |

## Target flow

### 1. Checkout availability

Product pages, search and cart read counts that come from SalvageOS. They are kept current by the `inventory.updated` webhook. Omnicore counts are not used for availability.

The SalvageOS spec has no stock-check endpoint before an order is placed. *(Open:* if checkout needs a pre-check, we ask SalvageOS for one. Until then, a stock problem surfaces as a 422 at payment.)

For SalvageOS-managed offers, the Omnicore feed must stop writing `Inventory.quantity`. Otherwise each sync overwrites the SalvageOS count. Add a `quantitySource` value to `Inventory` (`SALVAGEOS` or `FEED`), and have the ingestion processor skip the quantity write when the source is `SALVAGEOS`.

### 2. Payment success

Inside the payment-success transaction, for each SellerOrder:

1. Insert a `FulfilmentJob` row (status `PENDING`, `orderId` = SellerOrder ID).
2. Commit. Do not call SalvageOS inside the transaction.

A worker then calls `POST /partsbazar/orders` (under the `/api/v1` prefix shown in the Postman collection) with the order, lines (`sku` = SalvageOS SKU, `quantity`, `unitPrice`, `lineItemId` = our OrderItem ID), the ship-to address and the totals.

| SalvageOS response | Meaning | What we do |
|---|---|---|
| 201 `allocated` | Order accepted, stock reserved | Store the order reference. Set the SellerOrder to `PROCESSING`. Job is `DONE`. |
| 200 `idempotent: true` | Retry of an order already accepted | Same as 201. Stock is not reserved twice. |
| 422 | An item is unknown or out of stock. Nothing created | Job moves to `EXCEPTION`, and the operations queue is notified. No automatic retry with the same payload. |
| 400 | Invalid payload | Job moves to `EXCEPTION`. This is a bug in our payload, so it needs a fix before retry. |
| 500 | Server error | Retry with backoff. Safe, because of the idempotent `orderId`. |
| 503 | Integration not switched on yet | Job stays `PENDING`. Not an error. |
| 401 | Wrong or missing key | Alert. Do not retry until the key is fixed. |
| 429 | Rate limit | Wait for `Retry-After`, then retry. |

Rate limit for this call: 60 per minute.

### 3. Status tracking

SalvageOS sends status by webhook (see *Webhooks*). Our SellerOrder status is set from these events:

| SalvageOS event | SellerOrder status | Extra data |
|---|---|---|
| `order.allocated`, `order.picking`, `order.packed` | PROCESSING | none |
| `order.shipped` | SHIPPED | `carrier`, `trackingNumber`, `shippedAt` |
| `order.delivered` | DELIVERED | none |
| `order.cancelled` | CANCELLED | none |

Status changes go through `OrderStatusService`, so the existing transition rules still apply. Events can arrive more than once and out of order, so each event is deduplicated on `X-Event-Id`, and the status is checked before it is applied.

A polling job calls `GET /partsbazar/orders/{orderId}` (300 per minute) for any order without a webhook update within a set interval. This catches missed webhooks. The response includes `history`, which we store for audit.

Buyer notifications reuse the existing `OrderNotificationService` shipment and delivery events.

### 4. Cancellation and refund

`POST /partsbazar/orders/{orderId}/cancel` (60 per minute) cancels the order and returns the stock.

| Response | Meaning | What we do |
|---|---|---|
| 200 `cancelled` | Cancelled, stock returned | Mark the SellerOrder `CANCELLED`. |
| 200 `idempotent: true` | Already cancelled | Same as above. |
| 404 | Order unknown | Investigate. |
| 409 | Already shipped. Cannot be cancelled | Refund path. An operator confirms the refund. |

An order can be cancelled up to and including `packed`.

### 5. eBay sales

A sale on eBay reaches Omnicore first. Omnicore must send that sale to SalvageOS, which decrements its count. The SalvageOS spec does not cover this path. *(Open:* the sale is not rejected, because it has already happened on eBay. If the count goes below zero, SalvageOS flags it for review. The `stock.negative` event proposed earlier is not in the spec.)

### 6. Reconciliation

A nightly job compares SalvageOS counts with Omnicore counts for each mapped item. The count source is `GET /irtza/salvage-parts` (100 per page by default, up to 500). Any difference is logged, and differences above a threshold raise an alert. SalvageOS wins any mismatch.

## Deploying and switching on

**Migrations do not run on their own in production.** The server's `.env` sets `SCHEMA_MODE=skip`, so the API container starts without `prisma migrate deploy`. The new code reads the new `Inventory` columns in ordinary stock queries, so it must not start before the migrations are applied. They only add tables and columns, so the running code is unaffected when they run first.

On the server (`/home/ubuntu/PartsBazar360`, as `ubuntu`, without sudo):

```sh
C="docker compose -f docker-compose.yml -f docker-compose.private-images.yml"
git pull --ff-only
$C build api worker admin-portal
# Review what will be applied: every pending migration on main, not only SalvageOS.
$C run --rm --no-deps api npx prisma migrate status
$C run --rm --no-deps api npx prisma migrate deploy
./update.sh api worker admin-portal
curl -sL -o /dev/null -w "%{http_code}\n" https://partsbazar360.com/buyer/
```

The API image's start command is `CMD ["./docker-entrypoint.sh"]`, with no `ENTRYPOINT`, so `run … npx prisma …` runs Prisma instead of the server.

After the deploy, everything stays off. Open `/salvageos` in the admin portal to check the page loads and every switch shows "off".

**Switching on**, in this order, each in the server's root `.env` (`docker-compose.yml` already passes these to the `api` and `worker` containers), followed by `./update.sh api worker`:

1. Status updates: `SALVAGEOS_WEBHOOK_SECRET` (from SalvageOS, through a secure channel) and `SALVAGEOS_WEBHOOKS_ENABLED=true`. Give SalvageOS `https://partsbazar360.com/api/webhooks/salvageos`.
2. Stock: `SALVAGEOS_SELLER_IDS` (our Seller ids whose stock SalvageOS holds). Only after SalvageOS confirms that `SellerOffer.sellerSku` is their SKU.
3. Orders: `SALVAGEOS_API_URL`, `SALVAGEOS_API_KEY`, `SALVAGEOS_ORDERS_SINCE` (the switch-on time, so nothing older is sent) and `SALVAGEOS_ORDERS_ENABLED=true`. Only after the postal code and COD questions are answered.

## Order sender (built, off by default)

`SalvageOsOrderRunner` runs every 15 seconds in the worker process. It is off unless `SALVAGEOS_ORDERS_ENABLED=true` and `SALVAGEOS_API_URL`, `SALVAGEOS_API_KEY`, `SALVAGEOS_SELLER_IDS` and `SALVAGEOS_ORDERS_SINCE` are all set.

- **What is sent:** seller orders of the sellers listed in `SALVAGEOS_SELLER_IDS` that are `PROCESSING`, whose parent order is `PAID`, and that were created at or after `SALVAGEOS_ORDERS_SINCE`. Older orders are never backfilled. Cash on delivery orders are not sent, because they are not paid. *(Open: whether SalvageOS should receive COD orders.)*
- **Queue:** each eligible seller order gets one `SalvageOsOrderJob` row (unique `sellerOrderId`). A job is claimed by bumping `attempts`, then sent with `orderId` = SellerOrder ID.
- **Payload:** `shipTo` comes from the order's shipping address. The country name stored at checkout is converted to its 2-letter code. The buyer's email is not sent. Each line uses `SellerOffer.sellerSku` as the SalvageOS SKU. *(Assumption, open with SalvageOS.)* Totals are the seller order's subtotal, shipping and subtotal minus discount plus shipping, with tax 0.
- **Checked before sending:** shipping name, address line 1, city, postal code, country code and a SKU on every line. A missing field makes the job `EXCEPTION` with the reason, and nothing is sent. SalvageOS requires `postalCode`, which most UAE addresses do not have. *(Open: ask SalvageOS to make it optional.)*
- **Responses:** 200 or 201 → `SENT`, with SalvageOS's `internalId`. Other 4xx except 401 and 429 → `EXCEPTION`, with the message. 429 waits for `Retry-After`. 401, 5xx, 503 and network errors retry after 1, 2, 4… minutes, capped at an hour, and become `EXCEPTION` after 12 attempts.
- **Skipped:** a queued job whose seller order is no longer `PROCESSING`, or whose order is no longer `PAID`, is marked `SKIPPED` and not sent.
- **Cancellation sync:** the same runner flags a `SENT` job for cancellation when its seller order is `CANCELLED`, or when its order was cancelled or refunded while the seller order had not shipped. It only checks seller orders changed in the last 30 days. It then calls `POST /partsbazar/orders/{orderId}/cancel`.
  - 200 → `cancelStatus` `DONE`.
  - 409 → `REFUSED`: SalvageOS has already shipped it, so operations must arrange a return.
  - Other 4xx except 401 and 429 → `FAILED`.
  - 429, 401, 5xx and network errors retry with the same backoff, and become `FAILED` after 12 attempts.
  - A refund after shipping is not sent to SalvageOS, because it is a return, not a cancellation.
- **Admin view:** `/salvageos` in the admin portal lists `EXCEPTION` jobs and `REFUSED` or `FAILED` cancellations, with "Send again" and "Retry cancel". A refused cancellation cannot be retried. Failed status updates are listed with "Apply again". All retries are audited.

## Webhooks from SalvageOS (receiver built, off by default)

The receiver is in `apps/api/src/modules/salvageos-webhooks/`. It is off unless `SALVAGEOS_WEBHOOKS_ENABLED=true` and `SALVAGEOS_WEBHOOK_SECRET` is set. Otherwise it answers 503.

- **URL:** `POST https://partsbazar360.com/api/webhooks/salvageos`. Nginx strips the `/api` prefix, so the Nest route is `/webhooks/salvageos`.
- **What it does now:** verifies the signature, rejects stale timestamps, checks the body type against `X-Event-Type`, and stores the event in `SalvageOsWebhookEvent`. A redelivered `X-Event-Id` is stored once and returns `duplicate: true`.
- **Order events are applied** by `SalvageOsEventProcessor`, run every 10 seconds by `SalvageOsEventRunner` in the worker process only, and only while the flag is on. Each event is claimed (`PROCESSING`, `claimedAt`) before it is applied, and a claim older than 10 minutes is released.
  - A newer status is applied, stepping through any skipped status so the transition rules hold (for example `order.delivered` on a `PROCESSING` order goes through `SHIPPED`).
  - An older status is marked `PROCESSED` with "Ignored: older than the order status". A late `order.shipped` still fills in carrier and tracking number if they are empty, and never overwrites them.
  - A cancel after shipping, any change to a cancelled order, an unknown seller order, or a missing `orderId` is marked `FAILED` with the reason, for operations to review.
  - All changes go through `SellerOrderFulfillmentService`, the same service the admin fulfilment screen now uses, so both follow the same transitions, audit trail (`actorType` `SYSTEM`, `actorId` `salvageos`) and buyer notifications.
- **Inventory events are applied** by `SalvageOsInventoryService`, picked up only while `SALVAGEOS_SELLER_IDS` is set.
  - Each `{ sku, stock }` is matched to `SellerOffer.sellerSku` of the configured sellers only. One SKU can update several offers.
  - The offer's stock row in its seller's first warehouse is set to `stock` (`OUT_OF_STOCK` at 0) and marked `quantitySource = SALVAGEOS` with the event time in `quantitySourceAt`. Any other stock rows for that offer are set to 0, so stock is not counted twice. An offer with no row gets one.
  - A count older than the stored `quantitySourceAt` is ignored. The event time is the envelope's `createdAt`, or the time we received it.
  - Changed parts are queued in `SearchOutbox` so the storefront index follows.
  - The event fails, and shows in the admin page, only when no SKU matched, which points at a wrong SKU mapping. Unknown SKUs in a partly matched event are noted on the event.
  - The RealTrack feed skips the quantity write for a row with `quantitySource = SALVAGEOS`. Rows the feed owns behave as before.
  - Not changed: checkout still decrements the local count when a payment succeeds. A cash-on-delivery cancel still restocks it. A card-paid cancel leaves the units of an order SalvageOS accepted (its job is SENT) to SalvageOS, which releases them when it is sent the cancellation. Units of an order SalvageOS never accepted are restocked here. The next `inventory.updated` from SalvageOS replaces the local count either way.

Verification (from the spec):

Verification (from the spec):

- Headers: `X-Event-Id` (unique, for deduplication), `X-Event-Type` (for example `order.shipped`), `X-Timestamp` (Unix seconds), `X-Signature` (`sha256=<hex>`).
- Signature: `hex(HMAC-SHA256(secret, X-Timestamp + "." + rawRequestBody))`. Verify against the raw body exactly as received.
- Reject any event whose timestamp is more than 5 minutes old.
- The secret comes from SalvageOS through a secure channel, not chat.

Behaviour:

- Reply with any 2xx within 10 seconds. Do the processing after the reply, from a queue.
- Anything other than 2xx is retried by SalvageOS at 1 min, 5 min, 15 min, 1 h, 3 h, 6 h and 12 h, about 22 hours in total. After that the event is dropped, so the polling job in section 3 is the backstop.

Events:

| Type | Data |
|---|---|
| `order.allocated`, `order.picking`, `order.packed`, `order.delivered`, `order.cancelled` | `orderId`, `status` |
| `order.shipped` | `orderId`, `status`, `carrier`, `trackingNumber`, `shippedAt` |
| `inventory.updated` | `items`: list of `{ sku, stock }`, up to 500 per event. `stock` is the absolute count. The same SKU can repeat with no change, so treat `stock` as the value to store. |

## Data model (proposed)

| Model | Purpose |
|---|---|
| `ExternalItemLink` | Maps our SKU (SellerOffer) to the SalvageOS SKU and, for eBay, the Omnicore listing ID. |
| `SalvageOsWebhookEvent` | Built. Inbound log: `eventId` (unique), type, payload, status (`RECEIVED`, `PROCESSING`, `PROCESSED`, `FAILED`), `lastError`, `receivedAt`, `claimedAt`, `processedAt`. |
| `SalvageOsOrderJob` | Built. One row per seller order sent to SalvageOS: status (`PENDING`, `SENT`, `EXCEPTION`, `SKIPPED`), attempts, `lastError`, `lastHttpStatus`, `salvageOsOrderId`, `nextAttemptAt`, `sentAt`, plus cancellation fields (`cancelStatus` `PENDING`, `DONE`, `REFUSED` or `FAILED`, `cancelAttempts`, `cancelError`, `cancelNextAttemptAt`, `cancelledAt`). |
| `FulfilmentAllocation` | Per OrderItem: SalvageOS order reference, status, and the internal `location` and `location_code` (never exposed). |
| `Shipment` | One row per parcel. Needed only if SalvageOS ever ships one order in several parcels. *(Open.)* |
| `Inventory.quantitySource` | `SALVAGEOS` or `FEED`. Controls whether the Omnicore feed may write the count. |

## Integration contracts

### SalvageOS (we call it)

Base URL `https://marketplaces.sellerpundit.com/` (SalvageOS sends the host). Every request has `x-api-key` and `Content-Type: application/json`. The key is specific to PartsBazar360.

| Purpose | Endpoint | Limit |
|---|---|---|
| Create order | `POST /partsbazar/orders` | 60/min |
| Cancel order | `POST /partsbazar/orders/{orderId}/cancel` | 60/min |
| Get order | `GET /partsbazar/orders/{orderId}` | 300/min |
| Stock per SKU (reconciliation, initial load) | `GET /irtza/salvage-parts?sku=&page=&limit=` | — |

Common errors: 401 (wrong or missing key), 500 (retry is safe), 503 (integration not switched on yet), 429 (wait for `Retry-After`).

### SalvageOS (it calls us)

See *Webhooks from SalvageOS* above.

### Omnicore (we ask it for)

- A quantity update endpoint per listing, called by SalvageOS (or by us on its behalf), so the eBay quantity follows SalvageOS.
- A webhook or feed for sales that happen on eBay, so SalvageOS can decrement its count.
- Confirmation of which Omnicore listing maps to which SKU.

### Out of scope

The Irtza product push (`POST /irtza/products`, which sends product listings to Seller Pundit after enrichment) is a separate integration with its own doc. It is not part of fulfilment.

## Failure modes

| Failure | Handling |
|---|---|
| SalvageOS unavailable at payment | Job stays `PENDING` and retries with backoff. An alert fires after a set number of attempts. The buyer is not affected. |
| SalvageOS returns 422 (out of stock or unknown SKU) | Job moves to `EXCEPTION`. The paid order needs an operator decision, typically a refund. |
| SalvageOS returns 400 | Job moves to `EXCEPTION`. Our payload is wrong, so it is fixed before any retry. |
| Webhook missed or receiver down | SalvageOS retries for about 22 hours. The polling job catches any status change still missing after that. |
| Webhook received out of order | Deduplicated on `X-Event-Id`. The status is checked before it is applied. |
| Omnicore update fails | Retried in the background. The sale is not blocked. |
| Counts disagree | SalvageOS wins. Reconciliation logs the difference. |

## Security

- The SalvageOS spec and the Irtza doc each show a live-looking API key in the text. Treat both keys as exposed. Rotate them if they are live, and do not paste keys into PDFs, chat or this doc.
- The webhook secret is shared only through a secure channel.
- Verify the sender's identity before sending technical details, as recorded in the WhatsApp correspondence.

## Open decisions

1. **Order granularity.** Confirm that `orderId` is our SellerOrder ID, one per seller shipment, and that SalvageOS does not need one order per checkout.
2. **Multi-warehouse and multi-parcel.** The spec shows one carrier and one tracking number per order. Can one order span several SalvageOS warehouses, and can it ship in several parcels?
3. **Negative counts.** SalvageOS has not confirmed a `stock.negative` event. Ask for one, or agree that we detect negative stock from `inventory.updated`.
4. **Pre-checkout stock check.** The spec has no stock-check endpoint. Decide whether checkout needs one.
5. **Cart reservation.** The existing cart reservation must be reconciled with SalvageOS's reserve-at-payment model.
6. **Omnicore write path.** Confirm the quantity update endpoint and the eBay sale feed.

## Rollout

1. Reply to SalvageOS with the open questions above. Get the webhook secret through a secure channel.
2. Build the `WebhookEvent` receiver and the signature check, behind a feature flag, with tests for signature failure, replay and duplicates.
3. Add the outbox, the order worker and the exception queue, for one seller first. Keep SalvageOS's 503 handling as a "not switched on" state.
4. Switch the flagged seller's offers to `quantitySource = SALVAGEOS`, then verify counts against `GET /irtza/salvage-parts` for one warehouse.
5. Turn on automatic push for that seller, then extend to other sellers.

## Not yet verified

- SalvageOS's production base URL and the `/api/v1` prefix. The spec gives `marketplaces.sellerpundit.com`, and the Postman collection uses `/api/v1`.
- Omnicore's write endpoints. The current credentials are read-only.
- Whether any SalvageOS integration already exists outside this repository. None was found in `F:\apps`.
