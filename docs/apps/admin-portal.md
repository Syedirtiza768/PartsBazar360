# admin-portal

**Last reviewed:** 2026-12-25

Internal admin console. Lives at `apps/admin-portal`, Next.js, dev port 3000 (same caveat as [[seller-portal]] re: port conflicts when running multiple apps locally).

## Order fulfillment

The order detail and operations screens allow staff to save an HTTP(S)
shipment tracking URL alongside the tracking number and carrier. Saving a
status or shipment-detail change notifies the customer by SMS and email and
copies `info@partsbazar360.com`; tracking links are included in those updates.

## 2026-08-26 blog CMS

/blog is the authenticated Blog CMS. It lists drafts and published posts,
auto-generates a slug from the title until manually edited, supports plain-text
content with simple headings/lists, cover and SEO fields, draft/publish state,
public preview, and delete. The API allows `ADMIN` and the least-privilege `SEO_EDITOR` role on the CMS
CRUD routes; the buyer app exposes published posts only. SEO editors are
accepted by the admin login, routed directly to `/blog/`, and see no other
admin navigation or pages. Provision them with the API image's
`seed:seo-editor` command using explicit `SEO_EDITOR_EMAIL` and
`SEO_EDITOR_PASSWORD` environment variables; the normal marketplace seed does
not create or reset the account unless `SEED_SEO_EDITOR_PASSWORD` is supplied.

In Content, select text and choose **Add or edit internal link**. Enter a
PartsBazar360 URL or a site-relative path such as `/buyer/search/`. Place the
cursor inside an existing link and open the same control to update or remove
it. Save the draft or publish the post to apply the edit.

The Orders detail page shows each seller shipment independently. Admins and
fulfillment operators can select only the next valid delivery state, update a
tracking number/carrier, and save through the authenticated operations API.
The lifecycle is `PROCESSING` → `SHIPPED` → `DELIVERED`; cancellation is
available before shipment. The API remains authoritative for transition
validation and audit logging, so the UI cannot bypass the workflow.

A cash on delivery order shows its payment as "Awaiting cash" with two
actions while it is open: **Cash collected** (order paid, shipments delivered)
and **Refused at door** (stock returned, order cancelled). Refund is hidden for
COD; cash is refunded by hand. See [[CHECKOUT_GUEST_FIRST]].

**Payment settings** (`/settings`, platform ADMIN only) turns cash on delivery
on or off for the storefront and sets the largest order it is offered for.
It is off until an admin turns it on, and every change is audited.

## Listings

