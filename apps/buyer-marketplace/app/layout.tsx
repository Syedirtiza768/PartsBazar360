import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { Suspense } from "react";
import { AdvertisingPreferences } from "@/components/AdvertisingPreferences";
import localFont from "next/font/local";
import "./globals.css";
import { CartProvider } from "@/lib/cart-context";
import { GarageProvider } from "@/lib/garage-context";
import { ConditionPreferenceProvider } from "@/lib/condition-context";
import { ToastProvider } from "@/lib/toast-context";
import { WatchlistProvider } from "@/lib/watchlist-context";
import { AuthProvider } from "@/lib/auth-context";
import { CurrencyProvider } from "@/lib/currency-context";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { MobileTabBar } from "@/components/MobileTabBar";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import { INTERNAL_API_URL } from "@/lib/api";
import { categoryGroupPath, categoryPath, siteJsonLd } from "@repo/catalog-contracts";
import { absoluteUrl, getSiteUrl, INDEX_ROBOTS } from "@/lib/seo";
import { publicLabel } from "@/lib/part-view";
import { dirOf, translator } from "@/lib/i18n";
import { LanguageProvider } from "@/lib/i18n/client";
import { getLang } from "@/lib/i18n/server";
import { AppInstall } from "@/components/AppInstall";
import type { FacetsResponse } from "@/lib/types";

type NavCategory = FacetsResponse["categories"][number] & { href: string };

/**
 * A local preview must not send visits to the real analytics and ad accounts.
 * Events still go to `window.dataLayer`, where tests can read them.
 */
const MEASURED = process.env.NEXT_PUBLIC_LOCAL_PREVIEW !== "1";

/**
 * ChatGPT Ads measurement pixel (OpenAI), as issued by Ads Manager. OpenAI
 * wants it near the top of <head> on every page, once per page: the root
 * layout renders once per document and the loader's `if(w.oaiq)return`
 * makes any second copy a no-op. It captures the `oppref` click id on the
 * landing page; conversions are sent by `trackAdvertising` in
 * lib/advertising.ts. A visitor who used the footer opt-out (`pb_ad_optout=1`)
 * starts with pixel consent off, which stops its pings and clears its cookies.
 * Ads Manager issued it with `debug:true`; that is off since the live check
 * passed. Add it back to `init` while testing to log SDK activity.
 * Kept here, not in lib/advertising.ts: that module is "use client", and a
 * server component importing a value from it gets a client reference.
 */
const CHATGPT_ADS_PIXEL =
  '!function(w,d,s,u){if(w.oaiq)return;var q=function(){q.q.push(arguments)};q.q=[];w.oaiq=q;var j=d.createElement(s);j.async=1;j.src=u;var f=d.getElementsByTagName(s)[0];f.parentNode.insertBefore(j,f);}(window,document,"script","https://bzrcdn.openai.com/sdk/oaiq.min.js");' +
  'if(/(?:^|;\\s*)pb_ad_optout=1(?:;|$)/.test(document.cookie))oaiq("consent",false);' +
  'oaiq("init",{pixelId:"8pBBbQ3DKQCx6KAheTFPVN"});';

/**
 * Self-hosted so the type system is deterministic on every device and the
 * build never depends on the network. Both are latin-subset variable files
 * (one file spans the whole weight range) from Google Fonts, SIL OFL 1.1.
 *
 * This replaces a stack that named `Inter` and `Arial Narrow` but loaded
 * neither: it resolved to Arial Narrow on Windows, Roboto Condensed on
 * Android, and — because iOS ships neither — plain San Francisco on iPhone,
 * silently dropping the condensed display type for iOS traffic.
 *
 * `display: swap` + `adjustFontFallback` keep text visible during load and
 * limit the layout shift when the real face arrives.
 */
