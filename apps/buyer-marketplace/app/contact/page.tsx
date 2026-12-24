import type { Metadata } from "next";
import Link from "next/link";
import { absoluteUrl } from "@repo/catalog-contracts";
import { buttonClasses } from "@repo/ui/button";
import { WHATSAPP_DISPLAY, WHATSAPP_NUMBER } from "@/lib/luxury-campaign";

export const metadata: Metadata = {
  alternates: { canonical: absoluteUrl("/contact/") },
  title: "Contact Us | PartsBazar360",
  description:
    "Contact PartsBazar360 — corporate information, registered office, and support channels for Superior New & Used Auto Spare Parts LLC.",
};

export default function ContactPage() {
  const line = "grid gap-x-6 px-4 py-3 sm:grid-cols-[10rem_minmax(0,1fr)] sm:px-5";
  return (
    <div className="mx-auto max-w-3xl gutter pb-16 pt-6 lg:pt-10">
      <h1 className="page-title">Contact us</h1>
      <p className="mt-2 text-graphite-700">For a part, an order or a return.</p>
      <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2">
        <Link href="/support" className={buttonClasses({ size: "lg" })}>Write to us</Link>
        <a href={`https://wa.me/${WHATSAPP_NUMBER}`} target="_blank" rel="noopener noreferrer" data-pb-ad="whatsapp" className="text-link ltr-isolate inline-flex min-h-touch items-center">WhatsApp {WHATSAPP_DISPLAY}</a>
      </div>
      <dl className="panel mt-8 divide-y divide-slate-200">
        <div className={line}><dt>Phone</dt><dd><a data-pb-ad="phone" href="tel:+971564974989" className="text-link ltr-isolate">+971 56 497 4989</a></dd></div>
        <div className={line}><dt>Email</dt><dd><a href="mailto:info@partsbazar360.com" className="text-link break-anywhere">info@partsbazar360.com</a></dd></div>
        <div className={line}><dt>Address</dt><dd className="text-graphite-950">Sajaa Scrap Market, Plot No. 6532-2, Emirates Industrial City, Sharjah, United Arab Emirates</dd></div>
        <div className={line}><dt>Company</dt><dd className="text-graphite-950">Superior New &amp; Used Auto Spare Parts LLC, trading as PartsBazar360</dd></div>
        <div className={line}><dt>Trade licence</dt><dd className="text-graphite-950">2115291</dd></div>
      </dl>
    </div>
  );
}
