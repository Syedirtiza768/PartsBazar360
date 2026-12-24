# Guest-first checkout

**Last reviewed:** 2026-12-24

PartsBazar360 checkout treats a verified phone as a commerce identity, not as
an account login. Buying never requires a password.

## Customer journey

1. An active cart opens a `CheckoutSession` and records `checkout_started`.
2. The buyer enters a country-aware phone number and receives a six-digit SMS.
   During the temporary bypass, a non-empty phone-like value is accepted and
   recorded without country or length validation.
3. Successful OTP verification resolves one `Customer` by normalized E.164
   phone and returns a short-lived, checkout-scoped token.
4. Delivery and payment fields are progressively disclosed after verification.
   The review step accepts an optional coupon code; the server validates it again at order creation and applies any discount to the item subtotal only.
5. One stable idempotency key creates at most one order for the checkout
   session. A failed payment creates another provider attempt on that order.
6. The cart remains active through declines/cancellation and is closed only by
   a successful payment webhook.
7. After payment, the customer receives best-effort order confirmation by
   email and SMS when contact channels are available.
8. A customer without an account may create one with only a
   password. Existing account holders see that the order is already linked.

The cart's country selector is a guest-accessible shipping estimate. Its choice
is persisted immediately and carried into checkout, including when checkout is
restored from an earlier draft. At checkout, the shipping-address country is
the authoritative destination; changing it invalidates the previous quote and
automatically refreshes the new one before review and payment. This keeps an
estimate for one country from being used for an address in another country.

### Screens since 2026-12-24

1. **Checkout, step 1 of 2.** Mobile number and code, then address, then how to pay, on one page.
   The total with delivery is at the top on a phone and at the side on a desktop. A UAE address has
   no state or postal code field; the city field is labelled "City or emirate".
2. **Check your order, step 2 of 2.** Address, payment, each part, a tick box where the fit is not
   confirmed, an optional discount code, and one button that states the amount and the method.
   On a phone that button stays at the bottom of the screen.

A price, stock or delivery change found by the server is named next to the part it affects, and
payment stays blocked until the buyer has seen it. A last unit that sold says so and links to the
cart. The first error on a form receives focus. Nothing typed is lost when a request fails.

## Identity and authorization boundary

- `Customer` owns verified phone identity and order history.
- `User` remains the authentication/staff account and may link to one customer.
- `CheckoutSession` stores draft and transaction verification state.
- `PhoneVerificationChallenge` stores only an HMAC of the OTP, never the code.
- The checkout token is bound to one session/cart, expires after two hours, and
  cannot read profile data, saved addresses, settings, or unrelated orders.
- Full account tokens are issued only by login or explicit post-purchase
  account creation.

## OTP protections

- cryptographically secure six-digit codes;
- five-minute expiry and one-time consumption;
- five attempts per challenge;
- 45-second resend cooldown;
- rolling per-phone and per-IP send limits;
- generic pre-verification responses that do not reveal account existence;
- masked destinations and provider errors that preserve all checkout state;
- no OTPs, credentials, destinations, or authorization data in logs; failed
  provider response bodies may be logged only after recursive redaction and a
  4 KB bound for SMS delivery diagnostics.

## Temporary OTP bypass

For temporary operational use only, set CHECKOUT_OTP_BYPASS=1 in the
deployment environment. The flag defaults to 0 and applies only to guest
checkout. The buyer build receives the same value, hides the OTP step, and the
API accepts any non-empty phone-like value without checking country metadata or
length. It only normalizes separators and the international prefix, then
records the result in CheckoutSession.phoneNormalized,
Customer.phoneNormalized, and Order.verifiedPhone. Active cart/session,
customer identity, and order data are still checked before checkout. No SMS is
sent or verified; a checkout token is issued silently for the session and
remains required for post-order access and account creation. Reset the flag to
0 and rebuild the buyer/API containers before treating phone verification as an
authorization boundary again.

## Orders, payments, and inventory

`Order.customerId`, `verifiedPhone`, `checkoutSessionId`, and `idempotencyKey`
are durable identity/audit fields. The existing `buyerId` and `PaymentIntent`
remain during the compatibility window. `PaymentAttempt` records each hosted
provider session so cancellation/decline can retry the same order.

Contact and delivery drafts are server-backed and the browser cache uses
session storage, so a refresh is recoverable without retaining checkout PII
after the browser session ends. A failed payment releases its reservation;
retrying revalidates the unchanged cart and reserves inventory again before
creating another provider attempt.

Checkout re-reads offers, sellers, inventory, prices, currency, and shipping on
the server. Redis reservations account for other carts. A successful webhook
claims the payment transition atomically, decrements inventory once, advances
seller orders, closes the cart, and tolerates webhook replay.

A failed or abandoned hosted payment records why in
`PaymentAttempt.failureCode`: `provider_session_expired` when the buyer left
the Stripe or Tamara page and it timed out unpaid, `provider_declined` when
the provider refused the payment, and `buyer_canceled` when the buyer
cancelled at Tamara. Before December 2026 every Stripe expiry was stored as
`provider_declined`; Stripe's records show 7 of those 10 attempts never
submitted a card.

## Cash on delivery (UAE)

