import type { Metadata } from "next";
import Link from "next/link";
import { absoluteUrl } from "@repo/catalog-contracts";
import { buttonClasses } from "@repo/ui/button";
import { getT } from "@/lib/i18n/server";
import { WHATSAPP_DISPLAY, WHATSAPP_NUMBER } from "@/lib/luxury-campaign";

export const metadata: Metadata = {
  alternates: { canonical: absoluteUrl("/contact/") },
  title: "Contact Us | PartsBazar360",
  description:
    "Contact PartsBazar360 — corporate information, registered office, and support channels for Superior New & Used Auto Spare Parts LLC.",
};

export default async function ContactPage() {
  const t = await getT();
  const line = "grid gap-x-6 px-4 py-3 sm:grid-cols-[10rem_minmax(0,1fr)] sm:px-5";
  return (
    <div className="mx-auto max-w-3xl gutter pb-16 pt-6 lg:pt-10">
      <h1 className="page-title">{t("account.contactTitle")}</h1>
      <p className="mt-2 text-graphite-700">{t("account.contactIntro")}</p>
      <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2">
        <Link href="/support" className={buttonClasses({ size: "lg" })}>{t("account.writeToUs")}</Link>
        <a href={`https://wa.me/${WHATSAPP_NUMBER}`} target="_blank" rel="noopener noreferrer" data-pb-ad="whatsapp" className="text-link inline-flex min-h-touch items-center"><span>{t("account.whatsApp")} <span className="ltr-isolate">{WHATSAPP_DISPLAY}</span></span></a>
      </div>
      <dl className="panel mt-8 divide-y divide-slate-200">
        <div className={line}><dt>{t("account.contactPhone")}</dt><dd><a data-pb-ad="phone" href="tel:+971564974989" className="text-link ltr-isolate">+971 56 497 4989</a></dd></div>
        <div className={line}><dt>{t("account.email")}</dt><dd><a href="mailto:info@partsbazar360.com" className="text-link break-anywhere">info@partsbazar360.com</a></dd></div>
        <div className={line}><dt>{t("account.contactAddress")}</dt><dd className="text-graphite-950">{t("account.contactAddressValue")}</dd></div>
        <div className={line}><dt>{t("account.contactCompany")}</dt><dd className="text-graphite-950">{t("account.contactCompanyValue")}</dd></div>
        <div className={line}><dt>{t("account.contactLicence")}</dt><dd className="text-graphite-950">2115291</dd></div>
      </dl>
    </div>
  );
}
