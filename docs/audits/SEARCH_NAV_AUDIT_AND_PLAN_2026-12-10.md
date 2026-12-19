# Buyer search and navigation: audit and plan

**Date:** 2026-12-10 · **Status:** plan approved by the owner on 2026-12-10. Step 0 is done. Slice 1 is on `main` (commit `13c1cf2`) and was deployed to production on 2026-12-10 (section 7). Slice 2 (vehicle picker and vehicle bar) is on `main` (commit `02ae76a`) and was deployed the same day. Slice 3 (honest no-match states) is on `main` (commit `e296870`) and was deployed the same day. Slice 4 (synonyms at query time) is on `main` (commit `b205f10`) and was deployed the same day. Slice 5 (brand and number labels) is on `main` (commit `feb14c5`) and was deployed the same day. Slice 6 (category page sort and empty state, search breadcrumbs) is on `main` (commit `5e5d18b`) and was deployed the same day. Slice 7 (home entry points and phone header) is on `main` (commit `6c8703f`) and was deployed the same day. Slice 8 (price sort across currencies) is on `main` (commit `ab54dbc`) and was deployed the same day. Slice 9 (price filter across currencies) is on `main` (commit `a875ed8`) and was deployed the same day. Slice 10 (condition words become the Condition filter) is on `main` (commit `3456594`) and was deployed the same day. Slice 11 (suggestions for a partial part number) is on `main` (commit `9c0430c`) and was deployed the same day. Stage B slice B1 (the header's All / New / Used control) is on `main` (commit `05ceb88`) and was deployed on 2026-12-11. Slice B2 (a vehicle read out of the search) is on `main` (commit `eca0990`) and was deployed on 2026-12-12; the follow-up fix for origin words (commit `479ee5d`) was deployed the same day. The brand part of B2 (a product brand read out of the search) is on `main` (commit `5b6c9b1`) and was deployed on 2026-12-12. Step B0 (read-only database counts and nginx log read) was run on 2026-12-12; it changes the plan for B3 to B5 (section 8.10). The code for B3 (the v4 index builder, rebuild job and shadow write) is on `main` (commit `e44d6df`) and was deployed to the API and the worker on 2026-12-12 with the shadow write off; no index has been created. A read-only dry run built all 106,671 documents with no failures (section 7).

**What was audited:** the live storefront at `partsbazar360.com/buyer` and its API, on desktop (1024 px) and phone (375 px) widths. Code references are to `origin/main` at `46edc8c`, which is what production runs. The local checkout (`agent/realtrack-bridge-deploy-2026-08-17`) is 27 commits behind and was not used as the reference.

**Evidence files** (in the ignored `tmp/search-nav-audit-2026-12-10/` folder, so they stay on this machine):

- `query-results.md`: all 102 queries with what was typed, what came back, what should have, and a verdict.
- `q1.json`, `q2.json`, `q3.json` and `run.mjs`, `v1.mjs`, `veh2.mjs`: the query sets and the read-only scripts that ran them. Phase 4 re-runs these.
- `o1.json`, `o2.json`, `o3.txt`, `o4.txt`: raw results.

---

## 1. Summary

Of 102 queries typed into the storefront's search route, **35 passed, 14 partly passed and 53 failed**.

| Buyer | State today | Worst finding |
|---|---|---|
| Fitment-led | Broken | Choosing a vehicle returns zero parts. 110 configurations across 8 popular models returned nothing, and the Camry 2018 journey in the browser ended on "No compatibility matches". |
| Part-number | Half working | A bare number without separators works. The same number with dashes, spaces or an "OEM" prefix returns nothing or unrelated parts. |
| Used-part and new-part | No condition control | There is no all/new/used control anywhere. The API's condition filter returns zero for every value. Typing "new" or "used" only matches listings with that word in the title. |
| No-fitment and universal | Hidden | With a vehicle selected these parts are excluded from vehicle search and carry no label in keyword search. |
| Workshop | Nothing exists | No list paste, reorder, quote, company details or invoice. `apps/workshop-portal` is a "Coming soon" page. |

The largest single cause: **the storefront does not use the query understanding that already exists.** The parser, synonyms, typo tolerance and part-number utilities in `apps/api/src/modules/search/query/` are only wired to `GET /v1/search`. The storefront calls the older `GET /search/parts`, which passes the raw text to one text match. `/v1/search` is live in production and answered most of the failing queries correctly when tested directly (section 3.9).

---

## 2. Method

- **Queries:** 102 against `GET /api/search/parts`, grouped as vehicle plus part (18), condition words (7), synonym pairs (16), misspellings (9), part numbers (29), should-return-nothing (6), brands (5), universal and consumable (6), Arabic and transliterated (6). A further 25 checked filters, sorting and paging, 9 checked autocomplete, and 28 repeated the failures against `/v1/search`.
- **Journeys:** home, search, vehicle selection, part-number search, a used-part page, a new-part page, two taxonomy pages, the phone filter drawer.
- **Code:** read by me and three read-only helper passes over the API search module, the storefront, and the nine prior audit documents.

**Not tested:** checkout, payment and order pages (no orders were placed); signed-in account pages; tablet widths; real phones and Safari; screen readers; the production OpenSearch mappings and document counts (no access was used); how common each query is (there are no search analytics to consult); whether the Arabic terms I typed are the ones Gulf buyers use.

---

## 3. Findings

Each finding has an ID used by the plan in section 4.

### 3.1 Vehicle selection returns nothing (F1)

- Home → Toyota → Camry → 2018 → 2.5L → "Shop parts for this vehicle" → "No compatibility matches for this vehicle yet", 0 results.
- The API returned 0 for all 110 configurations tried: Camry, Land Cruiser, X5, A6, S-Class, Patrol, Range Rover Sport, LX570.
- Two candidate causes in code, not yet told apart:
  1. `opensearch.service.ts:469` filters on `fitments.keyword`, while the mapping at `:274` declares `fitments` as a plain keyword with no such sub-field.
  2. `opensearch.service.ts:422-430` only indexes fitments from the four approved exact-fit sources, while most of the catalogue's fitment rows are title-derived.
- Telling them apart needs a read-only look at the live index mapping and one document.
- In this mode the API also ignores category, brand, price, condition and sort, returns no facets, and orders by price (`search.controller.ts:216-267`).

### 3.2 The vehicle does not travel (F2)

- With the Camry saved, searching "brake pad" showed 2,022 parts and no fitment wording on any card.
- The header and hero search never send the vehicle (`Header.tsx:112-138`, `HeroSearch.tsx:86-112`). Taxonomy pages never send it (`lib/taxonomy.ts:112-144`).
- Cards hide the "not verified" and "unknown" states (`FitmentBadge.tsx:35`), so a part with no data looks the same as a part nobody checked.
- The home page says "Set it once. Every listing checks the fit."

### 3.3 Vehicle picker data (F3)

- 191 makes, including duplicates and non-makes: `TOYOTA` and `Toyota`, `NISSAN` and `Nissan`, `Mercedes Benz` and `Mercedes-Benz`, `-`, `Accent`, `Trooper`, `Partner`, `General Motors`, `Volkswagen Group`.
- The upper-case duplicates have no models. Picking `TOYOTA` or `NISSAN` is a dead end.
- Camry lists 50 "generations", one per year plus overlapping ranges. Models are duplicated too (`LX 570` and `LX570`, `Land Cruiser` and `LandCruiser`).
- Source: `vehicle/vehicle.service.ts:57-80` returns raw rows.

### 3.4 Part numbers (F4)

| Typed | Result | Expected |
|---|---|---|
| `5211960481` | 1 part | correct |
| `52119-60481` | 0 | the same part |
| `52119 60481` | 0 | the same part |
| `OEM 5211960481` | 0 | the same part |
| `a 212 820 01 39` | 6 other Mercedes numbers | A2128200139 |
| `2128200139` | 0 | A2128200139 |
| `HK83-3C662-BB` | 15 unrelated parts | Jaguar HK833C662BB |
| `50810sdae01` | 0 | Honda 50810-SDA-E01 |
| `37125-HG00A` | 0 | Nissan 37125HG00A |
| `ZZ99-000-XX1` (does not exist) | 170 "related" parts | a clean zero |
| `toyota 5211960481 bumper` | exact part ranked 2nd of 3,752 | exact part first |
| `5211960481, A2128200139` | 0 | both parts |
| `52119604` (partial) | 0 | numbers starting with it |

- By the code, separator forms should already match: `opensearch.service.ts:643-663` probes a normalised-number field. Live, they do not. The likeliest explanation is that the live index does not carry the field the code queries. The 2026-11-14 decision entry shipped that fix together with a legacy reindex command; I could not check whether it was run on production.
- The route never extracts a number from a longer query, so any extra word breaks it.
- There is no list entry, no cross-reference page, and superseded numbers are not displayed.

### 3.5 Query understanding (F5)

- "used front left headlight land cruiser 2018" → 2,739 "related" parts, a Prado bumper first, a Land Rover headlight fourth. Nothing is resolved into chips; the only chip is the whole sentence.
- "new brake pads toyota camry 2020" → three of the top four are used, from 2006, 2017 and 2018.
- "second hand engine bmw" → "Second Row seat striker", "Hand Brake cable bracket".
- "used alternator" → 76 results, "new alternator" → 102, "alternator" → 365. The words are matched against titles.
- "mercedes w222 headlight" → 9,526 related parts, a pulley first. W222 headlights exist.
- Cause: `opensearch.service.ts:622-638` sends the raw text to one `multi_match`; `parseQuery` is never called on this route.

### 3.6 Synonyms and regional terms (F6)

| Pair | Results |
|---|---|
| bonnet / hood (Audi A6) | 4 / 41 |
| damper / shock absorber (BMW X5) | 3 / 51 |
| boot lid / trunk lid (Mercedes) | 2 / 60 |
| windscreen / windshield wiper motor | 7 / 90 |
| wing mirror / side mirror (Range Rover) | 33 (fenders) / 85 |
| number plate / license plate light | 2,377 related / 26 |
| tyre / tire pressure sensor | 1 / 17 |

The vocabulary file has most of these groups (`automotive-vocabulary.ts:172-226`), but the live route does not use it. It has no entries for number plate, tyre or boot lid, and it lacks common GCC models (Sunny, Tiida, Yukon, Prado as its own model, LX570) and chassis codes (J200, Y62, W213).

### 3.7 Misspellings, Arabic and transliteration (F7)

- 8 of 9 misspellings returned zero: hedlight, alternater, mercedez, bumber, shok, radiater, landcruiser, controlarm.
- All 6 Arabic and transliterated queries returned zero.
- The live route has no fuzzy matching and the site is English-only (`app/layout.tsx:159-160`).

### 3.8 Zero results and relaxation (F8)

- When nothing matches all the words, the route retries requiring half of them (`opensearch.service.ts:1042-1054`) and the page says "No exact matches … showing related parts". It never says what was dropped.
- "iphone 15 case" → 490 parts. "tesla cybertruck windshield" → 607 Tesla fenders. "bugatti chiron turbo" → 122 parts.
- A search error returns an empty result with no flag (`:1106-1116`), so a failure looks like "no parts match".
- True zero pages offer "Ask us to source" and "Clear". They do not offer the nearest category, a corrected spelling, or the same search without the vehicle.

### 3.9 The newer route already fixes most of this (F9)

`GET /v1/search` on the `parts_search` index, tested live:

- Fixed there: every separator form of the part numbers above; partial `52119604`; a clean zero for the non-existent number; bonnet/hood and damper/shock pairs; "alternater"; the condition filter (new 134, used 290); a parsed interpretation such as `{year: 2018, make: Toyota, model: Land Cruiser, side: LEFT, positions: [FRONT], condition: USED, partType: headlight}`.
- Still wrong there:
  - Parsed condition, make and model only boost. "new brake pads camry 2020" still leads with a used set, and the Land Cruiser query still leads with a suspension arm.
  - `OEM 5211960481` returns 66,345 results (the right part is first).
  - `2128200139` without the A prefix returns 0.
  - "hedlight toyota" returns 0.
  - "iphone 15 case" returns 911 related parts.
  - Many documents show the manufacturer part number as the literal text `USED`.
  - No document has fitments, interchange or superseded numbers: the indexer does not load them (`index/search-indexer.service.ts:62-73`).
  - The two indexes disagree on counts ("alternator": 424 against 365).

### 3.10 Condition and origin labels (F10)

- No condition control on any page. The search page does not read a `condition` parameter (`app/search/page.tsx:45-60`).
- `GET /search/parts?condition=NEW` returns 0, as does `USED`. The conditions facet is empty in every response.
- New aftermarket parts are labelled used: Lemforder, Bosch, Mann, Brembo, Asimco and Stellox items at about USD 39 show as "Used · Used Genuine OEM" and "Original make: ASIMCO".
- New aftermarket brands show as "Genuine make: MEYLE", "Genuine make: FEBEST", with the brand's own number labelled "OEM no." (`ProductCard.tsx:219-239`).
- The filter called "Part Type" is the provenance filter (aftermarket 25,303, used OEM 77,542, genuine 17). A buyer looking for "used" would not find it under that name.

### 3.11 Totals, facets, sorting and paging (F11)

- Agree: facet counts add up to totals; pages do not overlap; multi-select within a facet is OR and across facets is AND.
- Wrong: price sorting compares raw numbers across currencies. One page of "alternator, price low to high" held 178 USD and 22 AED offers and was out of order in 14 places after conversion.
- Wrong: vehicle mode has no sort and no facets.
- Wrong: taxonomy pages are fixed to newest-first with no sort control, and a filter combination with no results returns a 404 page (`TaxonomyLanding.tsx:128`).
- The phone toolbar truncates the count ("2,73…").

### 3.12 Autocomplete (F12)

- Groups are parts, category, part category, brand, vehicle make. There is no part-type, vehicle model or part-number group.
- Links go to `/search?…` and `/part/<id>` (a redirect hop), not to canonical taxonomy URLs.
- Brand suggestions include data errors: "2896B LEFT REAR BRAKE CALIPER LAND ROVER DISCOVERY", "LAND CRUISER", "ACADIA".
- "toyta" and "A21282" return nothing.

### 3.13 Product pages (F13)

- Used part (Prado bumper): no grade, no returns or warranty statement near the price, no saving against new, "No compatibility data yet" although the description names the Prado J120.
- The same page's description names the supplying seller and carries marketplace payment and returns boilerplate ("We accept 14 days returns", "contact us through eBay messaging"). Buyer pages are meant to omit seller identity. Seen on one listing; how widespread it is was not measured.
- New part (Lemforder control arm): no stock level, quantity fixed at one, no returns or warranty. The OE number it replaces appears in the title but not as a labelled cross-reference.
- Returns wording differs between cart (30 days), policy page (14 days) and a modal that excludes new parts.
- Related parts are unrelated (a Bentley badge and a Mazda grille under a Toyota bumper).
- The same listing appears two to four times in many result sets.

### 3.14 Navigation and entry points (F14)

- Home offers search, the vehicle picker and systems. It has no part-number entry, no shop-by-make link (the `/vehicles/<make>` pages exist but are not linked), no trade entry, and an alphabetical "manufacturer" list that opens with data errors.
- Search results have no breadcrumbs.
- Phone header shows menu, logo and cart only; account and watchlist are hidden below 640 px. Home shows two search boxes.
- Desktop uses a quick-filter row; phones and tablets use a drawer. Same logic, different controls.

### 3.15 Workshop and business buying (F15)

Nothing exists in the storefront, API or schema: no company or tax number on customers or orders, no invoice document, no reorder, no saved lists, no part-price quote, no list entry. The garage is stored in the browser only, although a server garage API exists.

---

## 4. Plan

Effort: **S** up to a day, **M** two to three days, **L** about a week. Every slice ships with tests, is checked in the running storefront, and is followed by a re-run of the query set.

### Step 0: read-only diagnostics (needs approval, changes nothing)

Read the production index mappings, document counts and one sample document for `canonical_parts` and `parts_search`. This settles which cause is behind F1, F4 and F10 and whether a reindex alone fixes them. Effort S.

### Stage A: quick wins (no reindex, no schema change)

| # | Slice | Fixes | Effort | Main files |
|---|---|---|---|---|
| A1 | Part numbers resolve in any form on the current route: extract the number from the query, probe every variant, add the missing A-prefix variant, ignore "OEM/genuine/part no" filler, return a clean zero for an unknown number | F4 | S–M | `search/opensearch.service.ts`, `search/query/part-number.util.ts`, specs |
| A2 | Honest zero and relaxed states: say which words were dropped, never show "related" for a query with no recognised term, offer nearest category and "search without vehicle", flag errors separately from empty | F8 | M | `opensearch.service.ts`, `app/search/page.tsx`, `lib/types.ts` |
| A3 | Vehicle travels: header and hero search carry the active vehicle; search and taxonomy pages show a vehicle bar with "all parts / for my vehicle"; cards show "Not verified for your Camry" and "No fitment data" instead of nothing | F2 | M | `Header.tsx`, `HeroSearch.tsx`, `VehicleModeBanner.tsx`, `FitmentBadge.tsx`, `ProductCard.tsx`, `lib/fitment.ts`, `lib/taxonomy.ts` |
| A4 | Vehicle picker lists only makes and models that have models and configurations, merged case-insensitively, with year-first entry | F3 | M | `vehicle/vehicle.service.ts`, `VehiclePicker.tsx` |
| A5 | Taxonomy pages: sort control, empty state instead of 404, breadcrumbs on search | F11, F14 | S | `TaxonomyLanding.tsx`, `lib/taxonomy.ts`, `app/search/page.tsx` |
| A6 | Labels: stop calling aftermarket brands "Genuine make" and their numbers "OEM no."; rename "Part Type" to "New / used / genuine / aftermarket" | F10 | S | `ProductCard.tsx`, `BuyBox.tsx`, `lib/filter-params.ts` |
| A7 | Entry points: part-number tab in the hero, shop-by-make row, trade link (target depends on decision D1), account and watchlist reachable on phones | F14 | S–M | `app/page.tsx`, `HeroSearch.tsx`, `Header.tsx` |
| A8 | Price sort converts to one currency before ordering | F11 | S–M | `opensearch.service.ts` (may need an indexed converted price, then it moves to stage B) |

### Stage B: needs a reindex (approval, standalone container)

> Superseded on 2026-12-10 by the detailed plan in section 8, which renumbers these slices.
> The table below is the original outline.

| # | Slice | Fixes | Effort | Main files |
|---|---|---|---|---|
| B1 | Make `parts_search` complete: load fitment source, part-number roles and offers correctly; stop writing `USED` as a part number; add category group, a per-offer condition roll-up, tiered fitment fields (confirmed, possible, none, universal) and a converted price. Full reindex, then a parity report against the current index | F1, F9, F10, F11 | L | `search/index/search-indexer.service.ts`, `search-document.builder.ts`, `search-index.schema.ts` |
| B2 | Storefront search moves to the query-understanding route behind a switch: parsed vehicle, part type, side, position, condition and number become removable chips; condition, make and model become filters the buyer can remove; ranking is identifier, then confirmed fitment, then availability, then listing quality | F5, F6, F7 | L | `search/v1/search-v1.service.ts`, `query/relevance.builder.ts`, `query/query-parser.ts`, `app/search/page.tsx`, `FilterSidebar.tsx`, `lib/types.ts` |
| B3 | Vehicle mode rebuilt on B1: confirmed fits first, then "possible match, confirm before ordering", then a separate labelled group for parts with no fitment data and universal parts; full filters and sort | F1, F2 | M–L | `relevance.builder.ts`, `search-v1.service.ts`, `app/search/page.tsx` |
| B4 | Persistent condition control (all / new / used) in the header, remembered on the device and applied on home, search, taxonomy and related parts | F10 | M | `Header.tsx`, new small context, `lib/filter-params.ts`, `lib/taxonomy.ts` |
| B5 | Vocabulary: GCC models and chassis codes, the missing synonym groups, spelling variants of brands, and Arabic/transliterated terms if D3 is approved | F6, F7 | M | `query/automotive-vocabulary.ts`, specs |
| B6 | Autocomplete grouped by part type, vehicle, part number, category and brand, linking to canonical URLs, with cleaned brand names | F12 | M | `opensearch.service.ts` suggest or a v1 suggest, `use-search-suggestions.ts`, `Header.tsx`, `HeroSearch.tsx` |

### Stage C: needs a schema or data change (approval)

| # | Slice | Fixes | Effort |
|---|---|---|---|
| C1 | Condition and origin data repair for new aftermarket parts labelled used, and duplicate listings collapsed (the 2026-12-09 sellability audit already lists them) | F10, F13 | M–L |
| C2 | Seller identity and marketplace boilerplate removed from buyer descriptions | F13 | M |
| C3 | Product page content: grade and condition statement, returns and warranty near the price with one consistent returns rule, saving against new where a new offer for the same number exists, stock and quantity, labelled cross-references | F13 | L |
| C4 | Trade account in the storefront (if D1 and D2 are approved): company name and tax number, paste a list of part numbers into a matched/unmatched table, reorder, vehicles per job, quote request, invoice document | F15 | L+ (two to three weeks) |

### Order I recommend

Step 0 → A1 → A3 → A4 → A2 → A6 → A5 → A7 → B1 → B2 → B3 → B4 → B5 → B6 → C1 → C2 → C3 → C4.

A1 and A3–A4 repair the two journeys that are broken outright for the least work. B1 is the gate for everything that depends on the index.

### Where the work happens

A fresh worktree cut from `origin/main`. The current checkout is 27 commits behind and holds unrelated uncommitted changes that must not be touched. This document needs carrying across to that branch.

---

## 5. Decisions for the owner

| # | Decision | Recommendation |
|---|---|---|
| D1 | Workshop buying in the storefront as a trade account, or in `apps/workshop-portal` | In the storefront. The portal has no features and no API behind it, and a workshop buyer needs the same search, cart and checkout. Park the portal. |
| D2 | Trade pricing, quotes, credit terms | First release: quote request and a proper invoice with company name and tax number. No trade price tiers and no credit terms yet. The invoice format needs your accountant's confirmation of the UAE VAT requirements. |
| D3 | Arabic and transliterated queries now | Yes for the search box only: a reviewed dictionary of makes, models and the top part names in Arabic and common transliterations, mapped to the English terms. No Arabic interface yet. A Gulf Arabic speaker should review the term list. |
| D4 | Show title-derived "possible match" parts in vehicle mode | Yes, in a second tier labelled "Possible match, confirm before ordering", below confirmed fits. A positive fit label stays reserved for the four approved sources. Without this tier, vehicle mode will stay close to empty. |
| D5 | Retire the older search route in favour of the newer one | **Changed 2026-12-10, see section 8.3.** Keep the storefront's route, give it one rebuilt index, and retire the second index instead. Original recommendation: yes, after B1's parity report. |
| D6 | Production access for step 0 and for the B1 reindex | Step 0 is read-only. B1 is a full reindex in a standalone container, deployed through `update.sh`. Both need your explicit go-ahead. |
| D7 | Data repair in C1 and C2 | These change production data. They need a backup and your go-ahead, and they interact with the RealTrack feed lock. |

---

## 6. Contracts this work keeps

- Canonical URLs and SEO metadata; `/search` stays `noindex, follow`; any new top-level buyer route goes into the nginx allowlist.
- Filters: OR within a facet, AND across facets; state lives in the URL.
- A positive exact-fit label needs evidence level A or B, confidence of at least 0.8, and one of the four approved sources (`packages/catalog-contracts/src/index.ts:169-188`). Nothing in this plan infers fitment or technical values.
- No fuzzy matching on part numbers.
- Buyer responses keep omitting seller identity, seller SKU, feed tags and donor vehicle details.
- Guest-first checkout.
- The Atelier design system and existing components.

---

## 7. Progress log

### Step 0: production index check (2026-12-10, read-only)

| Question | Answer |
|---|---|
| Which indexes exist | `canonical_parts` (the storefront's, explicit mapping, 106,671 searchable parts) and `canonical_parts_v3` behind the alias `parts_search` (strict mapping, same 106,671) |
| Why every vehicle returned nothing (F1) | `fitments` is a plain keyword; the query filtered on `fitments.keyword`. 68,025 parts carry fitments for 40,096 vehicle configurations, so the data was there |
| Why the condition filter returned nothing (F10) | the part-level `conditions` field is empty on every document; the nested offer condition is populated (29,145 new, 77,517 used, 9 remanufactured) |
| Why separator forms of a number failed (F4) | only 28,784 documents carry the normalised-number field the query probed |
| Offer currencies | 77,964 USD and 28,826 AED offers, which is why raw price sorting is out of order (F11) |
| State of the newer index | conditions, fitments (35,610 parts) and normalised numbers are populated; interchange and superseded numbers are empty on every document; 12,289 documents have the literal `USED` as their manufacturer part number; the sample document was last indexed on 2026-08-19 |

This corrects two statements in section 3: the fitment data is present in the live index (F1 was a
query bug alone), and the newer index does carry fitments (F9).

### Slice 1: part numbers, vehicle filter, condition filter (deployed 2026-12-10)

Covers plan items A1 and the API side of A3, and brings forward the condition filter from B4,
because step 0 showed all three are code-only.

Verified by replaying the new query bodies read-only against the live index:

| Query | Before (live) | With slice 1 |
|---|---|---|
| `52119-60481`, `52119 60481`, `OEM 5211960481` | 0 | the part |
| `a 212 820 01 39`, `a212-820-01-39` | 6 and 4 other parts | the 3 listings of A2128200139 |
| `2128200139` | 0 | the 3 listings |
| `HK83-3C662-BB` | 15 unrelated | the 2 listings |
| `50810sdae01`, `37125-HG00A` | 0 | 8 and 1 |
| `36727 01`, `msb011` | 1 of 2 | 2 of 2 |
| `toyota 5211960481 bumper` | 3,752 related, exact part second | the exact part only |
| `5211960481, A2128200139` | 0 | both parts (4 listings) |
| `ZZ99-000-XX1` | 170 related | 0 |
| `521190K510` (stored as 52119-0K510) | not tested before | the part |
| alternator, condition new / used | 0 / 0 | 130 / 235 (total 365) |
| condition new / used, whole catalogue | 0 / 0 | 29,145 / 77,517 |
| Toyota Camry 2018 | 0 | 58 parts; "brake pad" 1; "radiator" 1 |
| alternator with make BMW: makes offered | BMW and co-listed makes only | all 35 makes |

Unchanged, as intended: `front bumper bmw x5 2015` 518, `lexus lx570 grille` 4,
`bmw 320i alternator` 2, `alternator` 365.

Still failing after slice 1: a partial number (`52119604`) returns a clean zero instead of
suggestions; a number that exists only in a title and is typed with different separators
(`11 12 7 581 215` finds 2 of 3); everything in F5 to F8 (query understanding, synonyms,
misspellings, Arabic, relaxed "related" results for descriptive queries).

Tests: all 745 API tests pass, including the new identifier, vehicle, condition and facet cases. The storefront type-checks and
lints clean and was run locally against the live API to confirm the pages render and send the new
parameters.

**Deployed 2026-12-10** with `./update.sh api buyer-marketplace` (commit `13c1cf2`; the worker
was left running, and no reindex or data change was made). Checked on the live site afterwards:

- The 102-query set re-run against the live API: 48 pass, 14 partial, 40 fail (before: 35, 14,
  53). All 15 queries whose verdict changed are part-number cases; 82 of the 102 returned exactly
  what they did before. Results in `o1-after.json`, `verdicts-after.json` and
  `query-results-after.md`; `compare.mjs` prints the differences.
- Live API filter checks (`live-check.mjs`): the numbers in the table above hold. Alternator new
  130, used 235, both 365; catalogue new 29,145, used 77,517; Camry 2018 58 parts, sorted by price
  and paged; alternator with make BMW 28 with all 35 makes still offered. Responses take
  0.2 to 0.7 s. Buyer responses still carry no seller, SKU, feed-tag or donor fields.
- Live storefront, desktop and 375 px: `52119-60481` shows the part with the "Read as part
  number" note; `ZZ99-000-XX1` shows "No listing carries this part number" with the sourcing
  link; the Condition group and its chip work; vehicle mode shows 58 parts with sort, the new
  wording and a "Show all parts" link that keeps the query; a search with a saved vehicle offers
  "Show the 58 listed for Toyota Camry". No console errors, no API errors in the logs.

Seen but not changed: on a phone the result count beside the Filters button is cut to "2..".
Not tested: checkout and signed-in pages, real devices, Safari, screen readers.

### Slice 2: vehicle picker and vehicle bar (deployed 2026-12-10)

Covers plan item A4 and the rest of A3 that does not need an owner decision.

What the live picker looked like before (read-only, `veh3.mjs`, results in `o5-makes.json`):

| Measure | Live on 2026-12-10 |
|---|---|
| Makes offered | 191 |
| Makes with no selectable model | 84 (for example `TOYOTA`, `NISSAN`, `LEXUS`, `Range Rover`, `-`, `Accent`) |
| Makes listed twice under two spellings | 10 pairs (for example `KIA` and `Kia`, `Mercedes Benz` and `Mercedes-Benz`) |
| Models duplicated inside a make | 60 of 2,799 |
| Time to load one make's models | up to 7.4 s (Jaguar, Infiniti, Ford, Chevrolet, Chrysler) |
| "Generations" for one model | Camry 50, Corolla 65, Golf 56 |

What changed:

- The picker's lists come from the vehicle configurations the search index has parts for, so
  every make, model, year and engine option returns parts, and the lists are served from memory.
- Duplicate spellings of a make or a model are merged for display. No database rows change.
- Steps are Make, Model, Year, Engine. Each engine option is one stored configuration with its
  part count.
- The "show the N listed for your vehicle" bar also appears on category, system, brand and make
  pages.
- Copy that promised "every listing checks the fit" is corrected on the home page, the picker and
  the garage.

How it was checked:

- 26 new API tests (catalogue merging, year coverage, fallback to the tables, stale-while-refresh,
  the index aggregation). All 771 API tests pass. `nest build` and `next build` succeed.
- Real data sample (`slice2-data.mjs`): 801 configurations across 16 models, pulled from the live
  picker API, each with its live vehicle-search count. All 801 return at least one part, which
  supports building the picker from the index. The new catalogue code run over that sample
  (`slice2-check-out.txt`) merges `KIA` with `Kia`, `Skoda` with `Škoda`, `VW` with
  `Volkswagen` and `LX 570` with `LX570`; Camry shows 45 years instead of 50 generations; a
  year has a median of 2 engine options (most 9).
- Local storefront against the live API, with the picker routes answered by the new catalogue
  code over that sample (`slice2-preview.js`), desktop and 375 px: Toyota, Camry, 2018 offers two
  entries (340 parts and 58 parts) and "Shop parts for this vehicle" lands on 340 parts; Skoda
  Citigo 2018 has one entry and selects it; a search for "brake pad" then offers "Show the 3
  listed for Toyota Camry"; the Febest brand page offers "Show the 65 listed for Toyota Camry"
  and its canonical URL is unchanged.

Found on the way: the same car often exists as two or three configurations from different
sources, each with its own parts (Camry 2018: 340 and 58; LX570 2018: 133 and 1). A buyer who
picks one does not see the other's parts. Joining them is a fitment decision, so it is left for
B3 and decision D4; the part counts in the picker at least show which entry has stock.

Full-data check (read-only, approved by the owner, `catalog-proto.js`, output in
`catalog-proto-out.txt`): the index lists 39,963 configurations with parts and all of them resolve
in the vehicle tables. That is 107 makes, 97 after merging spellings, and 2,799 models, 2,677
after merging. Every generation has a start and an end year. Reading the index took 0.6 s and the
table lookups 3.7 s, so the first picker request after an API start waits about 4.5 s and later
ones are served from memory.

**Deployed 2026-12-10** with `./update.sh api buyer-marketplace` (commit `02ae76a`; worker left
running, no reindex or data change). Checked on the live site afterwards (`veh4.mjs`, output in
`veh4-out.txt`):

| Measure | Before | After |
|---|---|---|
| Makes offered | 191 | 96 |
| Makes with no selectable model | 84 | 0 |
| Makes listed under two spellings | 10 pairs | 0 |
| Models duplicated inside a make | 60 | 0 |
| Slowest model list | 7.4 s | 0.7 s |
| Steps to a Camry | 50 generations | 45 years, then 1 to 3 engine entries |

- 222 models sampled across every make: each has years, each sampled year has at least one
  engine entry, and the part count shown for the entry equals what live vehicle search returns
  for it (0 differences).
- Live storefront, desktop and 375 px: Kia, Sportage, 2018 offers three entries (406, 25 and 3
  parts) and "Shop parts for this vehicle" lands on 406 parts; the Febest brand page then offers
  "Show the 158 listed for Kia Sportage" and its canonical URL is unchanged; no console errors.
- The first catalogue build after the API restart took 10.8 s (logged by `VehicleService`), slower
  than the 4.5 s measured beforehand because the API was still starting. It happens once per API
  start; later refreshes run in the background. API memory after the build: 171 MB. No errors in
  the API log.
- The older generation routes still answer, for browsers on the previous bundle.

Seen but not changed: `FORD USA` is still listed beside `Ford` (different names, so not merged).

Not tested: the fallback path on a real index outage; real devices, Safari, screen readers.

Still open in A3: cards show nothing when a part has no fitment data for the saved vehicle
(2026-08-15 decision, owner's call).

### Slice 3: honest no-match and adjusted states (deployed 2026-12-10)

Covers plan item A2, and brings forward the spelling part of F7 because the index's own term
suggester does it without a dictionary or a reindex.

What changed: the "related parts" retry is gone. A query that matches nothing either gets a
stated adjustment (a spelling fix, or leaving out a word no listing mentions) or an honest zero
with the closest shorter searches and their counts. Rules are in `docs/decisions.md`.

Checked by running the new service code read-only against the live index (`bundle-browse.js`
packs the compiled service; output in `browse-live-out.txt`):

| Query | Live today | With slice 3 |
|---|---|---|
| `hedlight toyota` | 0 | 13, shown for "headlight toyota", stated |
| `alternater`, `radiater` | 0 | 365 and 1,333, spelling stated |
| `mercedez headlight`, `bumber bmw`, `shok absorber` | 0 | 117, 278 and 2,076, spelling stated |
| `bmw x5 radiater` | 0 | 22 |
| `iphone 15 case` | 490 "related" | 0; offers "case" (280) and "iphone" (3) |
| `tesla cybertruck windshield` | 607 "related" Tesla fenders | 0; "No listing mentions cybertruck"; offers "windshield" (555), "tesla" (52) |
| `bugatti chiron turbo` | 122 "related" | 0; names both unknown words; offers "turbo" (122) |
| `land cruiser headlight` | 3,593 "related" | 0; offers "land cruiser" (73), "land headlight" (46) |
| `camry 2019 radiator` | 5,637 "related" | 0; offers "camry radiator" (10), "2019 radiator" (55), "camry 2019" (14) |
| `second hand engine bmw` | 371 "related" | 0; offers "engine bmw" (358) |
| `nissan patrol hedlight` | 0 | 0; offers "nissan patrol" (28), "nissan headlight" (9) |
| `alternator` for Camry 2018 | 0 | 0; "Show 365 parts without your vehicle" |
| `alternator`, brand Febest, used | 0 | 0; "Show 365 parts without filters" |
| Arabic queries, `asdfghjkl`, `xyz` | 0 | 0; says no listing mentions the words |

Unchanged, as intended: `brake pad` 2,022, `lexus lx570 grille` 4, `front bumper for 2018 Audi
Q7` 20, `wiper blade` 151, `52119-60481` 1, `ZZ99-000-XX1` 0 with no analysis. A no-match query
costs 2 to 4 searches and took 30 to 160 ms.

Tests: 36 new API tests (rules, and the service against a stub catalogue seeded with the live
counts above); all 807 pass. `nest build` and `next build` succeed. The storefront states were
checked locally at desktop and 375 px with the analysis above fed in (`slice3-preview.js`): the
adjusted notice, the closest-search buttons, the vehicle and filter messages.

Known limits:

- The real cause of several zeros is vocabulary: listings say "headlamp", so "land cruiser
  headlight" and "nissan patrol headlight" still find nothing as typed. That is B5.
- A compound typo with no near spelling in the index ("landcruzer", "controlarm", "kamri") gets a
  zero with suggestions, not a fix.
- A spelling fix is taken from listing titles, so it can only suggest words sellers have used.
- Not done from A2: "nearest category". Category names did not match query words well enough to
  be worth showing.

**Deployed 2026-12-10** with `./update.sh api buyer-marketplace` (commit `e296870`; worker left
running, no reindex or data change). Checked on the live site afterwards:

- Live API (`live-check3.mjs`, output in `live-check3-out.txt`): all 26 cases return what the
  pre-deploy run predicted, row for row with the table above. Every suggested search returns
  exactly the count shown beside it. A no-match request takes 0.22 to 0.35 s end to end (0.76 s for the first one after the restart). Buyer
  responses still carry no seller, SKU, feed-tag or donor fields.
- The 102-query set re-run: 58 pass, 20 partial, 24 fail (after slice 1: 48, 14, 40; before any
  change: 35, 14, 53). Ten moved from fail to pass (six misspellings, three "should return
  nothing" queries, one universal part) and six from fail to partial (an honest zero with useful
  suggestions where the part exists under another word). 74 of 102 returned exactly what they
  did before. Results in `o1-after3.json`, `verdicts-after3.json`, `query-results-after3.md`.
- Live storefront, desktop and 375 px: "hedlight toyota" shows 13 parts under "Showing results
  for headlight toyota instead"; "tesla cybertruck windshield" names the unknown word and offers
  two searches; clicking "camry radiator · 10 parts" lands on 10 parts; "alternator" in Camry
  vehicle mode offers "Show 365 parts without your vehicle". No console errors, no API errors and
  no slow-search warnings in the log.

What still fails (24): vehicle-plus-part and synonym queries that need vocabulary (B5) or the
parser (B2), the six Arabic and transliterated queries, compound typos, and two partial part
numbers.

Not tested: the `searchFailed` path against a real index outage; real devices, Safari, screen
readers.

### Slice 4: synonyms and regional terms at query time (deployed 2026-12-10)

Brings forward the synonym part of B5. The owner chose this ahead of the label fixes on
2026-12-10 because it was the largest remaining group of failures, and it turned out not to need
a reindex.

What changed: the search also matches listings that use an equivalent name, says so ("Also
searched: hood for bonnet"), and lets the buyer switch that off. Rules are in
`docs/decisions.md`.

Checked by running the new service code read-only against the live index (output in
`browse-syn-out.txt`):

| Query pair | Live today | With slice 4 |
|---|---|---|
| `bonnet audi a6` / `hood audi a6` | 4 / 41 | 44 / 44 |
| `boot lid mercedes` / `trunk lid mercedes` | 2 / 60 | 60 / 60 |
| `windscreen wiper motor` / `windshield wiper motor` | 7 / 90 | 204 / 209 |
| `silencer` / `muffler` | 65 / 66 | 130 / 130 |
| `number plate light` / `license plate light` | 0 / 26 | 43 / 43 |
| `tyre pressure sensor` / `tire pressure sensor` | 1 / 17 | 18 / 18 |
| `lemforder controlarm` | 0 | 486 (as "control arm") |
| `nissan patrol hedlight` | 0, with suggestions | 3 headlamp assemblies, spelling stated |
| `damper bmw x5` | 3 | 5 |
| `alternator` | 365 | 379 (adds "generator") |
| `shock absorber` | 2,076 | 2,173 (adds "shock"; not struts or dampers) |

Unchanged: `front bumper bmw x5 2015` 518, `lexus lx570 grille` 4, `wiper blade` 151, `coolant`
1,171, `bumper` 2,229, part-number queries, and `bonnet audi a6` with synonyms off (4). An
expanded search took 40 to 260 ms.

What it showed about earlier zeros: `land cruiser headlight` and `land cruiser headlamp` both
find nothing, so that zero is real stock, not vocabulary. `mercedes w222 headlight` still finds
nothing although the part exists, because its listing does not say "W222".

Tests: 21 new API tests (vocabulary rules, the added clause, facets, the off switch); all 828
pass. `nest build` and `next build` succeed. The note and its link were checked in the local
storefront at desktop and 375 px with the new field fed in (`slice4-preview.js`); the off switch
survives filter and sort links.

Known limits:

- A bare ambiguous word still widens: "boot" alone also returns trunk and tailgate parts (3,151),
  stated in the note and one click to switch off.
- `damper bmw x5` (5) and `shock absorber bmw x5` (51) are not the same set, because a
  four-word query needs only three of its words.
- The twelve added regional groups are my reading of UK, US and Gulf trade usage and have not
  been reviewed by anyone in the business.

**Deployed 2026-12-10** with `./update.sh api buyer-marketplace` (commit `b205f10`; worker left
running, no reindex or data change). Checked on the live site afterwards:

- Live API (`live-check4.mjs`, output in `live-check4-out.txt`): every pair in the table above
  returns the predicted counts, and `synonyms=off` returns the old count for each (4, 2, 65, 0, 1,
  7). The condition facet adds up to the total on every query checked. Unrelated queries and
  part numbers are unchanged. Requests take 0.22 to 0.55 s. Buyer responses still carry no
  seller, SKU, feed-tag or donor fields.
- The 102-query set re-run: 68 pass, 20 partial, 14 fail (after slice 3: 58, 20, 24; before any
  change: 35, 14, 53). Results in `o1-after4.json`, `verdicts-after4.json`,
  `query-results-after4.md`.
- Live storefront, desktop and 375 px: "number plate light" shows 43 parts with the "Also
  searched" note; "Use my exact words only" returns the honest zero page with a link back;
  "bonnet audi a6" shows 44. No console errors and no API errors in the log.

One side effect, kept: "tesla cybertruck windshield" used to be a zero with suggestions. With
"windscreen" now equivalent to "windshield", leaving out the unknown word finds one Tesla
windscreen washer pump, so the page shows that single part under "No listing mentions
cybertruck. Showing results for tesla windshield instead."

What still fails (14): four vehicle-plus-part queries and two condition-word queries that need
the query parser ("used alternator" still wants the word "used" in the title), two partial part
numbers, and the six Arabic and transliterated queries.

Not tested: real devices, Safari, screen readers.

### Slice 5: brand and number labels (deployed 2026-12-10)

Covers plan item A6.

What was wrong, measured on the live catalogue (`labels-probe.mjs`, output in
`labels-probe-out.txt`): the brand facet covers 81,333 of 106,671 parts, and 10,208 of those
carried a wrong brand label on their card.

| Part type | Listings with a brand | Wrong label before | Now |
|---|---|---|---|
| Unclassified | 3,451 | "Genuine make" on all of them | "Brand" |
| Used genuine | 52,615 | "Original make" on 6,742 with a parts brand (FEBI, STELLOX, LEMFORDER, BOSCH) | "Brand" on those; "Original make" kept on 45,873 |
| Genuine | 17 | "Genuine make" on 6 with a parts brand | "Brand" on those |
| Remanufactured | 9 | "Genuine make" on all (NAPA) | "Brand" |
| Aftermarket | 25,241 | none | unchanged |

The number label follows the same rule: "OEM no." stays where the brand is a vehicle
manufacturer or the listing has no brand; it becomes "Part no." where the claim was wrong.

Also: the "Part Type" filter is now titled "Genuine / Aftermarket".

Checked: 8 new tests for the rule; all 836 API tests pass; `nest build` and `next build` succeed.
Local storefront against the live API, desktop and 375 px: of 75 "alternator" cards, 34 used
parts from a vehicle manufacturer keep "Original make" and "OEM no.", 22 used parts with no
brand keep "OEM no.", 6 used parts with a parts brand now say "Brand" and "Part no.", the
unclassified Bosch parts say "Brand", and the aftermarket ones are unchanged. The Bosch product
page says "Brand: BOSCH". This slice is storefront-only, so what was checked locally is what
will be deployed.

Left for C1 (data repair, needs approval): the 6,742 used-genuine listings with a parts brand
still show "Used · Used Genuine OEM" above the title, because their stored part type and
condition are wrong. The label change stops the card repeating the error in the brand line; it
does not correct the data.

**Deployed 2026-12-10** with `./update.sh buyer-marketplace` (commit `feb14c5`; the API and worker
were not restarted, no reindex or data change). Checked on the live site afterwards:

- "alternator": 75 cards, none says "Genuine make". The split is the one seen locally: 34 used
  parts from a vehicle manufacturer with "Original make" and "OEM no.", 22 used parts with no
  brand with "OEM no.", 6 used parts with a parts brand with "Brand" and "Part no.", 6
  aftermarket with "Brand part no.", 3 unclassified with "Brand" or "Part no.".
- "febi bilstein": all 75 cards say "Brand: FEBI" (or FEBEST); none says "Original make".
- "toyota camry headlight": the used Toyota parts keep "Original make: Toyota" and "OEM no.".
- The Bosch product page says "Brand: BOSCH". The filter reads "Genuine / Aftermarket".
- No console errors.

Not tested: real devices, Safari, screen readers.

### Slice 6: category page sort and empty state, search breadcrumbs (deployed 2026-12-10)

Covers plan item A5. Storefront only; no API change.

What changed:

- Category, system, brand and vehicle pages have a sort control (newest, price low to high,
  price high to low). They were fixed to newest first.
- When the buyer's filters leave nothing, the page stays, shows 0 listings and an empty state
  with "Clear filters", and keeps the filter controls. It used to be the 404 page.
- Search results have breadcrumbs.

Checked in the local storefront against the live API, desktop and 375 px:

- `/parts/system/brakes/?sort=price_asc`: 4,828 listings, the first twelve prices ascend (AED
  5.06 to 5.93), the canonical is still `/parts/system/brakes/`, and the page-2 link keeps
  `?sort=price_asc`. "Best match" is not offered.
- `/brands/febest/?condition=REMANUFACTURED`: the page renders with "0 listings match your
  filters", the "Remanufactured" chip, the empty state and a noindex tag. Before this it was a
  404.
- `/brands/zz-not-a-brand/`: still a 404.
- `/search/?q=brake+pad&categoryGroup=Brakes&brand=BREMBO`: Home, All parts, Brakes, BREMBO,
  "brake pad", each earlier step linking to the wider search. Plain `/search/`: Home, All parts.
- Phone: the toolbar shows Filters and Sort side by side.

`next build` succeeds and the landing routes are still rendered on demand, as before. The
storefront has no test runner, so this slice has no automated tests; the checks above are by
hand.

Known limit: price sorting on these pages has the same flaw as on search. It compares raw
numbers across currencies (plan item A8), so a USD-priced part can sit out of order among AED
ones.

**Deployed 2026-12-10** with `./update.sh buyer-marketplace` (commit `5e5d18b`; the API and worker
were not restarted, no reindex or data change). Checked on the live site afterwards:

| URL | Status | Robots | Canonical |
|---|---|---|---|
| `/brands/febest/` | 200 | index, follow | itself |
| `/brands/febest/?condition=REMANUFACTURED` | 200 (was 404) | index, follow plus the added noindex, follow | `/brands/febest/` |
| `/brands/zz-not-a-brand/` | 404 | noindex | none |
| `/parts/system/brakes/?sort=price_asc` | 200 | index, follow | `/parts/system/brakes/` |
| `/parts/system/brakes/page/2/?sort=price_asc` | 200 | noindex, follow | `/parts/system/brakes/page/2/` |
| `/search/?q=brake+pad` | 200 | noindex, follow | `/search/` |

- Brakes sorted by price: the first ten prices ascend (AED 5.06 to 5.83) and the page-2 link
  keeps the sort.
- Febest filtered to Remanufactured shows the empty state; "Clear filters" returns to 17,227
  listings.
- Search breadcrumbs read Home, All parts, Brakes, BREMBO, "brake pad", with working links, on
  desktop and at 375 px. No console errors.

Still open from earlier: on a phone the search toolbar count is cut to "2..".

Not tested: how a search engine treats the two robots tags on the filtered-to-nothing page (the
page's own "index" and the added "noindex"; the stricter one should win); real devices, Safari,
screen readers.

### Slice 7: home entry points and phone header (deployed 2026-12-10)

Covers plan item A7. Storefront only; no API change.

What changed:

- Home section III is now "By vehicle make": the sixteen makes with the most listings that have a
  landing page (Audi 11,647, BMW 8,861, Volkswagen 7,504 and so on), then eight parts brands
  (FEBEST, FEBI, BOSCH, BREMBO, HENGST, HELLA, ELRING, BLUE PRINT). The old list was sixteen
  alphabetical brand values starting with "1623703186".
- Under the hero search: "Have a part number? Type it with or without dashes and spaces, or paste
  several separated by commas."
- New section V, "Buying for a workshop? Send us the list.", plus a footer link and a menu link.
  They open the support form with the subject filled in. The copy states that there is no trade
  account yet.
- Phone header: account and watchlist icons are shown (watchlist from 360 px up).
- Phone search toolbar: the count shows in full ("2,022 parts"); it used to be cut to "2..".

Checked in the local storefront against the live API:

- All 24 new make and brand links return 200 on the live site.
- The trade link opens the support form with "General question" selected and the subject
  "Trade enquiry: parts list".
- At 320, 360 and 375 px there is no sideways scroll. At 375 and 360 px the header shows
  watchlist, account and cart at 44 by 44 px; at 320 px it shows account and cart.
- `next build` succeeds. The storefront has no test runner, so the checks are by hand.

Known limits:

- The parts-brand row depends on the brand column. "ACADIA" (169 listings, a GMC model in the
  brand column) is ninth by count and is only kept out by the row showing eight. The fix is the
  data repair in C1.
- The trade entry is an enquiry form. Trade accounts, quotations and invoices are C4.
- The home page still shows two search boxes on a phone (header and hero). Not changed.

**Deployed 2026-12-10** with `./update.sh buyer-marketplace` (commit `6c8703f`; the API and worker
were not restarted, no reindex or data change). Checked on the live site afterwards:

- Home: the sixteen makes (Audi 11,647 to Cadillac 1,578) and the eight parts brands are listed,
  the part-number line is under the hero search, and the trade section and the footer link both
  point at the support form with the subject filled in.
- Phone (375 px): the header shows watchlist, account and cart; the search toolbar reads
  "2,176 parts" in full; no sideways scroll; no console errors.

Not tested: real devices, Safari, screen readers.

### Slice 8: price sort across currencies (deployed 2026-12-10)

Covers plan item A8. API only; no storefront change and, contrary to the plan's expectation, no
reindex.

What changed: both price sorts compare each part's cheapest matching offer in one currency
(AED) instead of comparing the bare numbers of USD and AED offers.

Measured over the first 200 results of each list (`price-order.mjs` on the live site before;
the new service code run read-only against the live index after, output in
`browse-price-out.txt`):

| List | Out-of-order places before | After |
|---|---|---|
| alternator, low to high | 14 | 0 |
| alternator, high to low | 32 | 0 |
| brake pad, low to high | 2 | 0 |
| whole catalogue, low to high | 1 | 0 |
| bumper bmw, high to low | 1 | 0 |
| Brakes system, low to high | 0 | 0 |
| alternator, used only, low to high | 0 | 0 |

Also in order after: whole catalogue high to low, alternator new only, page 2 of a sorted list,
a sorted list inside a price filter, and a sorted vehicle-mode list. The counts understate the
old problem, because they only count neighbours in the wrong order; the cheapest USD parts were
also pages away from where they belonged.

Speed on the live index: whole catalogue 0.3 to 0.5 s with facets; keyword searches 0.04 to
0.2 s. The first request after a restart compiles the script and took 0.65 s.

Tests: 6 new and 4 updated API tests; all 842 pass. `nest build` succeeds.

Found while checking, not fixed: the price filter compares bare numbers too. "alternator" with
a 100 to 500 filter returned parts up to AED 1,689 (USD 460). See `docs/decisions.md`.

**Deployed 2026-12-10** with `./update.sh api` (commit `ab54dbc`; the storefront and worker were
not restarted, no reindex or data change). Checked on the live site afterwards:

- `price-order.mjs` re-run (`price-order-after.txt`): all seven lists are in order, 0 out-of-order
  places in the first 200 results of each.
- Storefront: "alternator, low to high" shows 75 cards in ascending order (AED 15.96 to 332.62);
  the Brakes system page sorted high to low is in descending order.
- The 102-query set re-run: 0 changed. This slice touches sort order only.
- Speed, end to end from outside: a keyword search sorted by price takes about 0.27 s, the same
  as an unsorted one. The whole catalogue sorted by price takes 0.5 to 0.7 s (1.4 s for the
  first request after the restart), against about 0.35 s for newest first. One slow-search
  warning was logged, for that first request. No errors in the API log.

Not tested: behaviour if a new currency appears that is not in the rate table (it would be
compared unconverted).

### Slice 9: price filter across currencies (deployed 2026-12-10)

Not in the original plan; found while checking slice 8. API and storefront; no reindex.

What changed: a price range is read in the currency the buyer typed it in and converted for each
offer's currency, in results, facets, sort and card prices. The filter says which currency it
is in.

Measured on the first results of each filtered search (`price-filter-check.mjs` on the live
site before, output in `price-filter-before.txt`; the new service code run read-only against the
live index after, output in `browse-range-out.txt`):

| Filter (AED) | Before: parts, and how many were outside the range | After: parts, outside |
|---|---|---|
| alternator, 100 to 500 | 199, 103 outside (highest AED 1,689) | 188, 0 |
| alternator, up to 200 | 227, 185 outside | 42, 0 |
| brake pad, 50 to 150 | 852, 115 of 400 checked outside | 770, 0 of 200 checked |
| whole catalogue, 1,000 to 2,000 | 1,443, 321 of 400 checked outside | 6,544, 0 of 200 checked |
| bumper bmw, from 500 | 30, 0 outside, but most matching parts missing | 163, 0 |
| alternator, used, 100 to 500 | 135, 90 outside | 137, 0 |

Also after: the same range read as USD returns 209 parts, 0 outside; a filtered list sorted low
to high runs from AED 100.66 to 494.87 in order; the condition facet under a price range adds up
to the total (51 new and 137 used, 188); a search with no range is unchanged. Filtered requests
took 0.06 to 0.28 s.

Tests: 18 new and 2 updated API tests; all 860 pass. `nest build` and `next build` succeed.
Local storefront against the live API: the inputs read "Min (AED)" and "Max (AED)"; applying 100
to 500 produces `?minPrice=100&maxPrice=500&priceCurrency=AED` and the chip "Price AED 100-500".
The result counts on that page were still the old ones, because the live API does not convert
yet.

**Deployed 2026-12-10** with `./update.sh api buyer-marketplace` (commit `a875ed8`; worker left
running, no reindex or data change). Checked on the live site afterwards:

- `price-filter-check.mjs` re-run (`price-filter-after.txt`): the six filters return 188, 42, 770,
  6,544, 163 and 137 parts, as predicted, with 0 parts outside the range in each. Read as USD,
  "alternator, 100 to 500" returns 209 parts, 0 outside.
- Storefront: "alternator, AED 100 to 500, high to low" shows "188 parts" and 75 cards priced
  AED 348.85 to 494.87. The Brakes page filtered from AED 1,000 and sorted low to high shows 135
  listings starting at AED 1,004.39, none below 1,000.
- Price sort is still in order on the lists measured in slice 8. The 102-query set: 0 changed.
  No API errors, no console errors.

Not tested: typing a range in a browser while viewing in a currency other than AED (the API side
of that is tested and was checked live); real devices, Safari, screen readers.

### Slice 10: condition words become the Condition filter (deployed 2026-12-10)

A part of plan item B2 (query understanding into visible, removable chips) that needs no reindex.
Storefront and shared package; the API is unchanged.

What changed: a search that names one condition ("used", "second hand", "new", "brand new",
"remanufactured", "refurbished" and short forms) is sent to the same search with that word
removed and the Condition filter set. The filter shows as the normal chip, and a note says what
was read and links to the search as typed.

Checked in the local storefront against the live API, desktop and 375 px:

| Typed | Live today | With slice 10 |
|---|---|---|
| used alternator | 84 parts | 247 parts, "Used" chip, note |
| second hand engine bmw (with a sort) | 0 | 324 parts, sort kept |
| used bumper bmw x5 | 663 loosely matched | 42 parts |
| new shape corolla bumper | unchanged | unchanged: "new shape" is not a condition |
| used alternator, exact words only | 76 | 76: not read |
| used alternator with "New" already chosen | 0 | 0: the buyer's own filter wins |

The "as typed" link opens `?q=used+alternator&synonyms=off`.

Tests: 10 new tests for the reading rule; all 870 API tests pass. `next build` succeeds. The
redirect and the note have no automated test (the storefront has no test runner).

Decided against, with reasons in `docs/decisions.md`: turning vehicle makes and years in a search
into filters. That needs the indexed vehicle data in B1 to B3.

Known limits:

- "remanufactured" and "refurbished" are read, but the catalogue has 9 remanufactured offers
  and no refurbished ones, so those searches end on the no-match page with "show N without
  filters".
- The reading is in the storefront. A request made straight to the API with "used alternator"
  still searches the word.

**Deployed 2026-12-10** with `./update.sh buyer-marketplace` (commit `3456594`; the API and worker
were not restarted, no reindex or data change). Checked on the live site afterwards:

- "used alternator", "second hand engine bmw" (with a sort) and "brand new shock absorber"
  answer with a redirect to the filtered search; "new shape corolla bumper", "used alternator"
  with exact words, "used alternator" with New already chosen, and plain "alternator" do not.
- "used alternator" lands on 247 parts, all 75 cards on the page are used, with the note. The
  "as typed" link opens the exact-words search (76 parts).
- Typing "used headlight" into the header search box and pressing Enter lands on 1,239 used
  headlights with the note. No console errors.
- Audit set, with these two queries judged on the storefront: 70 pass, 20 partial, 12 fail (was
  68, 20, 14). `verdicts-after10.json`.

What still fails (12): four vehicle-plus-part queries, two partial part numbers, and the six
Arabic and transliterated queries.

Not tested: real devices, Safari, screen readers.

### Slice 11: suggestions for a partial part number (deployed 2026-12-10)

Closes the last part of F4 that needs no reindex. API and storefront.

What changed: a part-number search that matches nothing lists up to five listed numbers that
start with what was typed, each with its part count. The typed number is not replaced.

Checked by running the new service code read-only against the live index
(`browse-partial-out.txt`):

| Typed | Live today | With slice 11 |
|---|---|---|
| `52119604` | 0, nothing offered | 0; offers 521196048 (1 part) and 5211960481 (1 part) |
| `A21282001` | 0 | 0; offers A2128200139 (3 parts) |
| `2128200` | 0 | 0; offers A2128200139 (3) and two more numbers |
| `HK83-3C66` | 0 | 0; offers HK833C662BB (2) and others |
| `1811-Z16`, `37125-HG`, `8R0807453` | 0 | 0; each offers the one full number |
| `ZZ99-000-XX1`, `9999999999` | 0 | 0, nothing offered: nothing starts with them |
| `5211960481`, `52119-60481` | the part | unchanged, no extra request |

A no-match number search costs two extra requests and took 0.07 to 0.45 s in total.

Tests: 10 new and 2 updated API tests; all 880 pass. `nest build` and `next build` succeed.
Local storefront with those suggestions fed in (`slice11-preview.js`), desktop and 375 px: the
page lists the numbers with counts, and choosing 5211960481 lands on the one part.

Known limits: a fragment under six characters gets no suggestions; a number that appears only
in a listing title is not found; the suggestions respect the buyer's filters, so a filtered
search may offer fewer.

**Deployed 2026-12-10** with `./update.sh api buyer-marketplace` (commit `9c0430c`; the worker was
not restarted, no reindex or data change). Checked on the live site afterwards
(`live-slice11-out.txt`):

- Eight partial numbers each return 0 parts with suggestions; all 18 offered counts equal the
  total of a search for that number. Two unknown numbers and the five-character "36727" offer
  nothing. Full numbers and word searches are unchanged. Responses took 0.3 to 0.9 s end to end.
- Typing "52119604" into the header search box lands on "No listing carries 52119604" with the
  two numbers; choosing 5211960481 opens the one Land Cruiser Prado bumper. "ZZ99-000-XX1" keeps
  the plain message. No console errors.
- Audit set: the other 100 queries are unchanged (`o1-after11.json`). With E23 and E24 now
  passing: 72 pass, 20 partial, 10 fail (was 70, 20, 12). `verdicts-after11.json`.

What still fails (10): four vehicle-plus-part queries and the six Arabic and transliterated
queries. Both need a reindex or a decision (Stage B).

Not tested: real devices, Safari, screen readers; the suggestions at phone width on the
deployed site (checked locally at 375 px before the deploy).

### Slice B1: persistent condition control (deployed 2026-12-11)

Section 8.4, slice B1. Storefront and shared rules only; the API is unchanged.

What changed: an All / New / Used control in the second header row, the same on phone and
desktop. The choice is remembered on the device and applied as the `condition` URL parameter.
Rules: `docs/decisions.md`, 2026-12-10.

Checked in the local storefront against the live API:

| Step | Result |
|---|---|
| Choose Used on the home page | control shows Used; header category links gain `?condition=USED` |
| Search "alternator" from the header | lands on `?q=alternator&condition=USED`, 247 parts, Used chip |
| Remove the Used chip | 379 parts, control back to All, choice cleared |
| Choose New, then Used, on the results | 132, then 247 |
| Open `/search/?q=alternator` directly with Used chosen | the page reloads itself as `&condition=USED`, 247 parts |
| Search "52119-60481" with Used chosen | no condition added, 1 part, note that the choice is not applied to a part-number search |
| Open the Brakes system page with Used chosen | reloads as `?condition=USED`, 1,570 listings, all 48 cards used; canonical unchanged |
| New, then All, on that page | 3,258, then 4,828 (1,570 + 3,258) |
| Change Used to New in the filter panel | 1,430 brake pads; the control and the saved choice follow |
| No saved choice, tick Used in the filter panel | 746 parts; nothing is saved |
| 375 px and 320 px | vehicle and control share a line, the category rail takes the next; no sideways scroll; buttons 44 px high |

Tests: 17 new for the shared rules; all 897 API tests pass. `nest build` and `next build` succeed.

One reading I could not explain: the first time New was chosen on the alternator search the
local page showed 0 parts. The same steps gave 132 in two repeats, and twelve direct calls to
the live API all returned 132. The local dev server keeps cached API responses between runs; I
did not find the cause.

Known limits: a link the page did not decorate shows the unfiltered list for about a second
before it reloads with the condition; related parts on a product page do not follow the choice;
the choice is per device.

**Deployed 2026-12-11** with `./update.sh buyer-marketplace` (commit `05ceb88`; the API and worker
were not restarted, no reindex or data change). Checked on the live site afterwards:

- Alternator search: All 379, New 132, Used 247; removing the Used chip returns to 379 and
  clears the choice. New was chosen twice and gave 132 both times, so the single 0 seen locally
  did not occur on the live site.
- Brakes system page opened by its plain URL with Used saved: reloads as `?condition=USED`,
  1,570 listings, all 48 cards used. New gives 3,258.
- "transmission lexus" with New saved: 0 parts, "40 parts are listed in other conditions"; the
  link shows the 40 and clears the choice.
- "A 212 820 01 39" with New saved: no condition added, 3 parts, the part-number note shown.
- Server-rendered HTML of the home, search and Brakes pages carries the control and no link with
  a condition parameter. Canonical and robots tags are as before, including on
  `/parts/system/brakes/?condition=USED` (canonical to the unfiltered page).
- 375 px: vehicle and control on one line, the category rail on the next, no sideways scroll.

Not tested: real devices, Safari, screen readers; two tabs changing the choice at once.

### Slice B2: vehicle and part in one search (vehicles; deployed 2026-12-12)

Section 8.4, slice B2. API and storefront. Rules: `docs/decisions.md`, 2026-12-11.

What changed: the make, model, chassis code and year in a typed search are read out and become
the scope; the rest is searched as the part. The storefront shows the reading as two removable
chips with a note, and a stated "nothing listed for this vehicle" page with wider options.

Checked by running the new code read-only against the live index, with vehicle names taken from
the live picker (`vehicle-out2.txt`, 40 queries):

| Typed | Live today | With B2 |
|---|---|---|
| mercedes w222 headlight | 0 | 7, read as S-Class (W222): S500 and S550 listings for 2014 to 2020 |
| mercedes w221 headlight | 0 | 15, the 2007 to 2013 ones; none shared with W222 |
| camry 2019 radiator | 0 | 12 Camry radiator listings, 2019 ones first |
| honda civic alternator | 0 | 1 |
| nissan sunny door handle | 17, Murano and Altima handles | 0, stated; offers Nissan (18) and any vehicle (1,429) |
| toyota land cruiser headlight left | 84, a Prado bumper first | 0, stated; offers Toyota (4) and any vehicle (225) |
| bmw f10 gear selector | 14, mixed generations | 2, both 2011 to 2016 |
| golf mk7 tail light | 21, 2010 to 2012 first | 9, all 2015 to 2021 or part numbers of that generation |
| lexus is 250 headlight | 211, washer nozzles first | 13, the headlight unit first |
| mercedes c200 w205 control arm | 421 | 35, C-Class 2015 to 2021 |
| range rover sport bumper | 970 | 23 |
| brake pads for toyota camry | 85 | 17 |
| bmw brake disc | 102 | 197 (parts whose make field says BMW now count) |
| audi a6 bonnet | 44 | 62 |
| genuine toyota oil filter | 8, loosely matched | 0; offers "toyota oil filter" (5) |
| side mirror range rover | 85, any Range Rover mirror part | 5 side, door or wing mirrors |
| spark plug, leaf spring, alternator, toyota 5211960481 bumper | unchanged | unchanged, nothing read |

A search with a reading took 26 to 165 ms on the server, one request when something is found
and three when the vehicle has nothing.

Tests: 50 new (37 for the reading, 11 for the order of fallbacks, 2 for the scope in the query);
all 947 API tests pass. `nest build` and `next build` succeed.

Local storefront with six of those answers fed in (`b2-preview.js`), desktop and 375 px: chips,
note, the no-vehicle-match page and its links, the closest-searches page.

Counts that fall are deliberate: the old numbers included listings matching any three of four
words. Two worth knowing: "side mirror range rover" 85 to 5, and "genuine toyota oil filter" 8
to 0 with a one-click alternative.

Not done from the B2 plan at this point: brand words as a brand filter (audit G03, G04; built
next, see "Slice B2, brands" below), side and position as filters, ranking compatibility rows
above title matches.

Known limits:

- A typed year orders results and does not filter them.
- Generation years follow US model years; a 2013 European-market W222 listing that does not
  carry the code is not found under "w222".
- Some results arrive through compatibility rows whose quality varies ("2014 CLA250 Headlight
  Switch" under S-Class W222). They are shown as listed, with no fit label.
- A misspelt part with a model that has nothing ("nissan sunny dor handel") gets a plain zero.

**Deployed 2026-12-12** with `./update.sh api buyer-marketplace` (commit `eca0990`; the worker was
not restarted, no reindex or data change). Before the deploy the run-time lookup of the vehicle
names was checked by booting the search controller in a Nest test container. Checked on the
live site afterwards (`live-b2-out.txt`):

- 27 searches return what the read-only run returned. For each, the count-only request gives
  the same total, and all 8 offered alternatives return exactly the count shown.
- The first search 33 seconds after the restart already carried a reading (1.5 s; later ones
  about 0.3 s).
- Storefront: typing "used headlight mercedes w222" gives the Used filter, the vehicle chip and
  the part chip, 7 used parts, no fit label on any card. Removing the vehicle chip gives 1,239
  used headlights. "nissan sunny door handle" at 375 px shows the no-vehicle page; its Nissan
  button opens 18 parts. No console errors.
- No seller field in any response checked.

Audit set (`o1-afterB2.json`, `verdicts-afterB2.json`): 29 of 102 results changed. Scored on the
storefront: **84 pass, 12 partial, 6 fail** (was 72, 20, 10). The six fails are the Arabic and
transliterated queries.

**Regression found by the re-run, fixed and deployed the same day (commit `479ee5d`):** "oem bmw water pump" fell
from 132 to 2 and "genuine toyota oil filter" from 8 to 0, because "oem" and "genuine" became
required in the title once the make left the text. Inside a reading these words now order the
results instead (83 BMW water pumps with the OEM-titled ones first; 5 Toyota oil filters), and
the page says so. The same change makes every stated ordering strict. Read-only replay:
`vehicle-prov-out.txt`; all 948 API tests pass; both builds succeed.

Checked on the live site after the fix (`live-b2-fix-out.txt`, `o1-afterB2fix.json`):

- "oem bmw water pump" returns 83 parts; the two whose titles say OEM are first and the other
  eight on the page do not say it. "original bmw water pump" orders by "original" the same way.
  "genuine toyota oil filter" returns 5.
- With a price sort the 83 are in price order and the note says "under Best match". With exact
  words nothing is read and the old 132 loose matches return.
- "oem water pump", with no vehicle in it, is unchanged at 56.
- The audit set: only those two queries changed since the B2 deploy. Score: **85 pass, 11
  partial, 6 fail** (`verdicts-afterB2fix.json`).

Not tested: real devices, Safari, screen readers. Search requests in the seconds before the
vehicle names had loaded were not observed, because they had loaded by the first check.

### Slice B2, brands: a product brand read out of the search (deployed 2026-12-12)

The rest of B2 that needs no reindex. API and storefront. Rules: `docs/decisions.md`,
2026-12-12.

What was measured first (read-only, `diag-brand-out.txt`, `brands-live.json`): the brand field
holds 426 values for visible parts and 25,229 visible parts have none. The values include
vehicle makes, placeholders, part names and several spellings of one brand, so the list of
brands that can be read is a reviewed one (`product-brands.ts`, 90 brands).

What changed:

- `readBrandQuery` finds a listed brand in what the vehicle reading left. The rest is searched
  inside "the brand field or the title names the brand".
- `browsePartsReadingQuery` (renamed from `browsePartsReadingVehicle`) runs both readings. With
  nothing under the brand it returns `brandReading.wider`: the part under any brand, and with a
  vehicle the brand for any vehicle and the part for the vehicle under any brand.
- Storefront: brand chip, `SearchReadAsBrand` note, `SearchNoBrandMatch` page.

Read-only replay against the live index (`brand-replay-out.txt`, 70 searches; live totals from
`brand-live-before.json`):

| Typed | Live today | With this slice |
|---|---|---|
| lemfoerder | 4 | 1,426 |
| lemförder | 4 | 1,426 |
| bosh wiper | 0 | 46 |
| brake pads by brembo | 8 | 238 |
| genuine bosch alternator | 1 | 23, the one that says Genuine first |
| bosch brembo brake pads | 12 | 328 (either brand) |
| brembo brake pads | 238 | 238 |
| bilstein shock absorber | 36 (24 are Febi Bilstein) | 12, all Bilstein |
| bilstein | 2,870 (mostly Febi Bilstein) | 18 |
| bosch front brake pads set | 393 (any three of five words) | 3, all Bosch |
| blue print oil filter | 134 (any three of four words) | 55, all Blue Print oil filters |
| dorman brake pads | 1,858 other brake pads under a notice | 0, with "Any brand · 1,858" |
| brembo brake disc bmw f10 | 0 | 0, with three offers: 19, 113 and 1,808 parts |
| brembo brake pds | 379 for "brembo brake" under a notice | 0, with "brembo brake" · 381 offered |

The other 56 searches return the same total as today or a few more. All 19 offered wider
searches return exactly the count shown (`brand2-replay-out.txt`). No seller field in the nine
full responses captured (`brand-dump.json`).

The 102-query audit set through the new code (`audit-replay-out.txt`, against
`o1-afterB2fix.json`): 96 identical, 6 read a brand, 2 changed, both as intended (G03
"lemfoerder" 4 to 1,426; G05 "mann filter" 292 to 299).

Tests and builds: 981 API tests pass (33 new); `nest build` and `next build` succeed; storefront
type check and lint are clean.

Local storefront preview with the captured responses, desktop and 375 px: one brand, a brand
alone, two brands, vehicle and brand together, an origin word, nothing under the brand (with and
without a vehicle), and a misspelt part. Chips remove the right words, offered buttons carry
the counts, no sideways scroll at 375 px.

Known limits:

- A misspelt part beside a brand ("brembo brake pds") now needs one more click than before.
- The brand chip does not tick the sidebar's Brand filter.
- A brand name outside the list is searched as words, as before. Schnieder, Topdrive and
  Maxpart are left out because they look like a supplier's label.
- "genuine" still orders results and does not filter by origin.

Not tested before the deploy: the live site; real devices, Safari, screen readers; a price or
newest sort in the local preview, which passes sorted requests to the live API.

**Deployed 2026-12-12** with `./update.sh api buyer-marketplace` (commit `5b6c9b1`; the worker was
not restarted, no reindex or data change). Checked on the live site afterwards
(`live-brand-out.txt`):

- All 70 brand searches return the total and the reading the read-only run returned. For each,
  the count-only request gives the same total. All 18 offered wider searches open to exactly
  the count shown. No seller field in any response. None took over 1.5 s.
- Storefront: "genuine bosch alternator" sorted by price shows 23 parts in price order and the
  note says "under Best match". "brembo brake disc bmw f10" shows the three chips and the three
  offers; the first opens 19 parts with the vehicle chip and the part chip. Typing "used bosch
  alternator" in the header gives the Used filter, the Bosch chip and the part chip, 4 parts.
  "lemfoerder" at 375 px shows 1,426 parts with one chip and no sideways scroll. Search pages
  keep `noindex, follow` and the same canonical. No console errors.

Audit set (`o1-afterBrand.json`, `verdicts-afterBrand.json`): two totals changed since the last
run (G03 "lemfoerder" 4 to 1,426; G05 "mann filter" 292 to 299) and three brand searches show
the same parts in a different order. Score: **86 pass, 10 partial, 6 fail** (was 85, 11, 6).

Still not tested: real devices, Safari, screen readers.

### Step B0: database counts and nginx log read (2026-12-12, read-only)

Approved by the owner on 2026-12-12. Nothing was written. The database script ran in one
transaction opened READ ONLY with a 90-second cap per statement, and read counts only. The log
was filtered on the server at low priority and IP addresses were removed there. Scripts and
output: `b0-db.js`, `b0-db-out.txt`, `b0-db2.js`, `b0-db2-out.txt`, `b0-nginx.cjs`,
`b0-nginx-out.txt`, `nginx-search-30d.tsv.gz`, `b0-typed.json`.

The catalogue: 317,272 parts, 106,671 with an active offer (the same number the index holds),
251,672 offers of which 106,807 are active.

**1. Fitment rows.** 1,624,845 rows on 194,437 parts. **None comes from one of the four approved
exact-fit sources**, so no part can carry a positive fit label today and none does.

| Source | Level | Rows | Parts |
|---|---|---|---|
| TITLE_MVL | B | 540,441 | 142,991 |
| MVL_BACKFILL | B | 417,395 | 21,298 |
| FEBEST_WEBSITE_MVL | B | 397,281 | 4,473 |
| EBAY_MVL | B | 121,023 | 5,225 |
| LEMFORDER_FCPEURO_MVL | B | 95,763 | 910 |
| OE_BACKFILL | C | 35,681 | 10,384 |
| no source | D | 10,530 | 10,431 |
| others (TITLE_MVL level C, MVL_OE_CROSS_REF, TITLE_PARSE) | B to D | 6,731 | about 900 |

Of the 106,671 visible parts:

- 73,478 have at least one fitment row (1,163,043 rows). By where the rows come from: 10,559
  parts have a row from a catalogue or a compatibility list (Febest's site, the FCP Euro
  Lemförder data, eBay compatibility lists, OE cross-reference); 58,047 have only rows worked out
  from the title; 4,872 have only the remaining kinds.
- 8,274 more have a compatibility list stored on the part and no fitment row.
- 24,919 have no vehicle data of any kind.
- 49,036 of 149,114 vehicle configurations have at least one row.

The part-level field says otherwise and should not be read as proof: 67,312 visible parts have
fitment status CONFIRMED and 68,202 carry the flag MVL_VERIFIED, which records that the vehicle
was matched to the vehicle list, not that the part fits it.

**2. Part-number rows.** 69,218 rows in three types: BRAND_MPN 60,705 (25,824 visible parts),
OEM_CROSS_REFERENCE 4,769 (4,738 visible parts, all from Febest's site), SELLER_SKU 3,744 (2,960
visible parts). There are no superseded-number rows. Most numbers live on the part itself: of
the visible parts 100,530 have a manufacturer number (4,880 of them a placeholder such as
"USED"), 97,050 have OE numbers, none has a genuine-OEM number, and 3,062 have no number
anywhere.

**3. Universal parts.** No part is flagged universal and no fitment status says so. 37 visible
titles contain the word.

**4. Search outbox.** Nothing pending or failed. 702,952 rows are done and have never been
pruned. Rows are written when offers change (107,605 on 2026-12-06, 99,912 on 2026-12-09, 3,073
on 2026-12-10), matching the offers updated on those days. 12,749 parts were updated since the
last outbox row with no offer change; 3,092 were enriched in the last day. Whether enrichment
changes anything the index holds was not established.

**5. `/v1/search` is in use.** 2,157 requests in 30 days to `/api/v1/search`, all but seven from
a server-side Node client, between 05:00 and 19:00 UTC, with typed searches ("Mercedes benz
headlock", "Throttle for Audi A3 2015 1.4 TFSI") and the parameters q, pageSize, make, model,
year, partType, category, condition, inStock, sort and page. The caller is RealTrack's staff
Parts Search screen (`realtrackapp/backend/src/parts-search`), which uses `/v1/search` as its
public source and health probe, `/integrations/realtrack/search` (the same query path, keyed) for
its internal one, and `/search/suggest` and `/search/parts`. The internal route has requests in
the log too; a clean 30-day total for it was not taken.

**Also measured, for B3:** active offers are USED 77,536, NEW 29,262, REMANUFACTURED 9; priced
in USD 77,981 and AED 28,826. Of visible parts 26,272 have a position, 102,871 a part type, and
14,906 no brand.

**What buyers search (30 days, 2026-11-11 to 2026-12-11).** The log has no visitor id, and
crawlers that present as browsers cannot be told from people, so these are indications.

- Search-page requests carrying a search text, from browsers: 51,438 came from an ad link, and
  51,436 of those are one TikTok landing search, "complete engine". 37,011 were full page loads,
  80% of them a part number alone (arrivals on a part-number link). 5,974 were in-app requests.
- Typing is best seen in the autocomplete calls: 2,927 from browsers, about 816 runs of typing.
  By what was typed: part words only 40%; a vehicle and a part 28% (model 17.5%, make 10.3%); a
  part number 13%, a number with words 8%; Arabic script 10% (some of it not about parts); a
  product brand 0.2%.
- Buyers type VINs into the search box ("WDCYC7AF3AX182379", "VIN / Chassis No. is ..."). The
  search treats one as a part number and finds nothing.
- Arabic searches for parts are real: a Mercedes engine by model and year, a Subaru Impreza 2008.

Housekeeping seen in passing, not acted on: the nginx container log is one 11.8 GB file with no
rotation.

Not established: a 30-day total for the internal RealTrack route; why the index holds 12,289
manufacturer numbers reading "USED" when the database has 4,880 placeholders on visible parts;
whether enrichment updates change indexed fields.

### Slice B3, code: the v4 index builder and rebuild job (code deployed 2026-12-12; no index yet)

Code only. No index was created, nothing was deployed, and no production data was changed. The
production database was read once, read-only, for the dry run below.

What was built (all under `apps/api/src/modules/search/index/` unless noted):

| File | What it is |
|---|---|
| `storefront-index.schema.ts` | Mapping of `canonical_parts_v4`. Strict. Fields the route reads keep their name, type and analyser |
| `storefront-document.builder.ts` | The one builder of a storefront search document |
| `storefront-part.loader.ts` | The one loader, used by the bulk job and the single-part write |
| `storefront-rebuild.ts`, `src/rebuild-storefront-index.cli.ts` | The rebuild job: full build, catch-up (`--since`), dry run |
| `storefront-indexer.service.ts` | Shadow write from the search outbox, off unless `STOREFRONT_INDEX_SHADOW_WRITE=1` |

Changed existing files: `search-document.builder.ts` (an option on the offer filter, default
unchanged), `search-outbox.service.ts` (calls the shadow writer after a successful write),
`search.module.ts`, `package.json` (one script).

What the builder decides, against the plan in 8.4 and 8.10:

- **Vehicle filter.** `fitments` is a fitment row at level A or B with confidence 0.8 or more,
  from any source: the rule the bulk script used for most of the live index. `fitmentsListed`
  is the subset from FEBEST_WEBSITE_MVL, LEMFORDER_FCPEURO_MVL, EBAY_MVL or MVL_OE_CROSS_REF.
  `fitmentsConfirmed` is the subset from the four approved sources, so it is empty today.
  Level C and D rows are not indexed; the dry run counts them.
- **Vehicle names.** Instead of the three fields in 8.4 there are two: `vehicleModels`
  ("toyota|camry") and `vehicleModelYears` ("toyota|camry|2019"), keyed the way the search
  reads a vehicle and using the picker's year rule. They come from rows that are in `fitments`,
  and from the part's own compatibility list when the vehicle tables hold that model for that
  make. A year without its model is not indexed, and `makes` already covers makes.
- **Numbers.** `searchNumbers` and `normalizedPartNumbers` are filled from the part's own
  columns and number rows on every part. Seller-SKU rows are left out of every number field.
  Placeholder values are dropped by the existing rule.
- **Conditions** are rolled up to the part. They were empty on every live document.
- **Prices.** `offers.priceAed` and `minPriceAed` at the checkout rate table. `minPrice` and
  `offers.price` stay as stored.
- **Offers priced at zero** stay, as in the live index. The dry run counts them.
- **Not indexed:** descriptions, raw number rows, raw compatibility JSON.
- **Not built:** `supersededNumbers`, `universal`, `interchangeNumbers` (the existing
  `interchangePartNumbers` already holds cross-references).

What the job guarantees:

- It writes to `canonical_parts_v4` only; any other index name throws before a request is made.
- It never moves an alias and never deletes an index.
- PostgreSQL is opened with `default_transaction_read_only=on`, and the job stops if the session
  is not read-only. It does not load the Nest app, so none of the app's start-up writes happen.
- A dry run does not create an OpenSearch client.
- A catch-up refuses to run when the index is missing, so OpenSearch cannot create it with a
  guessed mapping. The shadow writer skips for the same reason.
- A full run ends by removing documents for parts that are no longer eligible. A limited run and
  a run with failures do not.

Checked:

- 66 new tests (builder 38, job and loader 19, shadow writer and outbox 9). All 1,047 API tests
  pass in 87 suites. `nest build` succeeds. `tsc --noEmit` shows only the two unrelated spec
  errors that were there before. Prettier is clean on the new files.
- The API's ESLint is not clean on the new files or on the existing ones around them (the
  `no-unsafe-*` family on untyped Prisma and OpenSearch values); it was not made a gate.
- The compiled CLI starts, and stops with a clear message when the database URL is missing or
  `--since` is not a time.
- The comparison script (`b3-bundle-parity.js`) was run read-only with the live index on both
  sides: 41 items (searches, filtered pages, suggestions, picker counts) identical, 134 searches,
  no errors. So a difference it reports later is a real one.

**Dry run against the production database (2026-12-12, approved, read-only).** The compiled job
was packed into one script (`b3-bundle-dryrun.js`) and run inside the API container at low
priority, first on 3,000 parts, then on all of them. The session reported read-only, and a test
write was refused by PostgreSQL before any part was read. OpenSearch was not contacted. Output:
`b3-dryrun-3000-out.txt`, `b3-dryrun-all-out.txt`.

| | Dry run (v4 documents) | Live index, 2026-12-10 |
|---|---|---|
| Documents | 106,671, none failed | 106,671 |
| With a vehicle configuration (`fitments`) | 68,025 | 68,025 |
| With a make | 80,050 | 80,050 |
| With a cross-reference number | 4,738 | 4,738 |
| With a category group | 61,338 | 61,338 |
| With a brand | 81,572 | 81,442 |
| With a manufacturer number | 94,421 | 94,295 |
| With OE numbers | 95,083 | 94,959 |
| With a normalised number | 99,941 (93.7%) | 28,784 (27%) |
| With part-level conditions | 106,671 | 0 |
| Offers by currency | USD 77,964, AED 28,826 | USD 77,964, AED 28,826 |

New fields: `searchNumbers` on 99,941; `fitmentsListed` on 10,536; `fitmentsConfirmed` on 0;
`vehicleModels` on 72,501 (4,476 more parts than have a configuration, from compatibility
lists); a part type read from the title on 41,829 (62 distinct); side on 18,650; positions on
37,526; brand kind: 45,807 vehicle make, 35,765 parts brand, 25,099 no brand.

Other figures: 106,790 offers, none priced at zero or below; 1,163,043 fitment rows on visible
parts, 1,152,666 of them in the vehicle filter (the rest are level C or D); 6,730 parts have no
indexable number (3,062 have none at all, the others only placeholders). The documents are
377 MB of JSON; the largest is 520 KB with 5,147 configurations. Speed was 411 parts a second
with two workers at low priority, so the real run is a matter of minutes.

What the dry run changed:

- The title classifier read spelling groups as part types: a "Second Row Center Seat Headrest"
  came out as "Center". The groups `light`, `aluminum` and `center` are now excluded from part
  types (`part-type-classifier.ts`). The staff index uses the same classifier, so its part-type
  facet gets the same correction; whether the leak reached it (the groups were added on
  2026-12-10 and the worker was not restarted in the deploys since) was not checked.
- The job's report now lists the most common part types read from titles.
- The vehicle filter matches the live index at part level (68,025 on both), so the first
  expected difference in the earlier draft of this section does not apply.

Expected differences when v4 is compared with the live index, each to be counted then:

1. A search for a seller SKU stops matching through `normalizedPartNumbers`.
2. Number matches rise where the live index has no normalised number.
3. `GET /search/facets` returns condition buckets; they are empty today.
4. Small differences in brand and number coverage (about 130 parts each). Whether they are two
   days of data changes or a difference between writers is for the comparison to show.

Seen and left alone: part types read from titles are right for the common cases but not checked
one by one ("Trunk" covers "boot", which also appears in "CV boot"). Nothing reads the field
yet; it needs a review before the grouped autocomplete (B6) uses it.

Not tested, because each needs an approval:

- Index creation, the bulk write, the sweep, the shadow write, and the comparison of v4 with the
  live index.

Evidence in `tmp/search-nav-audit-2026-12-10/`: `b3-bundle-dryrun.js`, `b3-bundle-parity.js`,
`b3-parity-selftest.json`, `b3-parity-selftest-out.txt`, `b3-parity-audit.json`,
`b3-dryrun-3000-out.txt`, `b3-dryrun-all-out.txt`.

**Deployed 2026-12-12** with `./update.sh api worker` (commit `e44d6df`; log
`/home/ubuntu/deploy-search-nav-b3.log`). The shadow write flag is not set in either container,
no index was created and no data was changed. The worker was restarted for the first time since
2026-12-09, so it now also runs the search read-path commits made since then; none of them
changes what the worker writes. Its enrichment queue resumed within half a minute.

Checked afterwards:

- Server on `e44d6df`; API healthy; worker up, its outbox runner started, no errors in either
  log in the first minutes.
- Indexes and alias exactly as before: `canonical_parts` 213,461 and `canonical_parts_v3`
  213,462 stored documents, `parts_search` → `canonical_parts_v3`. There is no
  `canonical_parts_v4`.
- The rebuild CLI is in the API image and stops on a bad argument before connecting to anything.
- The 102 audit searches against the live site (`o1-afterB3.json`): all 200, none over 1.5 s,
  every total and first page identical to the run before this deploy.
- The storefront responds; a search response carries no seller id, name, SKU or feed tag; the
  staff route `/api/v1/search` answers.

Order from here, each step its own approval: ~~dry run (read-only)~~ done → ~~deploy the API and worker~~ done →
create the index and run the job in a standalone container → turn the shadow write on →
catch-up → comparison report → B4.

---

## 8. Stage B: detailed plan (2026-12-10)

This replaces the six-row Stage B table in section 4. It was written after slices 1 to 11, which
changed what Stage B has to do, and after a second read-only look at both live indexes
(`tmp/search-nav-audit-2026-12-10/diag-b-out.txt`). Nothing in this section has been built.

### 8.1 What changed since the first plan

Most of what the first plan gave to the newer search route was done on the storefront's own route
instead, at query time: part numbers in any form, condition filter, synonyms, spelling, stated
relaxation, price sort and filter in one currency, partial numbers. Those are live and tested.

Two Stage B items turn out not to need the reindex at all: the persistent condition control, and
a first version of "vehicle and part in one search". An earlier report said everything left
needed a reindex or a decision; that was wrong for these two.

What is still open, from the audit set (72 pass, 20 partial, 10 fail):

| Group | Queries | What is missing |
|---|---|---|
| Vehicle plus part | 4 fail, 9 partial | The vehicle in the query is matched as title words only. "mercedes w222 headlight" misses S-Class headlights that do not say W222; "nissan sunny door handle" shows other Nissans without saying there are none for Sunny |
| Arabic and transliterated | 6 fail | No Arabic or transliteration handling. Decision D3 |
| Brand spelling and enforcement | 3 partial | "lemfoerder" finds 4 of 1,421; "brembo brake disc bmw" does not hold BMW |
| Data | 2 partial | New parts labelled used (Stage C1) |
| Numbers | 3 partial | A neighbouring number mixed in; a number present only in a title; no one-line-per-number view for a pasted list |

### 8.2 What the live indexes look like today

Read-only, 2026-12-10. Both indexes hold the same 106,671 parts (500 sampled ids from each were
all present in the other).

| | Storefront index `canonical_parts` | Newer index `parts_search` → `canonical_parts_v3` |
|---|---|---|
| Used by | the storefront (`GET /search/parts`), vehicle picker, autocomplete | `GET /v1/search` only; no storefront page calls it |
| Size | 176 MB | 389 MB |
| Normalised part numbers | 28,784 parts (27%) | 106,671 (100%) |
| Interchange numbers | 4,738 parts | 0 |
| Superseded numbers | no field | 0 |
| Fitments | 68,025 parts | 35,610, and falling |
| Vehicle make | 80,050 parts | 63,007 |
| Vehicle model | no field | 56,886 parts, 21,915 distinct values (uncleaned) |
| Part type from the title | no | 45,205 parts; 11,633 of them hold the provenance word `salvage_oem` |
| Condition at part level | empty | 106,671 |
| Manufacturer number is the word `USED` | no | 12,289 parts |
| Offer currencies | 77,964 USD, 28,826 AED | same |

Server: OpenSearch 2.11, one node, green, 108 GB free of 192 GB. A third index of this size fits
many times over.

Three defects found in this pass:

1. **The newer index loses fitments.** Its indexer does not load the fitment source
   (`index/search-indexer.service.ts:71-73`), and the document builder requires an approved
   source, so every part it re-indexes ends with none. All 57,138 parts re-indexed in December
   have zero fitments; parts last indexed in August to November have them on about 70%.
2. **The two indexes mean different things by "fitment".** The storefront index's 68,025 come
   from more than one writer: the live path requires an approved source
   (`opensearch.service.ts:575-582`), the bulk script does not
   (`scripts/reindex-active-from-db.mjs:299-301`). Cards stay honest because the label is decided
   per part by the API, not by the index. But the vehicle filter's contents depend on which
   writer touched a part last.
3. **Four writers, four document shapes.** The live path, two bulk scripts and the newer indexer
   each build the document their own way. The mjs script carries hand-copied brand and make
   rules.

The newer route does not fix the four failing vehicle queries either. It reads the vehicle but
only boosts on it: "nissan sunny door handle" leads with Murano and Altima handles there too.

### 8.3 Recommendation: one index, on the storefront's route

The first plan said to move the storefront to the newer route (decision D5). I now recommend the
opposite direction:

- Keep `GET /search/parts` and its response as the storefront's search. Eleven slices of
  behaviour and 880 tests sit on it, and the storefront's URLs, filters and SEO rules are built
  around it.
- Give it a new index, `canonical_parts_v4`, that keeps every field the route reads today under
  the same name and analyser, and adds the fields the newer index got right.
- One document builder and one writer for it. Retire the second index and the other writers
  after a rollback window.
- Bring the query parser (`query/query-parser.ts`) to the storefront route. `GET /v1/search`
  stays as a thin second entry onto the same index, or is removed if step B0 shows nothing calls it.

Why: moving the storefront to the newer route means rebuilding all eleven slices there and
proving parity on behaviour. Moving the index under the existing route only has to prove that
the same queries return the same parts, which can be checked mechanically before anything is
switched.

### 8.4 Slices

Effort: **S** up to a day, **M** two to three days, **L** about a week.

| # | Slice | Needs | Effort |
|---|---|---|---|
| B1 | Persistent condition control | no reindex | M |
| B2 | Vehicle and part understood in one search | no reindex | L |
| B0 | Read-only database check | your approval (read-only) | S |
| B3 | Build `canonical_parts_v4` beside the live indexes, with a parity report | your approval (new index, rebuild job) | L |
| B4 | Switch the storefront to v4, single writer | your approval (deploy); deleting the old indexes later is a separate approval | M |
| B5 | Vehicle mode in tiers | B4, decision D4 | M–L |
| B6 | Grouped autocomplete | B4 | M |
| B7 | Arabic and transliterated queries | decision D3, a Gulf Arabic reviewer; no reindex | M |

#### B1. Persistent condition control (no reindex)

- A three-way control in the header: All, New, Used. Remembered on the device, like the vehicle.
- Applies on search, category, brand and make pages and the vehicle picker's "shop parts" link.
  It is the same `condition` parameter the filter panel already uses, so the URL stays the
  source of truth and a shared link shows what the sender saw.
- Always visible as a removable chip. A page that is empty only because of it says so and offers
  "Show all conditions".
- Not applied to a part-number search: a number that exists must never be hidden by a remembered
  preference. The page says "Showing all conditions for a part number" instead.
- Same control and logic on phone and desktop.
- Canonical URLs and indexing rules do not change: a condition-filtered category page keeps its
  canonical to the unfiltered page, as filtered pages do today.
- Files: `Header.tsx`, a small context beside the vehicle one, `lib/filter-params.ts`,
  `lib/taxonomy.ts`, `app/search/page.tsx`, `TaxonomyLanding.tsx`.
- Open question for you: whether Remanufactured (9 offers) gets its own position or sits under New.
  I would leave it out of the header control and keep it in the filter panel.

#### B2. Vehicle and part understood in one search (no reindex)

- Run the parser on the storefront route. Make, model, chassis code and year become a **vehicle
  scope**; side, position and condition become filters; the rest is the part text.
- Each reading is a removable chip: "Mercedes-Benz S-Class (W222)", "Left", "Used". Removing a
  chip removes that reading, and "search exactly as typed" turns all of it off, as slice 10
  does for condition words.
- The vehicle scope is not a title-word match. A part is in scope if its title names the model
  or one of its known aliases, or its make field and title agree, or it has a fitment row for a
  configuration of that model (and year, when one was typed).
- Nothing in scope gets a fit label from this. The label still comes only from the approved
  sources. The page heading says "Parts listed for", not "Parts that fit".
- When the model has nothing: say "No door handles listed for Nissan Sunny" and offer the same
  part for the make (14 Nissan door handles) as a stated, clickable step. This uses the slice 3
  relaxation rules; the vehicle is dropped last, never silently.
- Model names and chassis codes come from the vehicle tables the picker already reads, plus a
  short reviewed list of GCC names and chassis codes that the tables lack (Sunny, Tiida, Yukon,
  Prado, LX570, J200, Y62, W213, W222). The hand list in `automotive-vocabulary.ts` stays for
  aliases only.
- Brand in a query ("brembo brake disc bmw") is held as a brand filter chip, using the slice 5
  rule that tells a parts brand from a vehicle make. Brand spelling variants ("lemfoerder") map
  to the stored brand.
- Ranking order, each step explainable from `_name` tags already on the clauses: part number,
  then vehicle scope by fitment row, then vehicle scope by title, then text.
- Tests: the 13 vehicle-plus-part audit queries become fixtures with their expected reading;
  parser unit tests for each new alias; no-match wording tests.
- Files: `opensearch.service.ts`, `query/query-parser.ts`, `query/automotive-vocabulary.ts`,
  `vehicle/vehicle.service.ts`, `app/search/page.tsx`, `components/SearchNoMatch.tsx`,
  `lib/types.ts`.
- Limit without the reindex: there is no model field in the storefront index, so scope by title
  depends on the title naming the model. B3 adds the field and B2's scope picks it up without
  a rewrite.

#### B0. Read-only database check (needs approval, changes nothing)

Five counts from the production database, one script, no writes:

1. Fitment rows by source and evidence level: how many parts would be "confirmed" and how many
   "possible" under decision D4.
2. Part-number rows by type: how many interchange and superseded numbers exist to index.
3. Parts whose fitment flags mark them universal.
4. Search outbox rows that are pending or failed.
5. Requests to `/v1/search` in the last 30 days of nginx logs, to confirm nothing depends on it.

These size B3 and B5. They can run any time before B3.

#### B3. Build `canonical_parts_v4` beside the live indexes

**Mapping.** Every field `browseParts`, `suggest`, the vehicle catalogue and the facets read
today keeps its name, type and analyser, so the route runs on v4 unchanged. Added:

| Field | Purpose | Replaces |
|---|---|---|
| `searchNumbers` (+ prefix sub-field) | every number on the part, normalised, on all parts | the regular-expression probes of slice 1 and slice 11 |
| `interchangeNumbers`, `supersededNumbers` | cross-references by role | empty today |
| `offers.priceAed`, `minPriceAed` | price in one currency | the sort script of slice 8 and the per-currency ranges of slice 9 |
| `conditions` | part-level condition roll-up | nested aggregation for the facet |
| `vehicleMakes`, `vehicleModels`, `vehicleYears` | cleaned vehicle names from fitment rows and compatibility rows | title-only matching |
| `fitmentsConfirmed` | configurations with an approved source | today's mixed `fitments` |
| `fitmentsPossible` | configurations from other fitment rows | not indexed anywhere today |
| `universal` | set only where the data already flags it | nothing |
| `partTypeKey`, `side`, `positions` | from the existing title classifier, with the `salvage_oem` leak fixed | nothing |
| `brandKind` | parts brand or vehicle make, by the slice 5 rule | computed per card today |
| `title.stem` | stemmed copy for later ranking work | nothing; `title` itself keeps today's analyser |

`fitments` stays, with one definition: approved source only, the same as `fitmentsConfirmed`.
That changes the vehicle filter's contents, so it is listed as an expected difference in the
parity report with the count from B0.

The manufacturer number is cleaned by the existing rule (`identifier-sanitize.util.ts`), which
removes the 12,289 `USED` values. Descriptions are not indexed: they are not searched today and
some carry seller text (finding F13).

**One builder.** `search-document.builder.ts` becomes the only place a search document is made.
The loader gains the fitment source, part-number rows and the vehicle names. The mjs script's
hand-copied rules go away.

**Rebuild job.** A new CLI in the API image, run as a standalone container on the app network,
not `docker exec`. It reads Postgres and writes only to `canonical_parts_v4`. It does not assign
slugs or write to the database. At the measured rate of the last rebuild (about 440 parts a
second) the catalogue takes minutes; the real figure gets recorded on the day.

**Keeping v4 current while it is checked.** The live writers keep writing the old shapes to the
old indexes. A flag makes the outbox indexer write v4 as well. After the bulk run, a catch-up
pass re-indexes parts changed since it started.

**Parity report (read-only, before any switch).** The same compiled `browseParts` run against
the old index and v4:

- the 102 audit queries, each with no filter and with a condition, a brand and a price range;
- every category, brand and make landing page's filter;
- 200 vehicle configurations sampled from the picker, plus the picker's counts;
- autocomplete for 50 prefixes.

Pass means equal totals and the same first page of ids. Every difference is listed with its
cause. Expected ones: the vehicle filter (above), and nothing else.

Approval needed: deploying the API with the new builder and CLI (no live behaviour change),
creating the index, running the job.

#### B4. Switch the storefront to v4

- `browseParts`, `suggest`, the facets and the vehicle catalogue read through an alias.
  Switching is an alias change; switching back is the same change reversed, in seconds, with no
  deploy.
- After the switch, in separate small commits, each re-checked against the parity set: price sort
  and filter use `priceAed`; number matching uses `searchNumbers`; the condition facet uses the
  roll-up. Each removes a workaround and should make the query cheaper.
- The four direct `indexPart` call sites (`uploads.service.ts`, `ingestion.processor.ts`,
  `inventory.controller.ts`, `admin-listings.service.ts`) already enqueue the outbox as well.
  They keep writing the old index during a seven-day rollback window, then the direct calls are
  removed.
- Scripts that name an index (`reindex-active-from-db.mjs`, `reindex-gen-enhanced.mjs`,
  `reindex-dxb-imaged-parts.py`, `backfill-has-image.cli.ts`, `reindex-legacy.cli.ts`) are
  pointed at the alias or retired. The RealTrack listing push is checked end to end: a pushed
  listing must appear in v4 through the outbox.
- After the window: delete `canonical_parts` and `canonical_parts_v3`. That is a data deletion
  and gets its own approval.
- Docs: `docs/apps/api.md`, `docs/decisions.md`, and the two memory notes that describe two
  indexes.

#### B5. Vehicle mode in tiers (needs D4)

With a vehicle selected, one result list in a fixed order, with one set of totals, facets, sort
and pages:

1. **Confirmed fit**: approved source. The only tier that gets a positive label.
2. **Possible match, confirm before ordering**: other fitment rows. No positive label.
3. **Universal**: only parts the data flags.
4. **No fitment data**: hidden by default behind "Also show parts with no fitment data (n)".

- A "Fit" facet (confirmed, possible, universal) follows the filter rule like any other facet.
- A buyer-chosen sort (price, newest) applies within the whole list; tier order is the default
  "best match" only. The tier is shown on every card either way.
- The heading states the split: "38 confirmed, 112 possible for your 2018 Camry 2.5L".
- B2's vehicle scope uses the same tiers once this is in.
- If D4 is declined, tier 2 is not shown and the mode stays as it is today.

#### B6. Grouped autocomplete

- Groups, in this order: part numbers (prefix match on `searchNumbers`, from six characters, the
  same rule as slice 11), vehicles (make and model), part types, categories, brands.
- Links go to canonical pages: a brand to its brand page, a make to its make page, a category to
  its category page, a number to the search for that number. No redirect hops.
- Brand names come from the cleaned brand field with `brandKind`, which removes "LAND CRUISER"
  and "ACADIA" from the brand group.
- A misspelt prefix ("toyta") offers the corrected word, using the slice 3 suggester.
- Same component and behaviour on phone and desktop. Keyboard and screen-reader behaviour of the
  existing combobox is kept.

#### B7. Arabic and transliterated queries (needs D3 and a reviewer)

- Query-time only. The catalogue has one title in Arabic script, so nothing needs indexing.
- A reviewed dictionary: vehicle makes, the models sold in the GCC, and about 150 part names in
  Arabic and in common Latin spellings ("kamri", "landcruzer"), each mapped to the English term.
- The page states the reading: "Searched for: headlight Land Cruiser", with the typed text kept
  in the box and an "as typed" link.
- A word the dictionary does not know is left alone and reported by the slice 3 no-match rules.
  Nothing is guessed.
- The interface stays English. A right-to-left interface is a separate project.
- I can draft the list from the catalogue's top makes, models and part types. A Gulf Arabic
  speaker in the trade has to review it before it ships; I cannot verify it myself.

### 8.5 Order and reasons

B1 → B2 → B0 → B3 → B4 → B5 → B6, with B7 whenever D3 and a reviewer are in place.

- B1 and B2 are what buyers will notice, need no production change beyond a normal deploy, and
  carry over to v4 unchanged.
- B3 and B4 change nothing a buyer sees. Their value is that there is one index with one
  meaning, and that B5 and B6 become possible.
- B5 depends on fields that exist nowhere today.

Rough total: four to five weeks of work, of which B1 and B2 are about a week and a half.

### 8.6 What each step needs from you

| Step | Approval or decision |
|---|---|
| B1, B2, B7 | the usual per-slice deploy approval |
| B0 | approval to run a read-only script against the production database and read nginx logs |
| B3 | approval to deploy the API, create `canonical_parts_v4` and run the rebuild container |
| B4 | approval to switch the alias; later, a separate approval to delete the two old indexes |
| B5 | decision D4 (show "possible match" parts in a second tier) |
| B7 | decision D3, and a named reviewer for the Arabic list |
| D5 | changed recommendation: keep the storefront route, replace its index, retire the second index |

### 8.7 Risks

| Risk | Handling |
|---|---|
| The switch changes results | Parity report first; alias switch-back in seconds; old indexes kept current for seven days |
| The vehicle filter shrinks when `fitments` means approved sources only | B0 gives the number before anything is built. If it is small, B5's "possible" tier is what keeps vehicle mode useful, which makes D4 the deciding question |
| RealTrack pushes or bulk scripts write to an index nothing reads | Script sweep in B4; an end-to-end push test before the old writers are removed |
| The parser misreads a query (a model name that is also a word) | Every reading is a visible, removable chip; "as typed" link; fixtures from the audit set |
| A remembered condition hides stock | Always-visible chip, stated empty state, never applied to part numbers |
| FX rates change after prices are indexed in AED | USD, SAR and AED are pegged; a rate change for other currencies needs a re-run of the rebuild job, which is minutes |

### 8.8 Not in Stage B

- Collapsing duplicate listings into one card. It changes totals and belongs with the data
  repair in C1.
- Product page content (C3) and trade accounts (C4).
- Relabelling new parts marked used (C1). Until then two audit queries stay partial.

### 8.10 What B0 changed (2026-12-12)

Figures are in section 7, "Step B0".

1. **`fitments` must keep meaning "has a fitment row".** Section 8.4 planned to narrow it to
   approved sources. No row qualifies, so that change would take vehicle mode from 68,025 parts
   to none. In B3 `fitments` stays as it is. `fitmentsConfirmed` is still mapped, and is empty
   until an approved source exists.
2. **D4 is a different question now.** There is no confirmed tier to put a "possible" tier
   under: every vehicle result is a possible match and is already worded that way. What can be
   separated honestly is where a row came from. B3 indexes `fitmentsListed` (a catalogue or a
   compatibility list: 10,559 visible parts) beside `fitments` (any row: 73,478), which costs
   nothing and decides nothing. Whether vehicle mode shows the listed ones first, or labels the
   two groups differently, is the owner's call (D4, restated).
3. **No `supersededNumbers` and no `universal` field.** There is no data for either, and
   neither is to be inferred. `interchangeNumbers` covers the 4,738 parts with a cross-reference.
   SELLER_SKU rows are never indexed for buyers.
4. **`searchNumbers` is built from the part's own columns**, which covers 103,609 of the
   106,671 visible parts, with the part-number rows added where they exist.
5. **`/v1/search` cannot be retired in B4.** RealTrack's staff search depends on it and on the
   keyed route that runs the same query. D5 is restated: the storefront moves to v4 as planned;
   `canonical_parts_v3` and the `/v1` routes stay until RealTrack's search is moved to the same
   index or the owner decides to keep two. Deleting v3 is no longer part of B4.
6. **Two things for the search box that need no index work:** a VIN typed into search should be
   recognised and answered as a VIN, not searched as a part number; and Arabic typing is about a
   tenth of typing runs, which bears on D3.
7. **Brand words serve few typed searches** (0.2% of typing runs). The slice is right for those
   buyers and for "lemfoerder"-style spellings, but it is not where most searches are. Part words
   alone (40%) and vehicle with part (28%) are.

### 8.9 Not verified in this planning pass

- ~~The database counts in B0.~~ Done 2026-12-12, section 7.
- ~~Whether anything outside the storefront calls `/v1/search`.~~ RealTrack does; section 8.10.
- The rebuild time on the current server; the 440 parts a second figure is from August.
- ~~The v4 builder against real rows.~~ Dry run done 2026-12-12 (section 7, "Slice B3, code").
