/* global module, require */
/**
 * Buyer storefront theme (redesign, 2026-12-24).
 *
 * The shared preset stays the platform default for the seller, admin and
 * workshop portals; only the storefront's values change here. Token names are
 * the preset's, so components read the same in every app. Contrast figures and
 * usage rules: docs/DESIGN_SYSTEM.md, "Buyer storefront".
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
        // Action petrol. 600 is the button ground and link colour: 7.7:1 on
        // white, 6.8:1 on porcelain.
        brand: {
          50: "#eaf2f1",
          100: "#d5e5e4",
          200: "#b0cfce",
          300: "#7fb0b0",
          400: "#3f8a8c",
          500: "#1a7074",
          600: "#075c60",
          700: "#064c50",
          800: "#063e41",
          900: "#073235",
          950: "#041f21",
        },
        // Graphite text ramp.
        graphite: {
          600: "#53616a", // secondary text: 6.4 on white, 5.7 on porcelain
          700: "#36444c", // body text
          800: "#28353c",
          900: "#1e2a30",
          950: "#182126", // headings, prices
        },
        // Amber, for the vehicle marker only. Never an error, never a price.
        signal: {
          50: "#fbf4e6",
          100: "#f5e6c6",
          500: "#e3b04b",
          600: "#d29a2d",
          700: "#7a5208",
        },
        canvas: {
          DEFAULT: "#f3f1ec", // porcelain: page ground
          sunk: "#e9e6df",
          raised: "#faf9f6", // paper: photo wells
        },
        slate: {
          50: "#faf9f6",
          100: "#f1efe9",
          200: "#e0ddd5",
          300: "#c8c4ba",
          400: "#8d969b",
          500: "#5d6970",
          600: "#4a575f",
          700: "#36444c",
          800: "#28353c",
          900: "#1e2a30",
          950: "#182126",
        },
        stone: { 50: "#faf9f6", 100: "#f1efe9", 200: "#e0ddd5", 300: "#d3cfc6" },
      },
      fontSize: {
        xs: ["0.8125rem", { lineHeight: "1.45" }], // 13px: labels only
        sm: ["0.875rem", { lineHeight: "1.5" }], // 14px: secondary text
        base: ["1rem", { lineHeight: "1.55" }], // 16px: body
        lg: ["1.125rem", { lineHeight: "1.45" }],
        xl: ["1.25rem", { lineHeight: "1.35", letterSpacing: "-0.01em" }],
        "2xl": ["1.5rem", { lineHeight: "1.25", letterSpacing: "-0.015em" }],
        "3xl": ["1.875rem", { lineHeight: "1.2", letterSpacing: "-0.02em" }],
        "4xl": ["2.25rem", { lineHeight: "1.15", letterSpacing: "-0.022em" }],
        "5xl": ["3rem", { lineHeight: "1.08", letterSpacing: "-0.025em" }],
        // 24→30, 28→36 and 34→52 px between 375 and 1440 px.
        "display-sm": ["clamp(1.5rem, 1.37rem + 0.56vw, 1.875rem)", { lineHeight: "1.2", letterSpacing: "-0.018em" }],
        display: ["clamp(1.75rem, 1.57rem + 0.75vw, 2.25rem)", { lineHeight: "1.15", letterSpacing: "-0.02em" }],
        "display-lg": ["clamp(2.125rem, 1.73rem + 1.69vw, 3.25rem)", { lineHeight: "1.08", letterSpacing: "-0.028em" }],
      },
      borderRadius: {
        sm: "3px",
        DEFAULT: "4px",
        md: "5px",
        lg: "6px",
        xl: "8px",
        "2xl": "10px",
        "3xl": "12px",
      },
      boxShadow: {
        card: "none",
        "card-hover": "0 1px 2px rgb(24 33 38 / 0.06), 0 6px 20px rgb(24 33 38 / 0.08)",
      },
      maxWidth: { wide: "85.5rem" }, // 1320 px of content plus the gutters
    },
  },
  plugins: [],
};
