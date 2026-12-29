# PartsBazar360 Design System

**Last reviewed:** 2026-12-29

## Buyer storefront

Since 2026-12-24 the storefront has its own values, in `apps/buyer-marketplace/tailwind.config.cjs`
and `app/globals.css`. Token names are the preset's, so a component reads the same in every app.
The seller, admin and workshop portals keep the preset values described under "Visual tokens"
below. For the storefront this section wins.

### Colour

| Role | Token | Value | Contrast |
|---|---|---|---|
| Page ground, porcelain | `canvas` | `#f3f1ec` | |
| Photo wells, header, paper | `canvas-raised` | `#faf9f6` | |
| Cards, forms, evidence | `white` | `#ffffff` | |
| Headings and prices, graphite | `graphite-950` | `#182126` | |
| Body text | `graphite-700` | `#36444c` | |
| Secondary text | `graphite-600` | `#53616a` | 6.4:1 on white, 5.7:1 on porcelain |
| Action petrol: buttons, links, focus | `brand-600` | `#075c60` | 7.7:1 on white, 6.8:1 on porcelain |
| Vehicle marker only | `signal-500` | `#e3b04b` | Never text, a price or an error |

One filled button per view: the next step. Green, amber and red mean confirmed, check and wrong,
and always come with words.

### Type and shape

Body 16 px. Secondary 14 px. 13 px for labels only. Page headings use three fluid sizes:
20 px on a phone then `display-sm` up to 30 px, `display` 28 to 36 px, `display-lg` 34 to 52 px (home only). Part numbers
use tabular figures and have a copy button. Corners are 4 to 8 px. Cards have a one-pixel border and
no shadow until hovered. Content is 1320 px wide at most.

### States

| State | What the page does |
|---|---|
| Loading | Holds the space with plain blocks, so nothing jumps |
| No photo | The part's label in its place: brand, number, category, "No photo of this item yet" (`PartPlate`). A phone row is all text. Every part can be bought; a used one also offers "Ask for a photo" |
| Photo of the donor car | The same label, with the car photo small below it: "The car this part came from". The part page shows the label, then the photo with that caption |
| A photo that fails to load | Camera mark and "No photo" |
| Buying on a phone | Price and "Add to cart" are on the first screen of a part |
| No result | Says which word was not found, then offers the closest searches and a person |
| Sold | "Find another one" replaces the buy buttons |
| Listing contradicts itself | "Ask us to check this listing" replaces the buy buttons |
| Fit confirmed / wrong / not known | "Fits your …" / "Doesn't fit your …", with "Find one that fits" instead of the buy buttons / "Match the number on your part" |
| Delivery needs a quote | "Get a delivery quote" |
| Error | Says what did not load, keeps what was typed, offers one way on |

### Words

- Say what it is, in the buyer's words: "Used · Genuine, off a vehicle".
- Leave out what is not known. Never print "General", "Unclassified", "undefined" or an id.
- "Genuine" and "OE number" only when the part type supports it. An aftermarket number is a
  "Manufacturer part number".
- No countdowns, crossed-out prices, "only 1 left", or savings claims without a source.
- An error says what to do next.

### Accessibility

WCAG 2.2 AA. Main controls are at least 44 px on touch; small inline ones at least 24 px. One `<h1>` per page, no
skipped heading levels. Sheets keep focus inside, close with Escape and give focus back. Layout uses
logical properties (`ps-`, `ms-`, `start-`), so it mirrors for Arabic; seller text sets its own
direction. The Arabic text itself is not written yet.

## Buyer photography

Only photos of stock that has been listed on this site, taken from the listing, cropped and
converted to WebP. No stock photography and no generated images. Files are in
`apps/buyer-marketplace/public/photos/`; `lib/part-photos.ts` maps them to categories.