const sans = localFont({
  src: "./fonts/Inter-latin-var.woff2",
  weight: "400 800",
  style: "normal",
  variable: "--font-sans",
  display: "swap",
  fallback: ["ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
});

const siteUrl = getSiteUrl();

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "PartsBazar360 | New and used car parts",
    template: "%s",
  },
  description:
    "Search new and used car parts by part number, name or vehicle. See condition, price and delivery before you order.",
  verification: {
    google: "d6ZMoEJKI-bpEj4mmvDKIGkSi0rVs68Kx-PkpLJHGNk",
  },
  openGraph: {
    siteName: "PartsBazar360",
    type: "website",
    url: absoluteUrl("/"),
    images: [
      {
        url: absoluteUrl("/og.png"),
        width: 1728,
        height: 906,
        alt: "PartsBazar360, new and used car parts",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    images: [absoluteUrl("/og.png")],
  },
  robots: INDEX_ROBOTS,
  // Lets "Add to Home Screen" on an iPhone open the site in its own window.
  appleWebApp: { capable: true, title: "PartsBazar360", statusBarStyle: "default" },
};

/**
 * `viewportFit: "cover"` is what makes `env(safe-area-inset-*)` report real
 * values — without it iOS letterboxes the page and every safe-area utility in
 * the design system silently resolves to 0, so the sticky buy bar sits under
 * the home indicator.
 *
 * `maximumScale` and `userScalable` are deliberately left at their defaults:
 * capping zoom is a WCAG 1.4.4 failure, and the iOS focus-zoom problem it is
 * usually used to paper over is solved properly by the 16px control floor in
 * the preset.
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf9f6" },
  ],
};

// Broad category-group facets power the header nav rail + "Browse systems"
// quick list — those are department-level ("Transmission", "Electrical"),
// not the granular categories within them. Cached briefly so the header
// doesn't hit the API on every request.
async function getNavCategories(): Promise<NavCategory[]> {
  try {
    const res = await fetch(`${INTERNAL_API_URL}/search/facets`, {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return [];
    const data: FacetsResponse = await res.json();
    const groups = (data.categoryGroups ?? [])
      .filter(({ name, count }) => publicLabel(name) && count >= 50)
      .sort((a, b) => b.count - a.count);
    if (groups.length > 0) {
      return groups.map(({ name, count }) => ({ name, count, href: categoryGroupPath(name) }));
    }
    return (data.categories ?? []).map(({ name, count }) => ({ name, count, href: categoryPath(name) }));
  } catch {
    return [];
  }
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [categories, lang] = await Promise.all([getNavCategories(), getLang()]);
  const t = translator(lang);

  return (
    <html
      lang={lang}
      dir={dirOf(lang)}
      data-scroll-behavior="smooth"
      className={sans.variable}
    >
      <head>
        {MEASURED && <script id="chatgpt-ads-pixel" dangerouslySetInnerHTML={{ __html: CHATGPT_ADS_PIXEL }} />}
      </head>
      {MEASURED && <Script id="gtm" strategy="afterInteractive">{`
        (function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
        new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
        j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
        'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
        })(window,document,'script','dataLayer','GTM-5ZKV5KGG');
      `}</Script>}
      {/* min-h-dvh, not min-h-screen: `100vh` on mobile Safari is the *largest*
          viewport, so a min-h-screen column leaves a scroll gap the height of
          the retracted toolbar under every short page. */}
      <body className="flex min-h-dvh flex-col">
        {MEASURED && <noscript>
          <iframe src="https://www.googletagmanager.com/ns.html?id=GTM-5ZKV5KGG" height="0" width="0" style={{ display: "none", visibility: "hidden" }} />
        </noscript>}
        {/*
          Site-wide Organization + WebSite nodes, emitted once here and
          referenced by `@id` from every page's graph. Generated by the shared
          engine so the publisher identity in a product page's JSON-LD is the
          same object the site declares, rather than a second copy that can
          drift.
        */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(siteJsonLd()) }}
        />
        <a href="#main-content" className="skip-link">{t("common.skip")}</a>
        <LanguageProvider lang={lang}>
        <ToastProvider>
          <AuthProvider>
            <CurrencyProvider>
              <GarageProvider>
                <WatchlistProvider>
                  <CartProvider>
                    <ConditionPreferenceProvider>
                      <Header categories={categories} />
                      <main id="main-content" className="flex-1">
                        {children}
                      </main>
                      <Footer lang={lang} />
                      <Suspense fallback={null}>
                        <AdvertisingPreferences />
                      </Suspense>
                      <WhatsAppButton />
                      <MobileTabBar categories={categories} />
                      <AppInstall />
                    </ConditionPreferenceProvider>
                  </CartProvider>
                </WatchlistProvider>
              </GarageProvider>
            </CurrencyProvider>
          </AuthProvider>
        </ToastProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
