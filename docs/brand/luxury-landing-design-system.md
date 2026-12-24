# "Atelier" — storefront design system (luxury landing + site-wide)

**Last reviewed:** 2026-12-24

> **Replaced on 2026-12-24.** The storefront and /luxury now follow [[../DESIGN_SYSTEM]], "Buyer
> storefront". `components/atelier/` and its styles are deleted. Kept as history.

Design language for the buyer storefront. It started on the TikTok luxury-brands landing page
(`apps/buyer-marketplace/app/luxury`) and was rolled out across the storefront the same day.
It is deliberately separate from the marketplace's "Workshop Ledger" system ([[../DESIGN_SYSTEM]]):
this page sells *confidence in genuine parts for expensive cars*, and has to read like a
showroom and an editorial publication rather than a parts catalogue. See [[../apps/buyer-marketplace]]
for behaviour and tracking.

## Benchmark (2026-12-08)

Computed styles read in a browser from Bentley, Maserati and Rolls-Royce; structure read from
Aston Martin, Porsche, Range Rover, Audi and Mercedes-Benz.

- **Type is light, not big.** Bentley sets body and headings at weight 300 (h1 ≈ 38px).
  Rolls-Royce uses weight 300 with 2–2.5px tracking on uppercase headings. Maserati
  uses weight 300 uppercase display with negative tracking. Nobody uses bold display type.
- **Square corners everywhere** (radius 0 on Bentley, Maserati and Rolls-Royce buttons).
- **Calls to action are small**: 11–13px uppercase with 1–2px tracking, outlined or text-only,
  at most two per section (Aston Martin pairs Explore with Configure).
