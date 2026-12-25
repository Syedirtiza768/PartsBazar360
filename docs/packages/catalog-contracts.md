# @repo/catalog-contracts

**Last reviewed:** 2026-12-25

Shared types/schemas for the parts catalog, consumed by [[../apps/api]], [[../apps/buyer-marketplace]], [[../apps/seller-portal]], and [[../apps/admin-portal]] (notably **not** [[../apps/workshop-portal]] — see that note).

This is the contract boundary between the backend and the frontends — changes here ripple across every app that imports it. Treat schema changes as cross-app changes, not local ones.

## Open questions / TODO
- Document the actual shape of the core catalog entities (part, listing, compatibility/fitment, brand) once you're working in here.
- Link this note to [[../MOTOR_PARTS_CATALOG_ARCHITECTURE]] entity-by-entity.

## Category placement (`src/category-placement.ts`, `src/category-rules.ts`)

Since 2026-12-25 the package reads a part's category out of its title. `placeByTitle(title)`
returns the storefront category and group, or null when the title names no part;
`placeCategory(part)` keeps a stored real group and only fills a gap; `isUnplacedCategory`
says whether a group is one of the import's fallbacks ("General", "Other", empty);
`groupForCategory` maps a category to its group. The table of part names is
`category-rules.ts`: one row per category, names separated by `|`, a leading `~` for a
general name that loses to any specific one. The API uses it at import and for the weight
class fallback; the storefront uses it for job lists. Rules and measurements are in
[[../apps/api]] under "category placement by title". Rebuild `dist` after editing the table.

## SEO engine (`src/seo/`)

Since 2026-08-12 this package also carries the **programmatic SEO engine** — see
[[../SEO_ARCHITECTURE]] for the full picture.

It lives here rather than in any one app because the API (slug assignment,
sitemap feeds, health) and the buyer storefront (metadata, JSON-LD,
breadcrumbs) must derive SEO from *identical* rules; a second implementation is
a guaranteed drift. The engine is deliberately **pure** — no Prisma, no Next, no
React — so the same functions run in a NestJS request, a CLI backfill, a Next.js
server component, and Jest.

Entry points most callers need:

- `buildPartSeoDocument(part)` / `buildTaxonomySeoDocument(node)` — one call in,
  one render-ready `SeoDocument` out (canonical, title, H1, description, robots,
  breadcrumbs, images + ALT, OG/Twitter, JSON-LD, internal links).
- `buildPartSlugBase()` / `resolveUniqueSlug()` — slug generation.
- `decidePartIndexability()` / `decideTaxonomyIndexability()` / `decideFacetIndexability()`.
- `validatePartSeo()` — the same checks the API health endpoint runs.

**A leading German "Für"** (2026-12-25). Some supplier titles open with "Für" before an English
name ("Für MEYLE 025 232 7117/PD BRAKE PAD SET"). `partNameCore` drops that word, also when it is
mis-encoded or spelled "Fuer", so it no longer reaches the title, description, breadcrumb, image
text or structured data. It is dropped rather than translated because the brand it points at is
moved to the front of the name. A "für" inside a title is left alone, and so is the slug.

**The condition a page states** (2026-12-25). `partCondition(part)` in `src/seo/indexability.ts`
decides the one condition word the description and structured data may use. It asks the offers a
buyer can act on: if they agree, that condition; if a new and a used offer share the part, nothing;
if nothing is on sale, the same over every offer; only with no offer to ask does it read the part
row's `qualityTier`. The part row defaults to USED, and a one-off load on 2026-12-06 left about
3,000 new parts at that default, so their pages told search engines "used condition" beside an
offer marked new. Each offer's own `itemCondition` was already taken from the offer.

**Note on tests:** `apps/api`'s jest maps `@repo/catalog-contracts` to this
package's **source**, not `dist/`. Before that mapping existed, a spec was
silently passing against a stale build.

## Condition words in a search (`src/query-condition.ts`)

`readConditionFromQuery(q)` returns `{ condition, words, query }` when a search names exactly one
condition ("used alternator", "second hand engine bmw", "brand new shock absorber"), and `null`
otherwise. The buyer storefront uses it to set the Condition filter. Tests live in
`apps/api/src/modules/search/query-condition.spec.ts`.

## Part identity labels (`src/part-identity.ts`)

`partIdentityLabels(partType, brand)` returns the words that may sit beside a part's brand and
number: "Genuine make" / "Original make" / "Brand", and "OEM no." / "Brand part no." / "Part no.".
The genuine and OEM wording needs a part type of `GENUINE_OEM` or `SALVAGE_OEM` and a brand
that is a vehicle manufacturer (`isVehicleMakeName`) or absent. To recognise another
manufacturer, add it to `VEHICLE_MAKES` in that file. Tests live in
`apps/api/src/modules/search/part-identity.spec.ts`, because the API has the test runner.

The page heading builder (`partH1` in `src/seo/metadata.ts`) uses the same labels since 2026-12-24,
so an aftermarket part's number is no longer called "OEM" in a heading.

## Buyer fitment evidence gate

`isBuyerVerifiedFitmentEvidence(level, confidence, source)` is the stricter
buyer-facing gate. It retains the established A/B and confidence threshold,
then requires an approved exact-application source. MVL vehicle identity,
title parsing, seller declarations and other broad compatibility sources do
not satisfy it. API projections derive the public `verified` boolean from this
helper and do not expose the raw internal source string.

## 2026-12-10 condition preference rules

`src/condition-preference.ts`: the rules behind the storefront header's All / New / Used choice.
`decideConditionSync` (what a listing page does about the remembered choice),
`conditionControlValue` (what the header shows), `listingScopeKey`, `readUrlCondition`,
`mayBePartNumberQuery` and `withConditionPreference`. Tested in
`apps/api/src/modules/search/condition-preference.spec.ts`.
