/* global module, require */
/**
 * Buyer storefront theme: "Atelier" (2026-12-08).
 *
 * The shared preset stays the platform default for the seller, admin and
 * workshop portals. The storefront retunes its tokens here so every existing
 * component moves to the luxury direction without touching the other apps:
 * graphite ink instead of petrol teal, leather tan instead of safety orange,
 * warm neutrals instead of cool slate, near-square corners, no card shadows.
 * Rationale and benchmark: docs/brand/luxury-landing-design-system.md.
 *
 * Token names are kept (brand, signal, slate, graphite, canvas) so component
 * code reads the same; only the values change.
 */
/** @type {import('tailwindcss').Config} */
module.exports = {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  presets: [require("@repo/ui/tailwind-preset.cjs")],
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
    "../../packages/ui/src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Actions, links, selected states: graphite ink. 600 is the primary
        // button ground (white text 13.9:1); 50–200 are quiet selected tints.
        brand: {
          50: "#f4f3ef",
          100: "#e9e7e1",
          200: "#d6d3cb",
          300: "#b9b6ae",
          400: "#8a8a87",
          500: "#4c5053",
          600: "#22262a",
          700: "#16191c",
          800: "#121416",
          900: "#0e1011",
          950: "#08090a",
        },
        graphite: {
          600: "#5c5f62", // muted text — 6.4 on white
          700: "#3d4144", // body text — 10.6 on white
          800: "#2b2f32",
          900: "#1c1f21",
          950: "#121416", // headings, prices
        },
        // Leather tan carries ink text (500: 6.7:1, 600: 5.0:1); 700 is the
        // oxblood text-on-light accent (never a button ground).
        signal: {
          50: "#f7f1ea",
          100: "#ece0d1",
          500: "#c09468",
          600: "#a97c50",
          700: "#6e2227",
        },
        canvas: {
          DEFAULT: "#f3f1ec", // porcelain page ground
          sunk: "#eae7e0",
          raised: "#faf9f6", // image wells / paper
        },
        // Warm neutral in place of cool slate. 500: 4.75:1 on porcelain, 5.36 on white.
        slate: {
          50: "#f7f6f3",
          100: "#efede8",
          200: "#e2dfd8",
          300: "#d3cfc7",
          400: "#a4a19b",
          500: "#686b6e",
          600: "#55585b",
          700: "#3d4144",
          800: "#2b2f32",
          900: "#1c1f21",
          950: "#121416",
        },
        // Hairlines used by the stone-* utilities in a few components.
        stone: {
          200: "#e2dfd8",
          300: "#d8d4cc",
        },
      },
      /*
       * Quarter-golden type scale: 16·φ^(n/4), φ = 1.618. Close to Tailwind's
       * defaults (so layouts hold) but every step is φ-derived. Line height
       * = 1 + φ⁻ⁿ, tightening as size grows; tracking from Inter's dynamic
       * metrics. Derivation: docs/brand/luxury-landing-design-system.md.
       */
      fontSize: {
        xs: ["0.786rem", { lineHeight: "1.5" }], // 12.6px  φ^-1/2
        sm: ["0.887rem", { lineHeight: "1.5" }], // 14.2px  φ^-1/4
        base: ["1rem", { lineHeight: "1.618", letterSpacing: "-0.011em" }], // 16px, lh φ
        lg: ["1.128rem", { lineHeight: "1.5", letterSpacing: "-0.014em" }], // 18.1px φ^1/4
        xl: ["1.272rem", { lineHeight: "1.382", letterSpacing: "-0.017em" }], // 20.4px φ^1/2
        "2xl": ["1.618rem", { lineHeight: "1.236", letterSpacing: "-0.02em" }], // 25.9px φ
        "3xl": ["2.058rem", { lineHeight: "1.146", letterSpacing: "-0.021em" }], // 32.9px φ^3/2
        "4xl": ["2.618rem", { lineHeight: "1.146", letterSpacing: "-0.022em" }], // 41.9px φ²
        "5xl": ["3.33rem", { lineHeight: "1.056", letterSpacing: "-0.022em" }], // 53.3px φ^5/2
        "6xl": ["4.236rem", { lineHeight: "1.056", letterSpacing: "-0.022em" }], // 67.8px φ³
        // Fluid display tokens, interpolated between φ steps from 375→1440px.
        "display-sm": ["clamp(1.618rem, 1.465rem + 0.657vw, 2.058rem)", { lineHeight: "1.146", letterSpacing: "-0.021em" }],
        display: ["clamp(2.058rem, 1.858rem + 0.845vw, 2.618rem)", { lineHeight: "1.146", letterSpacing: "-0.022em" }],
        "display-lg": ["clamp(2.618rem, 2.049rem + 2.432vw, 4.236rem)", { lineHeight: "1.056", letterSpacing: "-0.022em" }],
      },
      borderRadius: {
        sm: "1px",
        DEFAULT: "2px",
        md: "2px",
        lg: "3px",
        xl: "4px",
        "2xl": "4px",
        "3xl": "6px",
      },
      boxShadow: {
        card: "none",
        "card-hover": "0 0 0 1px rgb(18 20 22 / 0.14)",
      },
    },
  },
  plugins: [],
};
