import Image from "next/image";
import Link from "next/link";
import { brandPath, categoryPath } from "@repo/catalog-contracts";
import { WhatsAppGlyph } from "@/components/luxury/WhatsAppGlyph";
import { EBAY_STORE_URL } from "@/components/EbayStoreLink";
import { WHATSAPP_DISPLAY, WHATSAPP_NUMBER } from "@/lib/luxury-campaign";

const GROUPS: Array<{ title: string; links: Array<[string, string]> }> = [
  {
    title: "Shop",
    links: [
      ["/search", "All parts"],
      // Indexable landing pages, not filtered search URLs: these site-wide
      // links set the crawl depth of the taxonomy.
      [categoryPath("Suspension"), "Suspension"],
      [categoryPath("Brakes"), "Brakes"],
      [categoryPath("Engine"), "Engine"],
      ["/vehicles", "Makes and models"],
      ["/kits", "Parts for a job"],
      [brandPath("FEBEST"), "FEBEST parts"],
      ["/luxury", "Luxury car parts"],
    ],
  },
  {
    title: "Your parts",
    links: [
      ["/account/purchases", "Orders"],
      ["/garage", "My garage"],
      ["/watchlist", "Saved parts"],
      ["/account", "Account"],
    ],
  },
  {
    title: "Help",
    links: [
      ["/support?category=FITMENT", "Check a part fits"],
      ["/support?category=ORDER_ISSUE", "Problem with an order"],
      ["/support/parts-list", "Workshop parts list"],
      ["/shipping-policy", "Delivery"],
      ["/return-policy", "Returns"],
      ["/contact", "Contact us"],
    ],
  },
  {
    title: "Company",
    links: [
      ["/blog", "Guides"],
      ["/terms", "Terms"],
      ["/privacy-policy", "Privacy"],
    ],
  },
];

const LINK = "flex min-h-touch items-center text-slate-300 transition-colors hover:text-white";

export function Footer() {
  return (
    <footer className="mt-auto bg-graphite-950 text-slate-300 print:hidden">
      <div className="mx-auto grid max-w-wide gap-x-6 gap-y-10 gutter py-12 lg:grid-cols-12 lg:py-16">
        <div className="lg:col-span-4">
          <Image src="/buyer/brand/pb360-luxury-horizontal-reversed.svg" alt="PartsBazar360" width={179} height={60} unoptimized className="h-12 w-auto" />
          <p className="mt-6 text-lg font-semibold text-white">Not sure which part you need?</p>
          <p className="mt-1 max-w-[40ch]">Send us a photo or the number on your old part.</p>
          <a
            href={`https://wa.me/${WHATSAPP_NUMBER}`}
            target="_blank"
            rel="noopener noreferrer"
            data-pb-ad="whatsapp"
            className="mt-3 inline-flex min-h-touch items-center gap-2.5 font-semibold text-white underline decoration-white/30 underline-offset-4 hover:decoration-white"
          >
            <WhatsAppGlyph className="h-5 w-5 text-[#25d366]" />
            <span className="ltr-isolate">{WHATSAPP_DISPLAY}</span>
          </a>
        </div>
        <div className="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-4 lg:col-span-8">
          {GROUPS.map((group) => (
            <nav key={group.title} aria-label={group.title} className="min-w-0">
              <p className="font-semibold text-white">{group.title}</p>
              <ul className="mt-2">
                {group.links.map(([href, label]) => (
                  <li key={href}><Link href={href} className={LINK}>{label}</Link></li>
                ))}
                {group.title === "Company" && (
                  <>
                    <li><a href="/seller" className={LINK}>Sell parts</a></li>
                    <li>
                      <a href={EBAY_STORE_URL} target="_blank" rel="noopener noreferrer" data-pb-ad="ebay" className={LINK}>
                        Our eBay store<span className="sr-only"> (opens in a new tab)</span>
                      </a>
                    </li>
                  </>
                )}
              </ul>
            </nav>
          ))}
        </div>
      </div>
      <div className="border-t border-white/15">
        <p className="mx-auto max-w-wide gutter py-5 pb-safe-b-6 text-sm">
          © {new Date().getFullYear()}{" "}
          PartsBazar360, operated by Superior New &amp; Used Auto Spare Parts LLC (Trade Licence No. 2115291).
        </p>
      </div>
    </footer>
  );
}
