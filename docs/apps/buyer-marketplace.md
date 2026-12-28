# buyer-marketplace

**Last reviewed:** 2026-12-27

Public storefront — the buyer-facing marketplace app. Lives at `apps/buyer-marketplace`, Next.js, dev port 3000.

## Depends on

- [[../packages/ui]] — shared components
- [[../packages/catalog-contracts]] — shared types
- [[api]] — all data (search, cart, checkout, orders) comes from here
- `libphonenumber-js` — phone input/validation (checkout, WhatsApp contact)
- `lib/payment-options.ts` — payment provider type and the runtime cash on
  delivery switch (`GET /api/checkout/payment-options`); COD shows only for
  UAE deliveries and skips the hosted payment page ([[CHECKOUT_GUEST_FIRST]])

## 2026-12-25 browsing: makes and models, job lists, guides

Four ways into the range that do not start with a search.

- **Makes and models.** `/vehicles` lists every make with a page; the ten fullest show their
  six fullest models. `/vehicles/<make>` and `/vehicles/<make>/<model>` still render through
  `TaxonomyLanding`, and on the first unfiltered page they open with `MarqueShelf`: the
  make's models with counts, the areas of the car we hold parts for (links that filter the
  same page by `categoryGroup`), new against used, and the four latest listings with a
  photo. A filtered, sorted or later page starts with its list. `lib/marque.ts` holds the
  rules: two spellings of one make ("KIA", "Kia") are one line, only models with a page are
  listed, and "Other" and "General" are never offered as an area of the car.
- **What the pages do not say.** Nothing names a fault a model is "known" for, and there
  are no pages per model generation: the fitment rows are too wide (1975 to 2026 on many
  parts) to split a model honestly. There are no model photographs.
- **Job lists** (`/kits`, `/kits/<job>`). A job is a fixed list of roles in `lib/kits.ts`
  ("brake pads", "brake discs"). The page asks for a make, then a model, then searches the
  live catalogue for new parts for each role (`make`, `q = model + role`, `condition=NEW`).
  A result is kept only when its own title places it in the role's category
  (`placeByTitle`), so a pad wear sensor is never offered as brake pads, and a search the
  API loosened is not used. A role with nothing in stock offers an alert and a link to
  used parts. The page says it is a way to find parts: no kit price, no claim the parts
  were chosen to work together, no claim that any fits. The make and model are in the
  address so a list can be shared; only the bare address is indexed. A saved vehicle is
  offered as a link ("Use my Toyota Land Cruiser") and never applied.
- **Guides.** Six buying guides ship in `lib/guides.ts` and are listed first on `/blog`.
  A post published in the admin console under the same address replaces the built-in one.
  A guide may describe how listings work and what is true of car parts in general; a unit
  test rejects a guarantee, a price, a delivery time or "tested". Category pages point to
  the guides written for their group (`guidesForGroup`).
- **Links inside a guide** are now the storefront's own links (`storefrontPath`), so
  "/blog/...", "/search" and "/buyer/search" all stay inside the storefront. They were plain
  anchors, which sent "/blog/..." to the site root, where nothing answers.
- `/kits` is a new top-level address: it is in the root-path redirect list in
  `nginx/nginx.conf` and `nginx-local.conf`, so the nginx reload in `update.sh` is needed.

Unit tests: `tests/browsing.test.ts`, `tests/category-placement.test.ts`. Journeys: "makes
and models", "a job list", "guides".

## 2026-12-25 reach: Arabic, chassis number, installable app

**Two languages (`lib/i18n/`).** English is the source. `messages/*.ts` holds one file per
area (`shell`, `part`, `listing`, `checkout`, `account`), each with an English object and an
Arabic object typed to have the same keys, so a missing Arabic text is a type error.
Client components read messages with `useT()` (`client.tsx`), server components with
`await getT()` or a `t` prop (`server.ts`); functions in `lib/` that build buyer text take an
optional last `t` that defaults to English, which is why the older unit tests did not change.

- **The flag.** `NEXT_PUBLIC_ARABIC=1` at build time switches Arabic on (in production:
  `STOREFRONT_ARABIC=1` in `.env`, then rebuild the storefront image). Without it
  `getLang()` returns English without reading a cookie, the switch draws nothing, and pages
  are cached exactly as before. With it, the root layout reads the `pb_lang` cookie, sets
  `<html lang dir>`, and every page renders per request.
- **The switch** (`LanguageSwitch`) is in the footer and the phone menu. It sets the cookie
  and refreshes; there are no `/ar/` addresses, and `metadata` and JSON-LD stay English.
- **What stays English:** part titles and descriptions, category, make, model and brand
  names (the fourteen category groups do have Arabic names, `groupLabel`), all but the six
  Gulf country names, the currency names, the printable order document, text that goes
  into the support system (ticket subjects and the parts-list message), and the policies, guides and campaign page, which `EnglishOnly` wraps in a
  left-to-right block under a one-line notice. On listing and part pages the header tells
  an Arabic reader that part names are in English.
- **Arabic search** (`arabic-search.ts`). A search with Arabic letters is read into the
  English the catalogue is written in before it runs, in the search field and again on the
  results page for links: "فحمات فرامل تويوتا كامري" becomes "brake pads Toyota Camry". The
  list holds the words Gulf parts counters use beside the standard names, the makes, and
  the common models. Part numbers and years pass through; small words are dropped; a word
  the list does not know is left out.
- **Right-to-left.** The layout already used logical spacing. Arabic text gets no letter
  spacing (`:lang(ar)` in `globals.css`), numbers, prices and part numbers stay in Western
  digits inside `ltr-isolate`, and the menu sheet opens from the right.
- **Review before launch.** `npm run i18n:sheet` writes every message, English beside
  Arabic, to `tmp/arabic-review.csv`. `tests/i18n.test.ts` checks that Arabic never uses a
  placeholder its English lacks and that no Arabic value is a copy of the English.

**Chassis number (`lib/vin.ts`, `ChassisLookup`).** On the garage page a buyer can type the
17-character chassis number. It is read in the browser and never sent: characters 1 to 3
give the make from a table of maker codes (308 checked against the public NHTSA reference,
the rest are codes for cars built outside North America), character 10 gives the model year
for North American and Asian-built cars and the Volkswagen group, and character 9 is
checked where it is compulsory (North America, China), so a mistyped number is refused.
The reading pre-selects the make in the vehicle picker, and the year when the chosen model
has exactly one of the years the number can mean. The buyer chooses the model and engine:
the page says the number does not state them. A code several makes share (Jeep, Dodge,
Chrysler) asks which. A make we do not list is named, with a link that puts the number in
the help form. The number is saved with the vehicle on the device only, as before. A
number typed in the search field can be carried to the garage through the tab's storage,
never in the address.

