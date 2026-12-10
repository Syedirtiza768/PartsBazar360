import Image from "next/image";
import Link from "next/link";
import { brandPath, categoryPath } from "@repo/catalog-contracts";
import { Arrow } from "@/components/luxury/Arrow";
import { WhatsAppGlyph } from "@/components/luxury/WhatsAppGlyph";
import { WHATSAPP_DISPLAY, WHATSAPP_NUMBER } from "@/lib/luxury-campaign";
import s from "@/components/atelier/atelier.module.css";

const GROUPS: Array<{ title: string; links: Array<[string, string]> }> = [
  {
    title: "Shop",
    links: [
      ["/search", "All parts"],
      ["/luxury", "Luxury collection"],
      // Point at indexable landing pages, not filtered search URLs: these
      // are site-wide links, so they set the crawl depth of the taxonomy.
      [categoryPath("Suspension"), "Suspension"],
      [categoryPath("Brakes"), "Brakes"],
      [categoryPath("Engine"), "Engine"],
      [brandPath("FEBEST"), "FEBEST parts"],
    ],
  },
  {
    title: "My PartsBazar",
    links: [
      ["/account", "Account overview"],
      ["/account/purchases", "Purchases"],
      ["/garage", "My garage"],
      ["/watchlist", "Watchlist"],
    ],
  },
  {
    title: "Company",
    links: [
      ["/contact", "Contact us"],
      ["/privacy-policy", "Privacy policy"],
      ["/terms", "Terms & conditions"],
      ["/return-policy", "Return policy"],
    ],
  },
  {
    title: "Help",
    links: [
      ["/support", "Customer support"],
      ["/support?category=FITMENT", "Fitment check"],
      ["/support?category=ORDER_ISSUE", "Order issue"],
      ["/support?category=RETURNS", "Returns & refunds"],
      ["/support?category=GENERAL&subject=Trade%20enquiry%3A%20parts%20list", "Workshop & trade enquiries"],
      ["/shipping-policy", "Shipping policy"],
      ["/blog", "Buyer blog"],
    ],
  },
];

const ASSURANCES: Array<[string, string]> = [
  ["Vehicle context", "Fitment follows you from search to checkout."],
  ["Marketplace sellers", "Seller identity and terms stay visible."],
  ["Separate shipments", "Delivery and returns remain seller-specific."],
];

/**
 * Atelier footer: one carbon surface, hairline rules, typographic columns.
 * Proportions: statement : contact on the golden section (1.618 : 1); the
 * vertical rhythm uses the φ spacing steps from the Atelier module.
 */
export function Footer() {
  return (
    <footer className={`${s.root} ${s.carbon} mt-auto`}>
      <div className={`mx-auto max-w-wide gutter ${s.section} ${s.golden}`}>
        <div className="min-w-0">
          <Image
            src="/buyer/brand/pb360-luxury-horizontal-reversed.svg"
            alt="PartsBazar360"
            width={179}
            height={60}
            unoptimized
            className="h-14 w-auto"
          />
          <p className={`${s.heading} mt-[var(--lx-s2)] max-w-[18ch]`}>
            Genuine parts, precisely matched.
          </p>
          <p className={`${s.muted} mt-[var(--lx-s1)] max-w-[46ch] leading-relaxed`}>
            A motor-parts marketplace built around compatibility evidence,
            honest condition and clear seller responsibility.
          </p>
        </div>
        <div className="flex min-w-0 flex-col justify-end gap-[var(--lx-s1)] lg:items-start">
          <p className={s.label}>Speak to a specialist</p>
          <a
            href={`https://wa.me/${WHATSAPP_NUMBER}`}
            target="_blank"
            rel="noopener noreferrer"
            data-pb-ad="whatsapp"
            className="inline-flex items-center gap-3 text-2xl font-light tracking-tight text-[#f3f1ec] underline decoration-transparent underline-offset-8 transition-colors hover:decoration-current"
          >
            <WhatsAppGlyph className="h-5 w-5 text-[#25d366]" />
            {WHATSAPP_DISPLAY}
          </a>
          <Link href="/support" className={s.link}>
            Customer support <Arrow className={s.arrow} />
          </Link>
        </div>
      </div>

      <div className={`border-t ${s.rule}`}>
        <div className="mx-auto grid max-w-wide grid-cols-2 gap-x-[var(--lx-s1)] gap-y-[var(--lx-s2)] gutter py-[var(--lx-s3)] sm:grid-cols-4">
          {GROUPS.map((group) => (
            <nav key={group.title} aria-label={group.title} className="min-w-0">
              <p className={s.label}>{group.title}</p>
              <ul className="mt-[var(--lx-s0)]">
                {group.links.map(([href, label]) => (
                  <li key={href}>
                    <Link
                      href={href}
                      className="flex min-h-11 items-center text-sm font-light text-[#c9cbcc] transition-colors hover:text-white"
                    >
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
      </div>

      <div className={`border-t ${s.rule}`}>
        <dl className="mx-auto grid max-w-wide grid-cols-1 gutter sm:grid-cols-3">
          {ASSURANCES.map(([term, text], index) => (
            <div
              key={term}
              className={`py-[var(--lx-s1)] ${index > 0 ? `border-t sm:border-l sm:border-t-0 sm:pl-[var(--lx-s1)] ${s.rule}` : "sm:pr-[var(--lx-s1)]"}`}
            >
              <dt className="text-sm font-light text-[#f3f1ec]">{term}</dt>
              <dd className={`${s.muted} mt-1 text-xs`}>{text}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className={`border-t ${s.rule}`}>
        <div className="mx-auto flex max-w-wide flex-col gap-3 gutter py-[var(--lx-s1)] pb-safe-b-4 text-xs sm:flex-row sm:items-center sm:justify-between">
          <p className={`${s.muted} max-w-[80ch]`}>
            © {new Date().getFullYear()} PartsBazar360. PartsBazar360 is owned and operated by
            Superior New &amp; Used Auto Spare Parts LLC (Trade Licence No. 2115291).
          </p>
          <p className={s.muted}>Compatibility uncertainty is labelled, never hidden.</p>
        </div>
      </div>
    </footer>
  );
}