- **Restrained colour**: black/white plus one muted brand accent (Bentley's deep green #394D45).
  No gold gradients.
- **Photography carries the luxury**: full-bleed stills, craftsmanship close-ups (Rolls-Royce
  "maker's hands"), one headline per frame.
- **Stacked full-width rhythm** separated by space, not boxes, borders or shadows.

## Audit of the first /luxury build (what was generic)

Black page with gold accents · rounded cards for every brand · pill badges ("Your brand", stock
pills, eyebrow pill) · radial-gradient glow behind the hero · red rotated discount sticker ·
icon grid for part types · three-column icon "trust" grid · bright green blob buttons ·
three competing CTAs per tile · listing photos on white backgrounds pasted onto a dark page
(they read as stickers).

## Direction

A light, warm **atelier**: porcelain ground, graphite ink, light-weight type, product
photographs treated as studio still lifes (`mix-blend-mode: multiply` dissolves their white
backgrounds into the page), and two full-bleed photographs from our own Sharjah stock for the
cinematic moments: a Bentley interior and a donor Jaguar at sunset. Authenticity is the story:
every image on the page is a real part or a real car we hold.

## Tokens (`app/luxury/luxury.module.css`)

| Token | Value | Use |
|---|---|---|
| `--lx-porcelain` | `#F3F1EC` | page ground |
| `--lx-paper` | `#FAF9F6` | raised still-life wells |
| `--lx-ink` | `#121416` | headings, primary button |
| `--lx-graphite` | `#2B2F32` | body text |
| `--lx-pewter` | `#686B6E` | labels, secondary text (4.9:1 on porcelain) |
| `--lx-hairline` | `#D8D4CC` | the only divider: 1px rules |
| `--lx-carbon` | `#0E1011` | the one dark chapter |
| `--lx-aluminium` | `#A7ABAE` | secondary text on carbon |
| `--lx-hide` | `#6E2227` | oxblood accent (leather): focus rings, active marque, index numerals on hover. Never a fill. |

## Typography

One family, Inter variable (self-hosted, weights 200–700 exposed on this route as `--font-lux`).

- Display: 300, tracking −0.025em, `clamp(2.6rem, 1.6rem + 3.4vw, 4.6rem)`, sentence case.
- Section heading: 300, `clamp(1.9rem, 1.3rem + 2.2vw, 3.1rem)`.
- Marque names: 300, `clamp(2rem, 1.2rem + 3vw, 3.6rem)`, tracking −0.02em.
- Label: 11px, 500, uppercase, 0.22em tracking, pewter.
- Body: 16px/1.65, 400, graphite. Max measure 34em.
- Figures: 300, tabular numerals.

## Layout

12-column grid, `max-w-ultra` frame with the platform gutter. Sections are separated by
space (96–160px) and, where needed, a single hairline. Compositions are asymmetric: the hero
image bleeds off the right edge, the collection uses a 7/5 then 4/4/4 offset spread.
No cards, no shadows, radius 0.

## Components

- **Primary button**: ink fill, porcelain text, 52px tall, 12px uppercase/0.18em, radius 0.
- **Text link**: label style + arrow; underline draws from the left on hover.
- **Inputs**: no box; a single bottom hairline that turns ink on focus.
- **Still**: image on `--lx-paper`, `object-contain`, multiply blend, slow 1.03 scale on hover.
- **Marque index**: a typographic table of contents. Hovering or focusing a row crossfades the
  sticky still beside it (desktop). On mobile each row carries its own small still.

## Imagery

- Product stills come from `showcase` ids in `lib/luxury-campaign.ts`. Pick studio shots on
  white/grey with one clear subject; avoid diagrams, donor-car shots used for small parts,
  seller watermarks ("TESTED", "30 days") and labels covering the part.
- Large placements use eBay's 1600px variant (`$_57` / `s-l1600`): the stored `$_1` URLs are 400px.
- Full-bleed photographs are the two `CINEMA` images: real cars from our yard, not stock.

## Motion

CSS-only, no animation library: scroll-driven reveals (`animation-timeline: view()`) inside
`@supports`, a slow parallax on the full-bleed images, 600–900ms ease-out curves, and hover
transitions on stills and links. All of it is off under `prefers-reduced-motion`, and the page
is complete without it (unsupported browsers show everything immediately).

## Iconography

None beyond the WhatsApp mark (recognition matters for that one action) and a thin arrow.


## Proportion system {#proportion}

Every size derives from **φ = 1.618** on a 16px base, so the hierarchy is proportional rather than
picked by eye. Implemented in `components/atelier/atelier.module.css` (editorial surfaces) and the
buyer `tailwind.config.cjs` `fontSize` scale (every `text-*` utility on the storefront).

**Type, quarter-golden steps 16·φ^(n/4):**
11.2 (label) · 12.6 (`xs`) · 14.2 (`sm`) · 16 (`base`) · 18.1 (`lg`) · 20.4 (`xl`) · 25.9 φ (`2xl`) ·
32.9 (`3xl`) · 41.9 φ² (`4xl`) · 53.3 (`5xl`) · 67.8 φ³ (`6xl`). The steps sit close to Tailwind's
defaults, so existing layouts hold. Fluid sizes interpolate between two steps from a 375px to a
1440px viewport: `clamp(min, intercept + slope·vw, max)` with
`slope = (max − min) / 1065px`, `intercept = min − slope·375px`.
Display h1 = 41.9 → 67.8px; section heading = 32.9 → 41.9px; figures 25.9 → 32.9px.

**Line height = 1 + φ⁻ⁿ**, tighter as type grows: body 1.618 · lead 1.382 · h3 1.236 ·
section heading 1.146 · display 1.056.

**Tracking** follows Inter's published dynamic-metrics curve
`−0.0223 + 0.185·e^(−0.1745·px)` em (≈ −0.011em at 16px, −0.022em at display sizes).
Uppercase labels add +0.18–0.22em, because capitals need air.

**Measure:** body copy ≤ 66 characters (Bringhurst's ideal; 45–75 range).

**Spacing:** macro rhythm on 16·φⁿ: 9.9 · 16 · 25.9 · 41.9 · 67.8 · 109.7 · 177.4px
(`--lx-s-1` … `--lx-s5`). Section padding is fluid 67.8 → 109.7px; head-to-content gap 41.9 → 67.8px.
Micro spacing inside components stays on Tailwind's 4/8-pt grid.

**Layout:** golden section 61.8% / 38.2% (`.golden`, `.goldenReverse` = `1.618fr 1fr`).
Measured on /luxury at 1440px: hero columns 503.9px : 815.3px = 1.618. Image wells use φ:1
(landscape), 1:√φ ≈ 4:5 (portrait panels) or 1:1 (cards).

**Visibility (WCAG 2.2 AA, computed):** ink/porcelain 16.4:1 · body graphite 12.0 ·
muted pewter 4.75 · slate-500 4.75 on porcelain / 5.36 on white · aluminium on carbon 8.3 ·
ink on tan 6.7 (500) / 5.0 (600) · oxblood text 9.7 · placeholder 3.67 · photo scrim worst case
behind body text 5.1. Touch targets ≥ 44px (WCAG 2.5.5 / Apple HIG); primary buttons 53px
(16·φ^2.5).

## Site-wide rollout (2026-12-08)

Buyer storefront only; the shared preset, seller, admin and workshop portals are unchanged.

- **Tokens** (`apps/buyer-marketplace/tailwind.config.cjs`): `brand` = graphite ink ramp (was petrol
  teal), `signal` = leather tan with oxblood 700 (was safety orange), `slate` = warm neutral,
  `canvas` = porcelain/paper, near-square radii (1–4px), no card shadows, φ type scale.
- **Type** (`app/globals.css`, `app/layout.tsx`): display face is Inter (light weights) instead of
  Roboto Condensed. Compound rules translate the old voice without editing ~90 call sites:
  `.font-display.font-black` → 300 sentence case; small uppercase labels → 500 tracked;
  `h1.font-bold/black` → 300; `.price` → 500.
- **Redesigned by hand:** header (quiet tracked utility bar that never wraps, underlined search,
  hairline category rail with an edge fade), footer (carbon, golden split, typographic columns,
  no icons), homepage (light editorial hero with search + vehicle picker, facts row, luxury
  collection band, typographic indexes for systems and brands, genuine-first feed), product card
  (studio still with multiply blend, provenance as one tracked line instead of pills), taxonomy
  landings (kind label, light heading, count as figure on the golden split, hairline grid),
  product title, hero search and eBay link.
- **Verified** at 375 / 768 / 1440px: home, /luxury (+ `?brand=`), brand page, search, product page,
  cart, checkout — zero unclipped horizontal overflow on all eight at 375px.
- **Not yet hand-tuned:** account pages, policies/blog, checkout with items (needs a cart; local dev
  talks to the production API), seller-facing pieces inside the buyer app. They inherit the tokens.
