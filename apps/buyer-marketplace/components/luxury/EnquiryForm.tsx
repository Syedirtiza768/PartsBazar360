"use client";

import { useId, useMemo, useState } from "react";
import { luxuryWhatsAppHref } from "@/lib/luxury-campaign";
import { WhatsAppGlyph } from "@/components/luxury/WhatsAppGlyph";
import s from "@/components/atelier/atelier.module.css";

export interface EnquiryMarque {
  slug: string;
  name: string;
  models: string[];
}

/**
 * Builds a pre-filled WhatsApp message; nothing is posted to our servers.
 * The send control is a link, not a submit button, because the shared
 * advertising listener turns clicks on a[data-pb-ad="whatsapp"] into a
 * Contact conversion for Meta, TikTok and ChatGPT Ads.
 */
export function EnquiryForm({
  marques,
  initialSlug,
}: {
  marques: EnquiryMarque[];
  initialSlug?: string;
}) {
  const [slug, setSlug] = useState(
    marques.find((marque) => marque.slug === initialSlug)?.slug ?? "",
  );
  const marque = marques.find((candidate) => candidate.slug === slug);
  const [model, setModel] = useState("");
  const [year, setYear] = useState("");
  const [part, setPart] = useState("");
  const [vin, setVin] = useState("");
  const id = useId();

  const href = useMemo(
    () => luxuryWhatsAppHref({ brand: marque?.name, model, year, part, vin }),
    [marque?.name, model, year, part, vin],
  );

  const label = `${s.label} block`;

  return (
    <form className="grid gap-x-8 gap-y-7 sm:grid-cols-2" onSubmit={(event) => event.preventDefault()}>
      <label className={label} htmlFor={`${id}-marque`}>
        Marque
        <select
          id={`${id}-marque`}
          value={slug}
          onChange={(event) => {
            setSlug(event.target.value);
            setModel("");
          }}
          className={`${s.field} mt-1 cursor-pointer appearance-none normal-case tracking-normal`}
        >
          <option value="" className="text-black">
            Select
          </option>
          {marques.map((candidate) => (
            <option key={candidate.slug} value={candidate.slug} className="text-black">
              {candidate.name}
            </option>
          ))}
        </select>
      </label>

      <label className={label} htmlFor={`${id}-model`}>
        Model
        <input
          id={`${id}-model`}
          list={`${id}-models`}
          value={model}
          onChange={(event) => setModel(event.target.value)}
          placeholder={marque?.models[0] ? `e.g. ${marque.models[0]}` : "e.g. Continental GT"}
          autoComplete="off"
          className={`${s.field} mt-1 normal-case tracking-normal`}
        />
        <datalist id={`${id}-models`}>
          {(marque?.models ?? []).map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </label>

      <label className={label} htmlFor={`${id}-year`}>
        Year
        <input
          id={`${id}-year`}
          value={year}
          onChange={(event) => setYear(event.target.value.replace(/[^\d]/g, "").slice(0, 4))}
          inputMode="numeric"
          placeholder="e.g. 2019"
          autoComplete="off"
          className={`${s.field} mt-1 normal-case tracking-normal`}
        />
      </label>

      <label className={label} htmlFor={`${id}-part`}>
        Part required
        <input
          id={`${id}-part`}
          value={part}
          onChange={(event) => setPart(event.target.value.slice(0, 120))}
          placeholder="e.g. left headlight"
          autoComplete="off"
          className={`${s.field} mt-1 normal-case tracking-normal`}
        />
      </label>

      <label className={`${label} sm:col-span-2`} htmlFor={`${id}-vin`}>
        VIN <span className="normal-case tracking-normal opacity-70">— optional, for an exact match</span>
        <input
          id={`${id}-vin`}
          value={vin}
          onChange={(event) => setVin(event.target.value.replace(/[^a-z0-9]/gi, "").slice(0, 17))}
          placeholder="17 characters"
          autoComplete="off"
          autoCapitalize="characters"
          className={`${s.field} mt-1 font-mono uppercase tracking-wide`}
        />
      </label>

      <div className="sm:col-span-2">
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          data-pb-ad="whatsapp"
          data-lp-click={`enquiry:${slug}`}
          className={`${s.button} w-full transition-opacity hover:opacity-90 sm:w-auto`}
          style={{ background: "#f3f1ec", color: "#121416" }}
        >
          <WhatsAppGlyph className="h-[18px] w-[18px] text-[#1f9d55]" />
          Send enquiry on WhatsApp
        </a>
        <p className="mt-4 text-sm opacity-75">
          Opens WhatsApp with your message written. Add a photo of the old part
          for the quickest reply.
        </p>
      </div>
    </form>
  );
}