`/listings` is an admin-only workspace for any seller's offers. Search by
title, part number, SKU or listing ID and filter by seller and status. The
status filter includes **Ended** (`INACTIVE`: ended in RealTrack or dropped by a
sync). Staff can't set Ended from a row, but an ended row shows it as its
current status, and picking Active and saving puts the listing back on sale. Each
row edits the buyer price (in the listing's currency), a fixed shipping charge
per item in AED (blank = calculated at checkout from weight and destination,
0 = free) and the status, then saves through `PATCH /admin/listings/:offerId`.

Typing a new price ticks **Lock price**, so RealTrack syncs and bulk reprices
keep it; locked rows show a "Price locked" badge. Untick and save to let the
feed price the listing again.

**Photos (N)** on a row opens the part's gallery: upload JPEG/PNG/WebP files,
add https links, reorder ("Make main", arrows) and remove, then **Save photos**.
Editing ticks **Lock photos**, which stops RealTrack syncs replacing the
gallery (rows show "Photos locked"). The gallery belongs to the part, so the
panel warns when several listings share it. The **New listing** form uses the
same photo editor.

**New listing** creates a custom listing for a chosen seller: title, brand,
part number, OE numbers, category, part type, condition, price and currency,
optional shipping, stock quantity, weight, description and up to 12 photos.
Photos upload immediately to the API, and the first photo is the main image.
A listing saved as Active with stock appears on the storefront straight away.
See [[api]] "Admin listing management".

## Coupon management

`/coupons` is an admin-only promotion workspace. It lists existing percentage
coupons, shows active/scheduled/expired/disabled state and order counts, and
supports creating or editing a code, discount percentage, enabled state, and
optional start/end dates. Disabling a coupon keeps its order history while the
checkout API rejects it for new orders. The API remains authoritative for all
validation and the acting admin is recorded in the audit log.

## Stripe Payment Links

`/payment-links` is available to platform admins and the scoped
`PAYMENT_LINKS_ADMIN` role. The scoped role can open only this workspace and
create fixed-amount, one-time Stripe Payment Links in AED or USD; it cannot
open other admin pages or use their API routes. Admins can add checkout details
and a reconciliation reference, then copy or open the hosted Stripe checkout
URL. Each link accepts one completed payment. The API uses the configured
`STRIPE_SECRET_KEY` and records link creation in the audit log; standalone link
payments are visible in Stripe and are not attached to marketplace orders.
Provision the scoped role for an existing verified account with
`seed:payment-links-admin`; it preserves the account password and refuses to
replace another staff role.

## Depends on

- [[../packages/ui]]
- [[../packages/catalog-contracts]]
- [[api]] — likely the primary consumer of `operations`, `audit`, and `merchant` modules

## Primary API areas

- `operations` for orders, fulfillment, sellers, support, and operational
  dashboard data.
- `auth` for admin and fulfillment-operator sessions.
- `catalog-import` for catalog governance queues.

## SalvageOS

`/salvageos` (nav "SalvageOS", for `ADMIN` and `FULFILLMENT_OPERATOR`) shows the SalvageOS integration:

- Which switches are on: status updates, webhook secret, order sending, API key and URL, seller count, and the orders-since time. Secrets are never shown.
- Counts of orders by send status, cancellations by status, and received status updates by status.
- **Orders that need attention:** held orders (`EXCEPTION`, with the reason), and cancellations SalvageOS refused or that failed. "Send again" requeues a held order after its problem is fixed. "Retry cancel" requeues a failed cancellation. A refused cancellation means SalvageOS already shipped, so it cannot be retried and needs a return. "All" lists every order sent or queued.
- **Status updates that could not be applied,** with "Apply again".

Every retry is recorded in the audit log. See [[SALVAGEOS_FULFILMENT_DESIGN]].

## RealTrack bridge

`/realtrack-bridge` lets an admin search and select individual active
PartsBazar seller offers, inspect the formula result and skip reason, then
transfer the selected records into RealTrack. It defaults to transfer-only;
the optional eBay publish checkbox requires RealTrack store IDs and a bridge
write account with eBay publish permission.

The offer list is fully pageable and supports brand, source, seller,
offer-status, keyword, and optional source-currency filters. Source costs are
converted to USD automatically; the target currency is fixed to USD. Each row
reports the original cost, converted USD cost, image count, fitment count, and
any skip reason. “Select all” resolves the complete filtered result on the API,
up to 5,000 offers, rather than selecting only visible rows. The transfer
payload includes the complete image gallery, stored item details, and all
available compatibility/fitment rows. RealTrack persists the gallery and raw
fitment rows on the canonical catalog product during listing creation, and the
optional eBay publish step also sends normalized compatibility. Large transfers
run in the background;
the page polls the job and shows transferred/failed progress while the API
paces and retries rate-limited RealTrack writes. Seller choices come from the
admin seller directory; the API remains authoritative for the default ACTIVE
status and all transfer eligibility checks.

## 2026-12-25 trade accounts

`/trade` ("Trade accounts" in the menu) lists the company details workshops and traders gave
on the storefront, filtered To review / Approved / Not approved / All, with Approve and Do not
approve and an optional note the buyer sees. It calls `GET /trade/admin/accounts` and
`POST /trade/admin/accounts/:id/decision` (see [[api]]). Approving prints the company's name
and tax number on its order documents; it changes no price.