**Installable app.** `app/manifest.ts` serves the manifest at `/buyer/manifest.webmanifest`
(scope and start `/buyer/`, icons in `public/icons/`). `public/sw.js` is the service worker,
registered by `AppInstall` in production builds only: on a page load that fails because the
device is offline it shows `public/offline.html` (English and Arabic), and it touches no
other request and stores no part, price or account page. The footer's "Install the app"
opens the browser's own install prompt where there is one and says how on an iPhone; the
site never opens a prompt by itself. `NEXT_PUBLIC_APP_INSTALL=0` (`STOREFRONT_APP_INSTALL=0`
in `.env`, then rebuild) removes the link and unregisters the worker from devices on their
next visit. Nothing in nginx changes: `/buyer/` already reaches all four files.

**Journeys.** `tests/preview/regression.mjs` has one journey for each: the chassis number
(read, refused when mistyped, never in a request or an address), Arabic (the switch,
right-to-left, an Arabic search, no page wider than the phone, and, on a build with Arabic
off, that the cookie alone changes nothing), and install (manifest, icons, worker, the
offline page). The harness now answers the enrichment "prewarm" beacon itself: with
requests intercepted, Chrome never completes a redirected beacon, and six of them hold
every connection to the site. A plain browser does not do this.

## 2026-12-25 trade desk: company details, quotes, order document

- **Trade account** (`/account/trade`, `lib/trade.ts`): a signed-in buyer gives the company
  name and, if they have them, the trade licence and tax registration number. Staff approve it
  in the admin console. Approval changes no price. The page shows "Being checked", "Approved"
  or "Not approved" with any note from staff.
- **Quotes.** `PartsListForm` (the workshop list at `/support/parts-list`) now also keeps the
  list as a quote when the buyer is signed in (`POST /trade/quotes`), before it sends the
  team's message, whose subject then names the quote. The form has a "Your reference" field.
  A guest's list is sent as before, with a line inviting them to sign in next time.
- `/account/quotes` lists quotes; `/account/quotes/[id]` shows each line as typed, the listing
  found for it, and today's price and stock read from the live listing (`fetchLivePart`), not
  the price kept with the quote. "Add N to cart" adds every line in stock, one at a time, and
  says how many went in. A line with no listing says the team is looking for it.
- **Order document** (`components/OrderDocument.tsx`, on the order page): the approved
  company's name, tax number and trade licence, and "Print or save as PDF". The site header,
  footer and account menu carry `print:hidden`, and `globals.css` takes fixed bars off paper.
  It is an order summary and says so in print: it states no supplier tax number and no VAT.
- The preview gateway answers `/trade/account` and `/trade/quotes` (matching among the
  fixtures). Journeys: "trade desk: a company applies…" and "an order prints as a document…".
- Local journeys: start `next start` and the gateway as background jobs of the tool, not with
  `&`; a server started with `&` was stopped mid-run and looked like nine failing journeys.

## 2026-12-25 alerts, order look-up and buy again

- **"Tell me when one arrives"** (`components/AlertButton.tsx`): on a search that finds nothing
  (both empty states of `/search`) and on a sold-out part page. It keeps the search, or the
  sold part's number, as an alert on the buyer's account (`POST /alerts`). A guest gets "Sign in
  to be told when one arrives" and returns to the same page after signing in. `/account/alerts`
  lists and removes alerts; "Alerts" is in the account menu.
- **Order look-up.** `/account/purchases` shows a guest "Find your orders": the mobile number
  the order was placed with, a texted code (`PhoneSignIn`), then every order for that number.
  There is no look-up by order number alone: an order number can be guessed, a text cannot.
- **Buy again** (`components/BuyAgain.tsx`) under each part of a past order. It reads the
  part's live record: with a unit on sale it adds it to the cart, otherwise it links to a
  search for the part's number ("Find this part again"). The order's old snapshot never decides.
- The preview gateway answers `/alerts` from memory. Journeys: "tell me when one arrives…",
  "orders are found with the mobile number…", "a past order offers to buy a part again…".

## 2026-12-25 sign in with a mobile number and a code

`/login` opens on `PhoneSignIn` (`components/PhoneSignIn.tsx`): a mobile number, "Text me a
code", then the six-digit code (`OtpCodeInput`, the same as checkout). No password. Email and
password stay one press away for buyers who have them. `useAuth` gained `requestPhoneCode` and
`verifyPhoneCode`. The number is sent as typed and the API reads it (UAE by default, any
country with its code). After the code is sent the page shows the masked number only.

A buyer who checked out as a guest and then signs in with the same number finds those orders
in the account: the API links the account to the checkout customer for that number.

The preview gateway answers `/auth/phone/request` and `/auth/phone/verify` (the code is always
`123456`, nothing is texted). Journey: "sign in with a mobile number and a code, no password".

## 2026-12-25 vehicles and saved parts follow the account

A signed-in buyer's garage and saved parts are kept on the account as well as on the device.
The device list is still what every page reads, so nothing changes for a guest or offline.

- `lib/account-sync.ts` holds the rules as pure functions: `planGarageSync` and
  `planSavedPartsSync`. Something on the device the account has never held is sent to it.
  Something the account once held and no longer does was removed on another device, so it is
  removed here and not put back. A vehicle carries the account's id (`serverId`); saved parts
  use the device key `pb360_watchlist_synced_v1` (the part ids the account last held).
- `GarageProvider` and `WatchlistProvider` run the join once the buyer is signed in (and on each
  page load while signed in), then send each add, rename and removal to `/garage` and
  `/saved-parts`. A failed request is silent: the device list still works and the next page
  load joins again.
- A VIN typed in the garage stays on the device and is never sent.
- The garage, saved-parts, account, sign-in and sign-up pages now say where things are kept.
- The preview gateway answers `/garage` and `/saved-parts` from memory, per account, and
  `/__preview/state` shows them. Journey: "an account carries saved parts and vehicles from one
  device to another". A journey must not call `reset`: journeys run three at a time and share
  the gateway.

Still on the device only: recently viewed, recent searches, currency, country and the cart.

## 2026-12-25 certainty on the part page

- **Delivery default.** `resolveShippingCountry` (`lib/shipping-destination.ts`) falls back to
  `destinationForTimeZone`: a device set to one of the six Gulf time zones gets that country as
  the delivery default, so it sees the delivery price and time without choosing. `/api/geo`
  answers no country in production (no network in front of the site reports one). The guess is
  shown and not saved; other time zones still ask.