| File | Listing (`/parts/…`) |
|---|---|
| `hero-headlight-1200` (home) | `rolls-royce-cullinan-…-63119853198-1fzsgp` |
| `hero-headlight-front-1200` (/luxury), `lighting` | `rolls-royce-cullinan-…-1a5ulv` |
| `tail-light` | `bmw-tail-light-18361112-12l0px` |
| `brakes` | `bmw-front-brake-caliper-5422294` |
| `suspension` | `2018-nissan-altima-strut-shock-absorber-543039hs0a-1th3cm` |
| `engine` | `2011-engine-325i-assembly-11002336488-used` |
| `electrical` | `audi-keyless-entry-control-module-4e0907181c-1exak8` |
| `cooling` | `bmw-2011-528i-engine-radiator-8mk376777304` |
| `interior` | `audi-speedometer-instrument-cluster-8j0920930c-used` |

Use a new photo only if the part is ours, fills the frame and shows no person, number plate or
address. Record it here.

## Workshop Ledger direction (shared preset and portals)

PartsBazar360 uses a precise, editorial visual language inspired by parts counters, workshop job cards, technical catalogs, and industrial labeling. The interface is automotive without relying on racing cliches, carbon fibre, decorative gears, neon gradients, glass effects, or dashboard graphics.

The system is designed around four ideas:

1. **Fitment before persuasion.** Vehicle context and compatibility evidence outrank promotional content.
2. **Seller accountability.** A third-party offer never looks like stock sold directly by PartsBazar360.
3. **Dense, calm evidence.** Part numbers, condition, price, seller, shipping, returns, and warranty remain scannable without hiding complexity.
4. **Uncertainty is a state.** Confirmed, inferred, unknown, and incompatible fitment states use different labels and explanations. Color is never the only signal.

## Visual tokens

The implementation source is `packages/ui/tailwind-preset.cjs` plus `apps/buyer-marketplace/app/globals.css`.

| Role | Token / value | Use |
|---|---|---|
| Workshop ink | `graphite.950` / `#0d1519` | Header, footer, primary editorial surfaces, dark actions |
| Petrol | `brand.600` / `#116b6b` | Links, active controls, fitment context, information hierarchy |
| Petrol light | `brand.50` / `#edf8f7` | Selected and informational backgrounds |
| Safety orange | `signal.500` / `#f36b21` | Vehicle rail, primary home search, critical wayfinding only |
| Canvas | `#f4f2ed` | Page background |
| Ledger surface | `#ebe8e1` / `#e9e5dc` | Technical rails and section contrast |
| White | `#ffffff` | Product, form, table, and evidence surfaces |
| Verified fit | Emerald scale | Confirmed compatibility and success |
| Verify required | Amber scale | Additional engine, VIN, or specification check |
| Does not fit | Red scale | Incompatibility, destructive actions, validation errors |
| Information | Sky / petrol scale | Neutral evidence and marketplace guidance |

## Typography

- Display: condensed system stack (`Arial Narrow`, `Roboto Condensed`, then the body stack), uppercase only for short product or section statements.
- Body: system sans stack; 14-16px in transactional surfaces.
- Prices: bold tabular figures.
- OE, VIN, marketplace, and order identifiers: monospace with deliberate tracking.
- Minimum caption size: 11px only for uppercase technical labels; explanatory copy remains 12px or larger.

## Spacing and layout

Responsive rules — breakpoints, containers, safe areas, tables, overlays,
touch targets — are specified in [RESPONSIVE_SYSTEM.md](./RESPONSIVE_SYSTEM.md)
and implemented once in the shared preset and `@repo/ui` primitives. This
section covers only the visual language.

- Base unit: 4px.
- Content ladder: `prose` / `narrow` / `content` (1280) / `wide` (1440) via
  `<Container>`, with the shared 16 / 24 / 32px `gutter`. Do not hand-roll
  container widths or gutters.
- Dense transactional page spacing: 24-40px.
- Editorial home section spacing: 40-64px.
- Technical relationships use borders, rules, aligned columns, and tables instead of a card around every item.
- Desktop marketplace navigation is three-tiered: utility, search/actions, then vehicle/category context.
- Mobile keeps menu, logo, cart, search, selected vehicle, and horizontally
  scrollable categories available without nesting the primary discovery
  actions. Only the utility strip and the main bar are sticky — the category
  rail scrolls away, because pinning all three consumed a third of a 320x568
  viewport on every page.

