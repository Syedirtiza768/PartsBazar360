import Image from "next/image";
import Link from "next/link";
import { brandPath, categoryPath } from "@repo/catalog-contracts";
import { WhatsAppGlyph } from "@/components/luxury/WhatsAppGlyph";
import { EBAY_STORE_URL } from "@/components/EbayStoreLink";
import { WHATSAPP_DISPLAY, WHATSAPP_NUMBER } from "@/lib/luxury-campaign";
import { translator, type Lang, type MessageKey } from "@/lib/i18n";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { InstallLink } from "@/components/AppInstall";

const GROUPS: Array<{ title: MessageKey; links: Array<[string, MessageKey]> }> = [
  {
    title: "footer.shop",
    links: [
      ["/search", "common.allParts"],
      // Indexable landing pages, not filtered search URLs: these site-wide
      // links set the crawl depth of the taxonomy.
      [categoryPath("Suspension"), "group.Suspension"],
      [categoryPath("Brakes"), "group.Brakes"],
      [categoryPath("Engine"), "group.Engine"],
      ["/vehicles", "footer.makesModels"],
      ["/kits", "footer.partsForJob"],
      [brandPath("FEBEST"), "footer.febest"],
      ["/luxury", "footer.luxury"],
    ],
  },
  {
    title: "footer.yourParts",
    links: [
      ["/account/purchases", "common.orders"],
      ["/garage", "common.myGarage"],
      ["/watchlist", "common.savedParts"],
      ["/account", "common.account"],
    ],
  },
  {
    title: "footer.help",
    links: [
      ["/support?category=FITMENT", "footer.checkFit"],
      ["/support?category=ORDER_ISSUE", "footer.orderProblem"],
      ["/support/parts-list", "common.workshopList"],
      ["/shipping-policy", "common.delivery"],
      ["/return-policy", "common.returns"],
      ["/contact", "footer.contact"],
    ],
  },
  {
    title: "footer.company",
    links: [
      ["/blog", "footer.guides"],
      ["/terms", "footer.terms"],
      ["/privacy-policy", "footer.privacy"],
    ],
  },
];

const LINK = "flex min-h-touch items-center text-slate-300 transition-colors hover:text-white";

export function Footer({ lang = "en" }: { lang?: Lang }) {
  const t = translator(lang);
  return (
    <footer className="mt-auto bg-graphite-950 text-slate-300 print:hidden">
      <div className="mx-auto grid max-w-wide gap-x-6 gap-y-10 gutter py-12 lg:grid-cols-12 lg:py-16">
        <div className="lg:col-span-4">
          <Image src="/buyer/brand/pb360-luxury-horizontal-reversed.svg" alt="PartsBazar360" width={179} height={60} unoptimized className="h-12 w-auto" />
          <p className="mt-6 text-lg font-semibold text-white">{t("footer.notSure")}</p>
          <p className="mt-1 max-w-[40ch]">{t("footer.sendPhoto")}</p>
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
            <nav key={group.title} aria-label={t(group.title)} className="min-w-0">
              <p className="font-semibold text-white">{t(group.title)}</p>
              <ul className="mt-2">
                {group.links.map(([href, label]) => (
                  <li key={href}><Link href={href} className={LINK}>{t(label)}</Link></li>
                ))}
                {group.title === "footer.company" && (
                  <>
                    <li><a href="/seller" className={LINK}>{t("footer.sellParts")}</a></li>
                    <li>
                      <a href={EBAY_STORE_URL} target="_blank" rel="noopener noreferrer" data-pb-ad="ebay" className={LINK}>
                        {t("footer.ebay")}<span className="sr-only"> {t("common.opensInNewTab")}</span>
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
        <div className="mx-auto flex max-w-wide flex-wrap items-center justify-between gap-x-6 gutter py-5 pb-safe-b-6 text-sm">
          <p>
            © {new Date().getFullYear()}{" "}
            {t("footer.operatedBy")}
          </p>
          <div className="flex flex-wrap items-center gap-x-6">
            <InstallLink className={LINK} />
            <LanguageSwitch tone="dark" />
          </div>
        </div>
      </div>
    </footer>
  );
}