COD is **off by default**. An admin switches it on or off, and sets the
largest order allowed, in admin > **Payment settings**
(`PUT /operations/settings/cash-on-delivery`, ADMIN only, audited as
`COD_SETTINGS_UPDATED`). The value lives in the `AppSetting` row
`checkout.cod`; with no row, or if it cannot be read, COD is off. The cap
defaults to `CHECKOUT_COD_MAX_AED` (5,000) until an admin saves one. Changes
reach checkout within about 15 seconds (the API caches the row briefly).

`paymentProvider: "cod"` is accepted only when COD is on, the delivery country
is the UAE and the order is charged in AED, and the payable total is within
the cap. The API checks all three at review (`/checkout/:cartId/validate`) and
again when the order is placed; the storefront reads
`GET /checkout/payment-options` at runtime to decide whether to show the
option. Turning COD off does not touch COD orders already placed.

There is no hosted page. Placing a COD order commits it at once, in one
transaction that claims the seller orders (`AWAITING_PAYMENT` → `PROCESSING`),
takes the stock, closes the cart and queues the ad `Purchase` conversion. It
reuses the same commit step as a paid webhook. The order stays
`PENDING_PAYMENT` and its `PaymentIntent` (`provider: cod`) stays `PENDING`.
The buyer is sent straight to the success page and receives the order
confirmation by email and SMS, worded for paying the courier. A buyer whose
card payment failed can retry the same order with COD.

Staff settle the order from the admin order page:

- **Cash collected** (`POST /operations/orders/:id/cod/collected`): payment
  `SUCCEEDED`, order `PAID`, open shipments `DELIVERED`.
- **Refused at door** (`POST /operations/orders/:id/cod/refused`): stock
  returned, payment `FAILED` (`cod_refused`), order and shipments `CANCELLED`.
- **Cancel** before shipping also returns a COD order's stock
  (`cod_cancelled`). Collected cash is refunded by hand; the provider refund
  button is hidden for COD.

Because a COD order counts as a purchase at confirmation, GA4 and ad
platforms also count orders that are later refused. Compare collected COD
orders with reported purchases when judging ad ROAS.

The hidden payment-verification listing is excluded from chargeable shipping
weight and therefore receives a zero shipping quote. This exception is keyed
to its fixed canonical part id; other cart lines retain the normal seller
shipping calculation.

## Migration and duplicate safety

The migration is additive and backfills only already-verified E.164 phones.
Phones recorded while the bypass is enabled may be outside E.164 and should
remain in the checkout-only identity path until they are reconciled.
Build the API, then run `node apps/api/dist/src/audit-checkout-customers.cli.js`
before production rollout (or run the same compiled CLI in a one-off API
container attached to the application network).
The audit is read-only and reports invalid numbers, normalized collisions, and
verified users missing a customer identity. Never auto-merge two password
accounts; those collisions require manual review. For safe cases, prefer the
password account, then a verified row, then the oldest row, and repoint orders
transactionally before retiring duplicates.

## Analytics

`CheckoutEvent` accepts only an allowlist of funnel events and metadata keys.
Phone, email, address, name, OTP, token, and provider secrets are prohibited.

Crawlers open checkout too: Storebot-Google loads it to verify prices and
shipping. Their sessions still work, but `isAutomatedUserAgent` keeps them out
of `checkout_started`, the same rule the advertising context already used. Before
December 2026 most `checkout_started` events came from crawlers, so older
funnel counts overstate real shoppers.

## Going live: sandbox → production payments

Both rails read their credentials from `process.env` at request time inside the
**api** and **worker** containers, so a cutover is an env change plus a
container _recreate_ — no image rebuild, no frontend deploy. Stripe is used via
hosted Checkout Sessions, so there is no publishable key in the browser bundle
to rebuild either.

Run on the server and paste each value when prompted (nothing is echoed, and
shell history is disabled for the session):

```
bash ~/set-payment-keys.sh
```

It backs up `.env`, rewrites only the payment keys, flips `TAMARA_API_URL` to
`https://api.tamara.co`, recreates `api` + `worker` with `--no-deps` (so no
other container and no standalone job is disturbed), and prints a rollback
command.

**The one that bites:** `STRIPE_WEBHOOK_SECRET` is _not_ transferable from
test mode. Create a webhook endpoint in Stripe's **live** dashboard pointing at
`https://partsbazar360.com/api/checkout/webhooks/stripe` and use the
`whsec_…` it issues. Reusing the sandbox secret makes every live webhook fail
signature verification — payments succeed at the card network but orders are
never marked paid, which looks like money vanishing.

Keep the endpoint on the canonical `partsbazar360.com` hostname: the legacy
`partsbazar360.realtrackapp.com` hostname redirects, and Stripe does not treat
that redirect as a successful webhook delivery.

Tamara's production notification endpoint is
`https://partsbazar360.com/api/checkout/webhooks/tamara`.

### Verifying with real money

`payment:test-product` creates a 1 AED backend offer with the
`_hiddenFromCatalog` flag. It never appears in browse, search, related products,
or any sitemap, and the buyer storefront returns a real 404 for its product URL
— see [[SEO_ARCHITECTURE]] §11c. Payment verification must therefore be driven
through the internal checkout flow rather than a public product page. Use a real
card and a real Tamara plan to confirm the full round trip: session → redirect →
webhook → order marked paid. Refund afterwards from the respective dashboard.

Take the offer down without deleting the order history:

```
docker compose exec api node dist/src/payment-test-product.cli.js --deactivate
```
