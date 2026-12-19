# PartsBazar360 identity (draft v1.0)

Last reviewed: 2026-12-08

The PartsBazar360 identity system: the Hex P symbol, the PartsBazar360 wordmark, a ten-variant logo family, and print, digital and app assets. It is a draft for approval, not a cleared mark. No trademark search has been done, and the Pantone references are unvalidated candidates. The GBC Atlas character is a separate set of assets ([[brand/gbc-atlas]]) and is not used here.

The full brand book (research, five concepts with scores, construction, applications, standards, QA) is `assets/brand/partsbazar360/presentation/index.html`. It is also published as a private artifact: https://claude.ai/artifact/6m6FwD1gAkGtUHsD4AtZWR

## The mark

- **Hex P.** A pointy-top hexagon ring is the bowl of a P, and its left edge continues down as the stem. The counter is a concentric hexagonal bore whose left edge lines up exactly with the stem's inner edge. The stem ends in a 30° cut parallel to the bowl's lower-right edge (a hex-key end), so every angle in the mark is 0°, 30°, 60° or 90°.
- **Meaning.** P for parts. The hexagon is a nut, the part every vehicle shares. The bore is the fit. Six sides of 60° make the 360.
- **Geometry** (symbol units, from `source/geometry.json`): bowl circumradius R = 31, stroke and stem T = 16, bore r = 12.525, symbol 53.69 × 92. Wordmark cap height = 1.5R (hexagon shoulder to base), gap = bore width, clear space X = bore height.
- **Wordmark.** `PartsBazar360` in Roboto Condensed at weight 720 (the buyer app's `--font-display` face), outlined to paths and kerned from the font's GPOS table. `360` is set in petrol at the same weight.
- **16 px.** A separate hand-drawn favicon (`svg/partsbazar360_symbol_micro16.svg`) uses a pixel-aligned slot counter, because a 2 px hexagon blurs shut.

## Colour

Unchanged from `packages/ui/tailwind-preset.cjs`, so the logo and the product stay one system: petrol `#116b6b` (symbol, 360), graphite `#0d1519` (wordmark), petrol light `#3ba49f` on dark grounds, canvas `#f4f2ed`. Safety orange stays out of the logo; [[DESIGN_SYSTEM]] reserves it for actions and wayfinding. CMYK builds in the PDF and EPS masters are starting points that need a press proof.

## Files

Everything lives in `assets/brand/partsbazar360/` and regenerates from `source/`. The folder's README lists every directory and the naming rule. Run the steps in order:

1. `python assets/brand/partsbazar360/source/build_identity.py` writes the SVG, PDF and EPS masters, the concepts, the construction drawing and the presentation defs.
2. `node assets/brand/partsbazar360/source/render_assets.cjs` writes the PNG, WebP, favicons, app icons, social images and QA proofs (uses the repo's `sharp`).
3. `python assets/brand/partsbazar360/source/build_presentation.py` assembles the brand book.

## Open items

- **Wired in.** All four apps serve the favicon set (`app/icon.svg`, `app/favicon.ico`, `app/apple-icon.png`) and show the horizontal lockup: the buyer header and drawer, and the admin, seller and workshop rails through the shared `AppShell` `logo` prop. The workshop rail is dark and uses the reversed lockup. `site.webmanifest` is not wired; PWA install behaviour is a separate decision.
- **Not done:** trademark search and legal review (UAE, GCC and export markets, Nice classes 12 and 35); Pantone validation; embroidery stitch-out; press proofs; an Arabic companion lockup.
- **No AI file.** EPS files were generated but not render-tested, because no PostScript interpreter was available. The PDFs were rendered back and verified.


## 2026-12-08 — Storefront logo: bag mark + PARTSBAZAR360, Atelier colours

The buyer storefront now uses the owner-supplied logo (bag mark with handle, condensed
PARTSBAZAR wordmark, "360" in the accent colour), recoloured to the Atelier palette
([[brand/luxury-landing-design-system]]). The hex-P identity above is no longer used on the storefront;
the seller/admin/workshop portals are unchanged.

| Variant | File (`apps/buyer-marketplace/public/brand/`) | Mark + wordmark | "360" |
|---|---|---|---|
| Light grounds (header, menu) | `pb360-luxury-horizontal.svg` | ink `#121416` | cognac `#9C6B3C` |
| Dark grounds (footer) | `pb360-luxury-horizontal-reversed.svg` | porcelain `#F3F1EC` | tan `#C09468` |
| Favicon / app icon | `app/icon.svg`, `app/apple-icon.png`, `app/favicon.ico` | ink mark on porcelain | — |

Cognac replaces the original amber: same warm hue family, but leather rather than safety yellow,
consistent with the storefront's tan/oxblood accents.

- **Source:** `assets/brand/pb360-logo-source.webp` (the supplied 1253px raster).
- **Vectorised** with `scripts/brand/trace-logo.py` (numpy + Pillow only): separates the ink and
  amber layers, blurs 0.9px, traces the 0.5 iso-line by marching squares with sub-pixel
  interpolation, simplifies with RDP (0.35px) and emits evenodd paths. Re-run it on a higher
  resolution or official vector source to sharpen further; the SVG viewBox is 955.2 × 320.2.
- **Sizing:** the lockup is ~3:1 and the wordmark is ~31% of its height, so keep it ≥ 40px tall
  (header: 40/44/48px; footer: 56px) for legible caps.
- Favicon `.ico` frames must be RGBA PNGs or Next's build rejects the file.
