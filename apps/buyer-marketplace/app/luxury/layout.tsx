import localFont from "next/font/local";
import { EnglishOnly } from "@/components/EnglishOnly";

/**
 * The root layout exposes Inter at 400–800. This page's type is light
 * (weight 300, as on Bentley and Rolls-Royce), so it declares the same
 * self-hosted variable file again with the lower part of its 100–900 axis.
 * Same bytes, no new download source.
 */
const lux = localFont({
  src: "../fonts/Inter-latin-var.woff2",
  weight: "200 700",
  style: "normal",
  variable: "--font-lux",
  display: "swap",
  fallback: ["ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
});

export default function LuxuryLayout({ children }: { children: React.ReactNode }) {
  return <EnglishOnly><div className={lux.variable}>{children}</div></EnglishOnly>;
}
