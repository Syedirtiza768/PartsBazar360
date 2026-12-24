"use client";

import { useState } from "react";
import { Input, Select } from "@repo/ui/field";
import { WhatsAppGlyph } from "@/components/luxury/WhatsAppGlyph";
import { luxuryWhatsAppHref } from "@/lib/luxury-campaign";

export interface EnquiryMarque {
  slug: string;
  name: string;
  models: string[];
}

/**
 * Builds a pre-filled WhatsApp message; nothing is posted to our servers.
 * The send control is a link, not a submit button, because the shared
 * advertising listener turns clicks on a[data-pb-ad="whatsapp"] into a
 * Contact conversion. The message travels in that link's address, which is
 * why there is no VIN field: the buyer adds the VIN in the chat itself.
 */
export function EnquiryForm({ marques, initialSlug, buttonClass }: { marques: EnquiryMarque[]; initialSlug?: string; buttonClass: string }) {
  const [slug, setSlug] = useState(marques.find((marque) => marque.slug === initialSlug)?.slug ?? "");
  const marque = marques.find((candidate) => candidate.slug === slug);
  const [model, setModel] = useState("");
  const [year, setYear] = useState("");
  const [part, setPart] = useState("");

  return (
    <form className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => event.preventDefault()}>
      <div className="sm:col-span-2">
        <Input label="Part" value={part} onChange={(event) => setPart(event.target.value.slice(0, 120))} hint="Left headlight, for example" autoComplete="off" />
      </div>
      <Select label="Make" value={slug} onChange={(event) => { setSlug(event.target.value); setModel(""); }}>
        <option value="">Choose make</option>
        {marques.map((candidate) => <option key={candidate.slug} value={candidate.slug}>{candidate.name}</option>)}
      </Select>
      <Input label="Model" value={model} onChange={(event) => setModel(event.target.value)} autoComplete="off" />
      <Input label="Year" value={year} onChange={(event) => setYear(event.target.value.replace(/[^\d]/g, "").slice(0, 4))} inputMode="numeric" autoComplete="off" />
      <div className="sm:col-span-2">
        <a href={luxuryWhatsAppHref({ brand: marque?.name, model, year, part })} target="_blank" rel="noopener noreferrer" data-pb-ad="whatsapp" data-lp-click={`enquiry:${slug}`} className={`${buttonClass} w-full sm:w-auto`}>
          <WhatsAppGlyph className="h-5 w-5" />Ask on WhatsApp
        </a>
        <p className="mt-2 text-sm text-graphite-700">WhatsApp opens with your message ready. Add your VIN and a photo there.</p>
      </div>
    </form>
  );
}