- **Origin in one sentence.** `describeOffer` returns `meaning` ("Made for the vehicle maker
  and taken off a vehicle.", "Made by Lemforder, not by the vehicle maker."), printed under the
  condition line in `BuyBox`. Null when the origin is unknown or the listing contradicts itself.
- **Before you buy.** `BuyerProtection` replaces the returns line in `BuyBox`: a WhatsApp fit
  check (`fitCheckMessage` in `lib/protection.ts` names the part and leaves the chassis number
  for the buyer to type), the returns sentence (`RETURNS_SENTENCE`, one source for every page),
  and how to pay for the chosen country (card; Tamara in the UAE and Saudi Arabia; cash on
  delivery when the admin switch is on and the country is the UAE).
- **Warranty** is not stated. `WARRANTY_BY_CONDITION` in `lib/protection.ts` is null for new and
  used until the owner sets terms and the policy page carries them.
- **Other listings of the part.** `SamePartSummary` streams a line under the price panel
  ("2 other listings of this part, from AED 220.31") that links to the list further down. It and
  the list share one request-cached selection (`relatedParts` in `RelatedPartsSection.tsx`).

Not built, and why: a delivered price on result cards (one quote request per card); a grading
standard for used parts (the catalogue carries no grade); Tabby (no merchant account). Tests:
`tests/certainty.test.ts`.

## 2026-12-25 listing defects a buyer could see

Found on the live site on 2026-12-25; the reasons are in `docs/decisions.md`, same date.

- **Part numbers.** `ownNumber` (`lib/part-view.ts`) shows a stored number only when
  `usablePartNumber` (`@repo/catalog-contracts`) accepts it: it has a digit, or is a maker's
  hyphenated letter code ("MZAB-DEMR"). 4,833 live parts held the word "USED" in the number
  field. When no field is usable, the number written in the title (`partNumberInTitle`) is
  shown under the plain label "Part number". Reference numbers are filtered the same way.
- **Names.** `partName` appends the side and position (`partPosition`) when the title does not
  state one: from the `position` field, else from the part's slug, which was made from the
  vendor's own description ("track-control-arm-frt-right" gives "front right"). Both sides
  named means no side; "left hand drive" is not a position. A brand repeated after a dash is
  dropped.
- **Vehicles table.** `lib/vehicle-rows.ts` orders the rows: the buyer's active vehicle, then
  the vehicle the title names, then newest first. Rows are never added or removed. The data
  itself can still be too wide (one control arm lists 1975 to 2026 models); that is a
  fitment-data fault this ordering does not correct.
- **Related parts.** Two candidate pools (`getRelatedCandidates`): a search for the part's
  number, and the part's category with its main vehicle make. The shared scorer keeps a
  candidate only for a shared number, or a shared category (or system) plus a shared vehicle.
  The page shows "Other listings of this part" (same number) above "Related parts". With
  nothing related, nothing is shown.
- **Category, brand and vehicle pages** open on `sort=recommended` (`taxonomySort`), offered
  as "Recommended" in `SortSelect`. See [[api]] for what the order is. An API without it
  answers newest first, so the storefront can be released before the API.
- **All parts.** `/search` with no keyword also opens on `sort=recommended` (2026-12-27).
- **Brand filter.** `isBrandChoice` keeps part numbers and whole listing titles out of the
  brand list (`cleanFacets` in `FilterSectionsClient.tsx`).

Tests: `tests/listing-defects.test.ts`, built from the live examples.

## 2026-12-24 storefront redesign

This section is current. Where an older dated section below disagrees on look, wording or component
names, this one wins. Tokens, photo sources and copy rules: [[../DESIGN_SYSTEM]], "Buyer storefront"
and "Buyer photography".

**One reading of a part.** `lib/part-view.ts` turns an API part into what a card, product page, cart
line, saved part and checkout line show: name, number and its label, condition, origin. A missing
value is left out. Placeholder values ("General", "Unclassified", "undefined", raw ids) never reach
the page. A number is called an OE number only when the listing's part type supports it; the same
rule now applies to the `<h1>` built in `packages/catalog-contracts/src/seo/metadata.ts`.

**Foreign titles** (2026-12-25). Some vendor titles are German or Italian. `partName` puts a leading
"Für" into English wherever a name is shown. The breadcrumb, browser-tab title, description, share
titles, image text and structured data come from `partNameCore` in catalog-contracts, which drops
that leading word instead (see [[../packages/catalog-contracts]]). The page address is stored with
the part and keeps `fur-`. `readsAsEnglish` keeps titles that are foreign throughout out of the
homepage's "Just added"; those parts stay on sale and in search. It is a short word list for the front
page, not the import's stricter `looksLikeEnglishTitle`.

**What can be bought.** `lib/purchase-action-policy.ts` decides which buttons a product page shows.
Buying is blocked by: no stock, a listing whose title and condition contradict each other, no
delivery to the country, a freight quote, or a vehicle the part does not fit. An unknown fit does
not block; the page asks the buyer to match the number. Prices are printed as the API sends them.

**Fit** (`lib/fitment.ts`): "fits" needs an approved source and a chosen vehicle. Everything else
reads "Match the number on your part".

**Vehicle.** `VehiclePickerSheet` opens from any page. The vehicle, currency, saved parts and
condition live on the device. Their hooks return the server's values until React has matched the
page (`lib/use-hydrated.ts`); without that, late parts of a page fail to match and are redrawn.

**Phone first.** Below 1024 px the bottom of the screen always holds the next step, and only one bar.
`MobileTabBar` (Home, Browse, Garage, Saved, WhatsApp) is on every page except a part, a cart with
parts in it, and checkout. There `StickyBuyBar`, the cart total, or the order button take its place.
`lib/page-kind.ts` decides. `MobileTabBar` also renders the space that keeps the end of a page clear of
the bar. The logo row scrolls away and the search field stays; on listings `ListToolbar` (filters, sort)
stays under it. The floating `WhatsAppButton` is desktop only. Sizes and rules:
[[../RESPONSIVE_SYSTEM]], "Buyer storefront on a phone".

**Search.** `SearchBox` is the one search field. `lib/search-draft.ts` keeps what was typed.
`SearchFailureTracker` reports a search with no result.

**Outages.** `lib/catalogue-down.ts` separates "no such page" (404) from "the API did not answer"
(500 and `app/error.tsx`). Before, a short outage returned 404 for real parts and categories.

**Private details.** A VIN, phone number or address goes to the support form through
`lib/private-handoff.ts` (session storage), never through a URL. `lib/journey-tracking.ts` sends the
separate events for a failed search, a fit question and a quote request, without those details.

**Workshops.** `/support/parts-list` takes up to 50 rows, or a pasted list, and sends one support
ticket. It sits under `/support` because nginx only passes known root paths.

**Checkout** is two steps, details then review: see [[../CHECKOUT_GUEST_FIRST]].

**Returns** say 14 days everywhere, as the published policy does. The old cart note said 30.

**/luxury** uses the shared components. The "Up to 70% below" claim is no longer printed because
nothing in the catalogue supports it. WhatsApp is in the bottom bar on phones and a floating button on desktops there too.

**Removed:** `HeroSearch`, `CategoryIcon`, `SourcePill`, `ConditionBadge`, `PaymentBadgeRow`,
`components/atelier/`, three `components/luxury/` parts and `lib/sanitize-html.ts` (descriptions are
now plain text, `lib/description-text.ts`).

### 2026-12-24 sold-out parts

A part whose offers have all sold out opens as a page that says "Sold out" and links to similar
parts. It is `noindex` and not in the sitemap. Before, it was "We can't find that page", and search
still listed 1,541 such parts from index entries written before the stock rule (2026-12-21). The page
asks the API with `soldOut=1` (`getPartById` in `lib/part-resolve.ts`); without it the API still
answers 404, which is how the cart, saved and recently viewed parts drop a sold part. A part whose
offers were withdrawn stays a 404.

### Local preview and tests

| Command (in `apps/buyer-marketplace`) | What it does |
|---|---|
| `npm run preview:gateway` | Port 4010. Reads the public catalogue; answers cart, checkout, SMS, payment, support and advertising itself, so nothing reaches the live shop. Marked test parts only. |
| `npm run dev`, or `npm run build` then `npm start` | The site on port 3000, at `/buyer/` |
| `npm test` | Offer, fit, parts-list and private-detail rules |
| `npm run test:preview` | The buyer journeys in a real browser. Needs both programs above. |

`.env.local` (not committed) must point the API and image addresses at port 4010 and set
`NEXT_PUBLIC_LOCAL_PREVIEW=1`, which leaves the tag manager and ad pixels out of the page.

### What the API does not provide yet

| Missing | What the page does meanwhile | Smallest change |
|---|---|---|
| Seller name on an offer | Offers are told apart by condition, price and dispatch time | A public display name, if the owner wants it shown |
| Brand and maker number on a cart line | Read from the title and part type | Add both to the cart part |
| A sold part's page | A part with no stock returns 404 | Return the part with `sold: true` |
| Returns, messages, saved-part sync, guest order lookup | The support form or WhatsApp | One endpoint each |
| A multi-line parts list | One support message holding every row | A quote request with rows and an idempotency key |
| Photo identification | WhatsApp | An upload on the support ticket |

Search also finds fewer listings for a number typed with spaces or dashes when the number is only in
the title (17118743664: 3 listings plain, 2 with separators).

## Ecommerce dataLayer contract

The buyer app emits the GTM ecommerce events `view_item`, `add_to_cart`,
`begin_checkout`, and `purchase` through `lib/ecommerce-tracking.ts`.
Product, cart, and checkout events use the API-backed canonical part ID/title
and convert offer prices into the currency the buyer is viewing or will be
charged in. Add-to-cart is emitted only after the cart POST succeeds.

The success page never builds a purchase from URL parameters or stale browser
history. It polls the authorized order endpoint and emits only the
server-produced `ecommerce` payload returned for a paid, successfully settled
order. A localStorage marker keyed by the backend transaction ID prevents the
same browser from pushing the purchase again on refresh; downstream GTM/GA4
should also use `transaction_id` as its idempotency key.

## Known feature areas

- Search, filters, and pagination — see [[../SEARCH_OVERHAUL_AUDIT_AND_PLAN]] and phase audits for the current implementation and its history.
- Quick-filter navigation - recently converted from scrollable pills to nav-bar dropdowns (QuickFilterRow).
- Taxonomy-page filters - category, system, brand, make, and model landing pages reuse
  the shared staged filter drawer and quick-filter row. The taxonomy node remains pinned in
  the browse query, refinements stay on the current taxonomy URL, and pagination preserves
  those query parameters instead of sending buyers to /search.
- WhatsApp chat: a floating button on desktops, a tab or an icon in the bottom bar below `lg`
  ("Phone first" above).
- Branded favicon — `app/icon.svg`, `app/favicon.ico` and `app/apple-icon.png` use
  the Hex P symbol on petrol (see [[../brand/partsbazar360-logo]]). The header and
  mobile drawer show the horizontal lockup from `public/brand/`, referenced with the
  `/buyer/` base path.

## 2026-12-12 search: product brand read from the typed text

When the API returns `brandReading` ("brembo brake pads", "lemfoerder"), the search page shows:

- a brand chip beside the part chip, and beside the vehicle chip when a vehicle was read too
  (`ActiveFilterChips`, `brandReading` prop). Removing the brand chip searches `brandReading.text`
  (the vehicle words and the part); removing the part chip searches the words that were read;
  a brand typed alone gets the brand chip only;
- `SearchReadAsBrand` (`components/SearchNoMatch.tsx`): what was read, that the results are
  parts listed under the brand or naming it in the title, any word that only orders the results,
  and the "as typed" link. With both readings the vehicle note comes first without its link
  (`asTyped={false}`);
- `SearchNoBrandMatch` when nothing is listed under the brand: each wider search the API
  offers with its count ("Any brand, for BMW 5 Series (F10) · 19 parts"), and a sourcing link.
  It is checked before `SearchNoVehicleMatch`.

The brand chip is not the Brand filter: the filter (`brand=` in the URL) stays a separate,
exact choice, and when one is set the API reads no brand from the text.

## 2026-12-11 search: vehicle read from the typed text

When the API returns `vehicleReading`, the search page shows:

- two chips instead of one (`ActiveFilterChips`, `vehicleReading` prop): the vehicle
  ("Mercedes-Benz S-Class (W222)", removing it searches the part alone) and the part
  ("“headlight”", removing it searches the vehicle words alone);
- `SearchReadAsVehicle` (`components/SearchNoMatch.tsx`): what was read, that the results are
  parts listed for the vehicle and not a fit check, and a link to search the words as typed;
- `SearchNoVehicleMatch` when nothing is listed for the vehicle: the same part for the make and
  for any vehicle with counts, and a sourcing link.

The note also says which words only order the results (a typed year; "oem", "genuine"), and
says "under Best match" when the buyer has chosen another sort. The page heading and URL keep
the search as typed.

## 2026-12-10 header condition control (All / New / Used)

- `components/ConditionControl.tsx`: `ConditionControl` (the header control, second header row,
  same on phone and desktop), `ConditionListingSync` (rendered by `app/search/page.tsx` and
  `TaxonomyLanding.tsx`; keeps the page and the choice in step) and `AllConditionsLink` (empty
  listing with a condition filter: "n parts are listed in other conditions").
- `lib/condition-context.tsx`: `ConditionPreferenceProvider` in the root layout. Device key
  `pb360_condition_v1` (`NEW`, `USED` or absent).
- Entry points that carry the choice: header search and `HeroSearch` (not for a possible part
  number, `mayBePartNumberQuery`), header category links and "See all", the menu's "Shop all
  parts", and the vehicle picker's shop link.
- On phones the second header row wraps: vehicle and condition on one line, the category rail on
  the next.
- Rules and the reasons for them: `docs/decisions.md`, same date.

## 2026-12-10 partial part numbers

The "No listing carries …" state on the search page shows `SearchNumberSuggestions`
(`components/SearchNoMatch.tsx`) when the API returns `numberSuggestions`: "Listed numbers that
start with 52119604", one button per number with its part count.

## 2026-12-10 condition words in a search

`app/search/page.tsx` calls `readConditionFromQuery` before fetching. When the search names one
condition and the buyer has not set one (and `synonyms` is not `off`), it redirects to the same
URL with the word removed, `condition` set and `was` holding the search as typed.
`SearchReadAsFilter` shows the note and the "as typed" link (which sets `synonyms=off`). `was` is
not carried by filter, sort or paging links, so the note shows only on the first page after the
redirect. To change which words are read, edit `CONDITION_PHRASES` and the guard lists in
`packages/catalog-contracts/src/query-condition.ts`.

## 2026-12-10 price filter currency

`FilterState` carries `priceCurrency`. `useStagedFilters` sets it to the display currency
(`useCurrency`) when the buyer first types a range; `filterStateToHref` writes it to the URL only
when a range is set; `priceFilterLabel` and `priceStateLabel` show it ("Price AED 100-500"); the
inputs read "Min (AED)" / "Max (AED)". The search page and the landing pages forward the
parameter to the API. Removing the price chip or clearing filters removes it.

## 2026-12-10 home entry points and phone header

- `app/page.tsx` section III: vehicle makes from `getTaxonomy({ kind: "make", indexableOnly:
  true })`, largest first, linking with `makePath`; then parts brands from the brand facet,
  filtered with `isMeaningfulBrand` and `isVehicleMakeName`. Do not go back to
  `facets.brands.slice(0, 16)`: that list is alphabetical and starts with stray values.
- Section V and the footer and menu links send trade buyers to
  `/support?category=GENERAL&subject=Trade enquiry: parts list` (`TRADE_ENQUIRY_HREF`). Replace
  the target when a trade account exists.
- `Header`: account icon on every width, watchlist icon from 360 px (`min-[360px]:flex`).
- Search toolbar: the result count no longer shrinks; the sort control does.

## 2026-12-10 category pages: sort and empty state; search breadcrumbs

- `TaxonomyLanding` shows `SortSelect` (newest, price low to high, price high to low) and passes
  `?sort=` to the listing query through `taxonomySort` in `lib/taxonomy.ts`. `SortSelect` takes a
  `path` (default `/search`) and `keyword={false}` to drop "Best match".
- A landing page whose active filters leave nothing renders an empty state with "Clear
  filters" and a noindex meta tag. A node with no listings and no filters is still a 404.
- The search page renders `Breadcrumbs` from `lib/search-crumbs.ts`.
- On phones the landing toolbar shows Filters and Sort only; the "Refine these listings" label
  is hidden below `sm` because it was cut to "REFI…".

## 2026-12-10 brand and number labels

`ProductCard` and `BuyBox` take the words beside a part's brand and number from
`partIdentityLabels(partType, brand)` in `@repo/catalog-contracts`. "Genuine make", "Original
make" and "OEM no." appear only when the part type says genuine or used genuine and the brand is
a vehicle manufacturer or absent; otherwise "Brand" and "Part no.". Do not add a local default
that claims genuine. The provenance filter is titled "Genuine / Aftermarket" (`FILTER_GROUPS` in
`lib/filter-params.ts`); its parameter is still `partType`.

## 2026-12-10 search: "Also searched" note

When the API reports `synonyms`, the search page shows "Also searched: hood for “bonnet”." with
a link "Use my exact words only", which adds `synonyms=off` to the URL. With it off the page says
so and offers "Include other names for the same part". The parameter is carried through filter,
sort and paging links like the other search parameters (`SearchAlsoSearched` in
`components/SearchNoMatch.tsx`).

## 2026-12-10 search: no-match and adjusted states

`components/SearchNoMatch.tsx` renders what the API's `relaxation` object says:

- `SearchAdjustedNotice`: results are for an adjusted query ("No listing matches “hedlight
  toyota”. Showing results for “headlight toyota” instead." or "No listing mentions
  “cybertruck”…"). The adjusted query is a link that makes it the search.
- `SearchNoMatch`: nothing matched. It names the words no listing mentions, or says the words
  never appear together, or that the vehicle or filters are the reason, and offers "Closest
  searches" with counts, "Show N parts without your vehicle / without filters", the sourcing
  request and "Clear".
- The old "No exact matches, showing related parts" banner is gone.
- A response with `searchFailed` is treated like a failed request ("We couldn't load results").

Part-number-only queries keep their own zero state ("No listing carries …").

## 2026-12-10 vehicle picker and vehicle bar

- `VehiclePicker` steps are Make, Model, Year, Engine. It calls `/vehicles/models/:id/years` and
  `/vehicles/models/:id/years/:year/configurations`. Each engine option is one stored
  configuration and shows its part count; an entry with no engine or trim reads "Engine not
  specified", and an entry from a multi-year range says so. A year with one entry selects it.
- The saved vehicle keeps the configuration's own generation name and year range.
- `VehicleScopeLink` (the "show the N listed for your vehicle" bar) also renders on category,
  system, brand and make landing pages. Its link goes to `/search`, so landing-page URLs and
  canonicals never carry a vehicle parameter.
- Copy no longer promises that every listing is checked: home ("Set it once. See what is listed
  for it."), the picker footer and the garage intro.

## 2026-12-10 search: condition filter, vehicle mode, part-number states

Audit and plan: `docs/audits/SEARCH_NAV_AUDIT_AND_PLAN_2026-12-10.md`.

- **Condition** is a filter group (first in the quick row and the drawer) with the URL parameter
  `condition`, on search and taxonomy pages. It appears only when the API returns condition
  counts.
- **Vehicle mode** (`?vehicleConfigId=`) keeps the query, filters, sort and page size. The heading
  reads "Parts listed for your vehicle", not "fit": the listing is catalog compatibility entries.
  The banner states that parts without fitment data are not listed there. "Show all parts" removes
  only the vehicle.
- **`VehicleScopeLink`** appears on a search that is not narrowed to a vehicle when the garage
  has an active one. It shows how many of the current results are listed for that vehicle and
  links to the narrowed search. The vehicle is offered, never applied silently, because most
  listings have no fitment data.
- **Part numbers:** when the API reads identifiers out of the query the page shows them ("Read as
  part number: 5211960481"). A number-only query with no listing gets its own empty state instead
  of "related parts".

## 2026-12-08 Atelier storefront redesign (replaced 2026-12-24)

The storefront moved to the "Atelier" design language and a golden-ratio proportion system:
see [[../brand/luxury-landing-design-system]] for tokens, maths and what was verified. Buyer-only
token overrides live in `tailwind.config.cjs`; type translation rules in `app/globals.css`; shared
editorial primitives in `components/atelier/atelier.module.css` (used by /luxury, the homepage,
footer and `TaxonomyLanding`). `ProductCard` shows provenance as one tracked text line instead of
`ConditionBadge`/`SourceBadge` pills (the badges still exist for the PDP and elsewhere).
The homepage feed over-fetches 24 newest listings and leads with genuine parts that have a real
photo.

## 2026-12-08 /luxury TikTok campaign landing page (layout replaced 2026-12-24)

`app/luxury/page.tsx` is the landing page for the TikTok luxury-brands campaign
(Mini, Cadillac, Maserati, Bentley, Audi, plus Land Rover and Jaguar as
secondary tiles). Config lives in `lib/luxury-campaign.ts`; client pieces in
`components/luxury/`.

- **URL.** The app serves it at `/buyer/luxury/`; nginx 301s the clean `/luxury` (and
  `/luxury?brand=…`, query string kept, so `ttclid` survives) there, via the root-path
  allowlist in `nginx/nginx.conf`. A new top-level buyer route must be added to that
  allowlist or its clean URL 404s.
- **noindex, follow.** Paid-traffic page; `/vehicles/<make>` stays the indexable
  version of the same inventory.
- **All stock data is live.** Brand counts and photos come from the same
  `getTaxonomyListings` page-1 fetch `/vehicles/<make>` makes, so the numbers
  match the brand page. Model chips are curated (the model taxonomy has parse
  artefacts like "Flying", "F") and only render when the model node exists.
- **`?brand=<make-slug>`** moves that brand first, marks it "Your brand",
  pre-selects it in the part finder and scopes the hero mosaic and "Just in"
  rail to it, so each ad group can deep-link its own brand.
- **WhatsApp enquiries never touch our servers**: `luxuryWhatsAppHref()` builds a
  `wa.me/971588443114` link with brand/model/year/part/VIN pre-filled and a
  "(via TikTok · luxury parts page)" tag for the sales team.
- **Tracking:** every WhatsApp link carries `data-pb-ad="whatsapp"`, so the
  shared advertising listener sends Contact to Meta/TikTok/ChatGPT Ads. Other
  clicks push a GTM custom event `luxury_lp_click` (`lp_action`, `lp_brand`,
  `lp_detail`) from `[data-lp-click]` elements. No UTM pass-through on internal
  links: GA4 would start a new session on every tile click.
- The global floating `WhatsAppButton` hides on `/luxury*`; the page has its
  own sticky mobile bar (Shop parts / WhatsApp us).
- The headline saving claim is the `SAVING_CLAIM` constant. Payment copy names
  Card and Tamara only: Tabby is not integrated even though the ad creatives
  show its badge.

## 2026-12-24 lighter listing photos

`lib/listing-image.ts` builds every listing photo address. eBay photos are asked
for as WebP under `/images/g/<id>/s-l<width>.webp`, whichever way the feed named
them; `PartImage` falls back to the seller's own file and then to the
placeholder. On a part page the browser chooses between 640 and 1600 px from
`STAGE_SIZES`, and the thumbnails and neighbouring photos wait until the main
photo has settled (`onSettled`). The enlarged view still opens the original.

## 2026-10-12 listing image delivery

Buyer listing images continue to use the same `/img-proxy/` URLs. Requests for
the private listing-photo bucket, in its approved folders, are routed by
Nginx to the internal [[private-image-proxy]] service; other third-party image
hosts continue through the existing proxy. The private source bucket is not
made public.

## 2026-08-26 buyer policies and blog CMS

The buyer app now exposes /return-policy, /shipping-policy, /terms, and /blog
(all rendered under the app's /buyer base path). Return policy content carries
the production 14-day return statement plus eligibility, inspection,
shipping/refund, seller-responsibility, and contact clauses. Terms provide
general marketplace, order, acceptable-use, liability, UAE-law, and contact
clauses and should receive qualified UAE legal review before being treated as a
final legal agreement.

The shipping-policy page reads GET /policy/shipping. The API keeps the order
cutoff at 2:00 PM Gulf Standard Time (GST, UTC+4), derives handling days from
active offer/profile data, and falls back to the verified production listing
statement of three working days during a rolling schema transition. The live
production listing copy also identifies DHL, FedEx, and Aramex and worldwide
delivery to most countries.

The public blog is published-only: /blog and /blog/<slug> consume GET
/blog/posts and GET /blog/posts/<slug>. The admin portal's /blog CMS uses
authenticated admin CRUD endpoints to create drafts, edit slugs/content/SEO
fields, preview, publish, and delete posts. Blog bodies are stored as text.
The storefront renders simple headings, lists, and inline `[label](/path/)`
links as HTML elements. The shared blog-link parser accepts root-relative
paths and PartsBazar360 URLs, preserves queries and fragments, and displays
unsupported markup as text.

## 2026-10-09 buyer evidence and delivery states

The PDP fitment checker reads the API's decision for the selected vehicle and
clears the prior verdict while a new vehicle is checked. Compatibility-table
and broad MVL vehicle rows remain advisory; a green exact-fit label requires an
approved relationship source. Buyer DTOs omit seller identity, feed tags,
seller SKU, donor VIN/stock/location and internal fitment provenance.

Cart/checkout shipment labels are opaque and stable across cart and quote
responses. Unsupported, freight and explicit special-handling states show no
chargeable delivery total and prevent payment. Cart and checkout now store each
line's intended vehicle, show the server's current review decision, and require
acknowledgment only for no-vehicle or unverified lines. Checkout acknowledgments
survive a refresh only when a fresh validation returns the same opaque
fingerprint; a changed address, vehicle, coupon, currency, provider, price,
stock, shipping quote or fitment policy invalidates the saved choice. One PDP
purchase context drives desktop offer actions and the sticky mobile bar
(`lib/purchase-action-policy.ts`). Since 2026-11-18 it always shows **Add to
cart** and **Buy now** unless something definitely blocks the purchase: no
delivery to the chosen country, a freight or specialist-review quote, or a
known conflict with the selected vehicle. A missing destination shows "+
shipping at checkout", and an unconfirmed fitment (no vehicle, or a result
still loading) shows a short note under the buttons; checkout re-quotes
shipping and requires the server acknowledgment for those lines. The default
destination is the saved country, else the geo-detected country when it is in
the shipping list. PDP add/buy
actions send the selected canonical vehicle configuration to the cart;
adding the same offer for another vehicle creates a separate line. Cart review
and checkout continue to rely on server validation rather than this display
policy. PDP shipping quotes remain part-level, and device QA is still required
before release.

- Guest-first checkout — SMS verification normally happens before
  delivery/payment; no password or login is required. Drafts survive refresh
  and payment failure, OTP supports paste/autofill/auto-submit, and account
  creation is offered only after payment. The temporary
  `CHECKOUT_OTP_BYPASS=1` deployment flag skips only this checkout challenge.
  See [[../CHECKOUT_GUEST_FIRST]].
- Checkout phone country codes are generated from libphonenumber-js metadata,
  so the selector includes every supported country/territory and validates
  local numbers against the selected calling code during normal OTP checkout.
  With CHECKOUT_OTP_BYPASS=1, the challenge is hidden and any non-empty
  phone-like value is passed through for recording without country/length
  validation; local input still receives the selected calling code.
- Checkout coupon entry — buyers must enter and apply a coupon code on the review step; the API revalidates it before payment.
- Cart shipping estimates are available to guests. The selected country is
  persisted immediately and carried into checkout, including restored checkout
  drafts; changing it invalidates the previous quote and refreshes shipping.
- Responsive/device handling — see [[../RESPONSIVE_SYSTEM]].
- Buyer-local state (garage, recently viewed, etc.) is kept device-local — see dev-workflow memory for the specific storage keys.
- Fitment badges show positive or incompatible states only; the uncertain state no longer renders a warning pill. Compatibility tables remain the source-agnostic vehicle evidence view.
- **PDP image gallery** (`ImageGallery.tsx`) deduplicates seller photos by normalising eBay size
  tokens and stripping query-param tracking variants; also filters SVGs defensively.
- Search and PDP image payloads exclude legacy `/api/search/parts/:id/catalog-image/:index`
  paths. Those paths have no deployed serving route and must not become the card's primary
  image; validated absolute media URLs are used instead.
- **PDP description rendering** (`lib/description-text.ts`) turns a seller's HTML into plain
  paragraphs. No seller markup is injected into the page.
- **Verified product SEO view model** (`lib/product-seo.ts`) is the single derivation point for
  PDP titles, summaries, image alt text, technical specifications, canonical URLs, robots,
  BreadcrumbList/Product JSON-LD, and marketplace offer data. Product pages without a usable
  product image are rendered but marked `noindex`; Luna-reviewed image rows remain `noindex`
  until their `_seo` evidence says the exact image is a high-confidence match. MPNs are not
  rendered as OE numbers. The model uses catalog/enrichment fields only and does not infer
  vehicle fitment or technical values.
- eBay store CTA — the homepage hero, desktop utility navigation, and mobile menu use the
  supplied four-color logo through a shared component linking to `https://www.ebay.com/str/partsbazar360`.

## Search/filter consistency contract (2026-08-24)

The buyer filter UI stages all multi-select changes through one shared
controller on desktop and mobile. Selections are OR within a facet and AND
across facets; counts are server-side previews of the same query that will be
applied. Applied chips and group summaries use the same price-label formatter,
and invalid or inverted price ranges cannot be applied.

The browse API treats source-tag and price constraints as nested offer-level
filters. When those refinements are active, price sorting uses the matching
offer price rather than the part-wide rollup, so result totals, visible card
prices, and low/high ordering remain aligned. Explicit `newest`, low-to-high,
and high-to-low sorts are not overridden by image availability.

## Product detail page enrichment contract

Image enrichment is the publish gate for the current Superior Auto Parts pass. A worker may
propose title, description, specifications, and an image, but production application requires
an exact product identity match plus direct image validation. Approved rows update the catalog,
search document, and page cache together; unresolved or contradictory rows remain in review.

The PDP retains UUID URLs for backward compatibility. Descriptive slugs can be introduced later
as redirects/canonical aliases after slug collision and legacy-link coverage are measured.

## UX reference

[[../UX_AUDIT]] and [[../MARKETPLACE_TRANSFORMATION]] cover the eBay-Motors-style journey this app is modeled on.

## Open questions / TODO

- Map out the page/route structure (App Router layout).
- Document the buyer session/auth model vs seller/admin.

**Last reviewed:** 2026-10-02

Public storefront — the buyer-facing marketplace app. Lives at `apps/buyer-marketplace`, Next.js, dev port 3000.

## Depends on

- [[../packages/ui]] — shared components
- [[../packages/catalog-contracts]] — shared types
- [[api]] — all data (search, cart, checkout, orders) comes from here
- `libphonenumber-js` — phone input/validation (checkout, WhatsApp contact)

## Known feature areas

- Search, filters, and pagination — see [[../SEARCH_OVERHAUL_AUDIT_AND_PLAN]] and phase audits for the current implementation and its history.
- Quick-filter navigation - recently converted from scrollable pills to nav-bar dropdowns (QuickFilterRow).
- Taxonomy-page filters - category, system, brand, make, and model landing pages reuse
  the shared staged filter drawer and quick-filter row. The taxonomy node remains pinned in
  the browse query, refinements stay on the current taxonomy URL, and pagination preserves
  those query parameters instead of sending buyers to /search.
- Floating WhatsApp chat button for buyer support.
- eBay store CTA — the homepage hero, desktop utility navigation, and mobile
  menu use the supplied four-color eBay logo through one shared component,
  linking to `https://www.ebay.com/str/partsbazar360`. External navigation opens in a new
  tab with `noopener noreferrer`.
- Guest-first checkout — SMS verification happens before delivery/payment; no
  password or login is required. Drafts survive refresh and payment failure,
  OTP supports paste/autofill/auto-submit, and account creation is offered only
  after payment. See [[../CHECKOUT_GUEST_FIRST]].
- Responsive/device handling — see [[../RESPONSIVE_SYSTEM]].
- Buyer-local state (garage, recently viewed, etc.) is kept device-local — see dev-workflow memory for the specific storage keys.
- Fitment badges show positive or incompatible states only; the uncertain state no longer renders a warning pill. Compatibility tables remain the source-agnostic vehicle evidence view.

## UX reference

[[../UX_AUDIT]] and [[../MARKETPLACE_TRANSFORMATION]] cover the eBay-Motors-style journey this app is modeled on.

## Open questions / TODO

- Map out the page/route structure (App Router layout).
- Document the buyer session/auth model vs seller/admin.

## SEO surfaces

Full detail in [[../SEO_ARCHITECTURE]]. What lives in this app:

- `lib/seo.ts` — the _only_ adapter: `Part` → engine input, `SeoDocument` →
  Next `Metadata`. Every page's metadata goes through `toMetadata()`, so no page
  can ship without a canonical or a robots directive.
- `app/parts/[slug]/` — the canonical PDP. `app/part/[id]/` is retained
  permanently as a one-hop 301.
- `app/parts/category/…`, `app/parts/system/…`, `app/brands/…`,
  `app/vehicles/…` — programmatic landing pages, all rendered by
  `components/TaxonomyLanding.tsx` so they inherit identical SEO.
- `app/sitemap.xml/`, `app/sitemaps/[file]/`, `app/robots.txt/` — runtime
  routes (a build-time evaluation previously baked `localhost` into production).
- `lib/product-specs.ts` — the PDP spec table. This is _presentation_; it was
  split out of the old `lib/product-seo.ts` (now deleted) so a display tweak and
  a metadata rule no longer share a file.

Catalog-hidden parts (`itemSpecifics._hiddenFromCatalog = true`) are excluded
from all public catalog surfaces and return a real 404 from the canonical PDP,
even when a visitor knows the exact slug. Their backend rows can remain active
for internal operational flows such as payment verification.

`lib/part-resolve.ts` degrades safely when the API has no `/seo/resolve` route
(mid-rollout or rollback): a UUID segment renders directly rather than 404ing.

## 2026-08-15 buyer navigation and compatibility update

The header consumes broad `categoryGroup` facets when they exist and falls back to real `category`
facets when the catalog has no classified groups. Fallback links use `/parts/category/<slug>` so
legacy or uncategorized inventory does not lead to empty system pages; the synthetic `Other` group is
not shown in the navigation rail. Compatibility tables omit source/verification labels and the
fitment badges are suppressed for check and unknown states so the UI does not show a warning pill.

## Order tracking on purchase details

`/account/purchases/[id]` starts from the device-local order snapshot, then
fetches `GET /checkout/orders/:id` for live status. Signed-in buyers use their
bearer token. A guest can use the checkout session and token, but only in the
same browser tab: the order snapshot now stores `checkoutSessionId`, and the
token is in `sessionStorage`. The **Shipments & tracking** panel shows each
shipment's status, carrier, tracking ID and an http(s) **Track shipment**
link. Guests who can't fetch it see a prompt to sign in; tracking also goes
out by SMS and email when staff save it.

## Meta and TikTok advertising measurement

The storefront used a direct Meta PageView for pixel 873024462353915. The new
integration removes that tag and adds consent-gated Meta 1629408292294202 and
TikTok DBS6C7RC77U657ENO7K0. The GA4 ecommerce data layer and GTM container
remain in the storefront. Before cutover, inspect GTM and each Events Manager
for automatic or overlapping rules and retire any old storefront copies there.

Advertising is off until a destination is configured (`ADVERTISING_ENABLED`).
Once configured, measurement is **on by default (opt-out)** since 2026-11-15:
on the first status check `lib/advertising.ts` posts a consent grant for any
visitor without an existing grant, unless the `pb_ad_optout=1` cookie is set
or the browser reports `navigator.webdriver`. The footer link then reads
"Opt out of Meta, TikTok and ChatGPT advertising measurement"; opting out revokes the
server grant, clears ad cookies and sets `pb_ad_optout` for a year so the
default grant is not re-applied. The APIs and the browser both honor that
choice. The browser loads the SDKs within a same-origin frame using
query-free section paths, without sending checkout-return parameters, product
slugs, or raw referrers. Search terms suggesting phone numbers, email addresses
or VINs are omitted. Automatic capture and advanced matching settings in the
ad accounts must be reviewed against the approved consent policy before
activation.

**Advanced matching (since 2026-11-15).** `setAdvertisingCustomer()` in
`lib/advertising.ts` normalizes and SHA-256 hashes customer details in the
storefront window, keeps only the hashes (memory + `sessionStorage`
`pb_ad_user`, cleared on opt-out) and sends them with each event to the pixel
frame, which passes them to `fbq('init', …)` and `ttq.identify()`. Raw details
never reach the frame. Sources: the signed-in account (email, phone, name,
user ID as `external_id`), the checkout submit (name, email, phone, city,
postal code, country) and a submitted support ticket (email, name, country).
Phones are only hashed when they carry a country code; guest placeholder
emails (`@guest.partsbazar360.com`) are skipped. The server events do the same
in the API; see [[api#Advertising delivery]].

| Browser event | Source | Server copy |
|---|---|---|
| PageView | Initial eligible load and committed storefront navigation | |
| ViewContent | Loaded product and visible offer, once on the product view | |
| Search | Loaded results for a submitted, eligible query | |
| AddToCart | Successful API mutation receipt | Yes |
| InitiateCheckout | New checkout-session receipt with cart contents | Yes |
| Purchase | Recent paid-order receipt tied to the same consent grant | Yes |
| AddToWishlist | Successful watchlist add | |
| Lead | Accepted freight support request | Yes |
| Contact | Accepted Ask about this part ticket, or phone/WhatsApp activation | |
| EbayStoreClick | Designated eBay store link | |

**ChatGPT Ads pixel (since 2026-12-07).** OpenAI's measurement pixel
`8pBBbQ3DKQCx6KAheTFPVN` is an inline `<script>` in the root layout's
`<head>` (`CHATGPT_ADS_PIXEL` in `app/layout.tsx`), not in the pixel frame:
OpenAI asks for it near the top of `<head>` on every page, and it must see
the landing URL to capture the `oppref` click id (stored in the first-party
`__oppref` cookie, 30 days; `__obref` browser reference, 365 days). It runs
once per document, before consent is checked, so it loads even when
`ADVERTISING_ENABLED` is off; it sends no conversions until a `measure` call.
A visitor with `pb_ad_optout=1` starts with `oaiq("consent", false)`, and the
footer toggle calls `oaiq("consent", …)` directly, which stops pings and
clears both cookies. Ads Manager issued it with `debug: true` (console
logging only); that was removed later on 2026-12-07 after the live check. Add it
back to `init` while testing.

Conversions: `trackAdvertising()` mirrors each consented, deduplicated event to
`oaiq("measure", …)` via `measureChatGpt()`: PageView → `page_viewed` (sanitized
section path only), ViewContent → `contents_viewed`, AddToCart → `items_added`,
InitiateCheckout → `checkout_started`, Purchase → `order_created`, Lead and
Contact → `lead_created`. Search, AddToWishlist and EbayStoreClick have no
standard OpenAI event and are not sent. Amounts are integer minor units
(value × 100; every storefront currency has two decimals) and `event_id` is the
storefront event id, ready for deduplication if the server-side Conversions
API is added later. There is no server copy yet. Only the buyer storefront
carries the pixel. The admin, seller and workshop portals are left out on
purpose: OpenAI's automatic advanced matching would hash customer emails shown
on back-office screens.

The part-page freight links and checkout freight links preselect the freight
category. Ask about this part uses the current support-ticket flow and tracks
when the ticket is accepted. Product view, wishlist and cart amounts use the
offer currency. Checkout uses the initial checkout currency and the item
subtotal. Purchase uses the paid order total (including shipping and discounts)
and immutable order line quantities and prices.

See [[api#Advertising delivery]] for configuration and rollback. Use the
approved vendor Test Events procedure before enabling the production flag. Compare browser and server event names and IDs for a successful
cart add, session, freight quote, and paid order. Check consent rejection and
withdrawal, repeated cart adds, paid confirmation refresh, and a failed payment
followed by a successful retry. A browser request and an API acceptance are
separate from dashboard receipt and provider deduplication.

## 2026-12-28 photos the proxy is refused

Some supplier hosts refuse `/img-proxy/` (our server) but answer a shopper's
browser. `photoAttempts` (`lib/listing-image.ts`) ends with the supplier's own
address, so `PartImage` and the enlarged view load it directly before showing
the placeholder. The grading still counts such a cover as not checked, so it is
never hidden.