## Shape and elevation

- Technical and marketplace panels are square or minimally rounded.
- Form controls retain moderate radii for usability and consistency with shared primitives.
- Pills are reserved for compact statuses such as condition or fitment.
- Resting surfaces use a one-pixel border; shadows indicate floating overlays, drawers, or interactive product hover only.

## Component inventory

### Global marketplace

- Header with utility navigation, intelligent search overlay, mobile drawer, garage context, category rail, account, watchlist, and cart
- Footer with marketplace model, account paths, support paths, and buyer guidance
- Search autocomplete with recent searches, part-number hint, and category shortcuts
- Toasts, skeletons, empty states, error states, pagination, breadcrumbs, form primitives

### Vehicle and fitment

- Vehicle picker: make -> model -> generation -> engine/trim
- Device garage with multiple vehicles, nickname, VIN, active vehicle, switch, edit, and remove
- Persistent selected-vehicle rail
- Fitment badge: verified, likely, verify required, incompatible, universal, unavailable
- Listing fitment checker and searchable compatibility table with evidence source
- Cart and checkout compatibility recap

### Catalog and listing

- Category and brand entry grids
- Filter sidebar and mobile drawer
- Applied-filter summary and sort control
- Product card with image, watch action, condition, source, OE number, seller, price, and fitment
- Image gallery with thumbnails, zoom, keyboard control, and actual-item guidance
- Offer comparison, buy now, add to cart, contact seller, watchlist, seller terms, and technical specification table

### Purchase and post-purchase

- Seller-grouped cart and checkout
- Labeled delivery form, review step, fitment confirmation, and order confirmation
- Device-local purchase index backed by real checkout responses
- Order detail with seller shipments, item recap, delivery address, contact, and return actions
- Messages, returns/issues, settings, and account overview surfaces

### Seller portal

The seller portal consumes the same preset and shared primitives (`@repo/ui/*`), so both
apps move together when tokens change.

- Responsive shell: fixed sidebar with icons and `aria-current` active states ≥ lg,
  top bar + slide-in drawer below
- PageHeader (eyebrow / title / description / actions) and StatCard with loading state
- StatusBadge mapping backend statuses (orders, uploads, onboarding, offers) to badge tones
- Inventory table with explicit-save inline price editor (labeled input, save button,
  "Saved" confirmation, validation error) instead of silent on-blur commits
- Ship dialog (carrier select + tracking input with validation) replacing `window.prompt`
- Onboarding stepper with labeled Field primitives; uploads pipeline with drag-target file
  input, per-row approve actions, and job detail loading

## Interaction states

Every reusable control supports a relevant subset of default, hover, active, focus-visible, disabled, loading, error, empty, and success states. Dynamic actions announce outcomes through labeled status text or toasts. Motion is limited to fast drawers, overlays, search suggestions, gallery transitions, and feedback; reduced-motion preferences disable nonessential motion.

## Accessibility

- WCAG 2.2 AA-oriented color contrast and visible keyboard focus
- Skip link and semantic landmarks
- Labeled search, filter, checkout, support, and garage controls
- Keyboard-accessible menus, gallery, filter drawer, and dialogs
- 44px minimum action targets on touch viewports (`min-h-touch`), relaxing to
  denser heights from `sm` up
- Controls render at 16px on phones so iOS never focus-zooms the viewport
- Status always includes text or an icon plus text
- Wide technical tables either become labelled cards (`DataTable`) or scroll
  inside a keyboard-reachable `role="region"` with a pinned identifier column
  (`TableScroller`) — never the page
- Overlays trap focus, restore it to the trigger, close on Escape, and cap
  against the dynamic viewport
- Layouts are measured for overflow at 320-2560px, in landscape, and at 200%
  browser zoom — see [RESPONSIVE_SYSTEM.md](./RESPONSIVE_SYSTEM.md) §12
