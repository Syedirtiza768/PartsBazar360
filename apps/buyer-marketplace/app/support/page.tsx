"use client";

import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button, buttonClasses } from "@repo/ui/button";
import { Input, Select, Textarea } from "@repo/ui/field";
import { Skeleton } from "@repo/ui/skeleton";
import { FormError } from "@/components/AuthPage";
import { CountryOptions } from "@/components/CountryOptions";
import { translate, type MessageKey } from "@/lib/i18n";
import { useT } from "@/lib/i18n/client";
import { trackJourney } from "@/lib/journey-tracking";
import { WHATSAPP_NUMBER } from "@/lib/luxury-campaign";
import { takeSupportHandoff } from "@/lib/private-handoff";
import { resolveShippingCountry } from "@/lib/shipping-destination";
import { API_BASE_URL } from "@/lib/api";
import { setAdvertisingCustomer, trackAdvertising, type AdvertisingEvent, type AdvertisingItem } from "@/lib/advertising";

interface TicketResult {
  id: string;
  status: string;
  priority: string;
  advertising?: AdvertisingEvent;
  advertisingContact?: { id: string; item?: AdvertisingItem };
}

const CATEGORIES: Array<{ value: string; label: MessageKey }> = [
  { value: "FITMENT", label: "account.supportCatFitment" },
  { value: "GENERAL", label: "account.supportCatGeneral" },
  { value: "FREIGHT_QUOTE", label: "account.supportCatFreight" },
  { value: "ORDER_ISSUE", label: "account.supportCatOrder" },
  { value: "PAYMENT", label: "account.supportCatPayment" },
  { value: "RETURNS", label: "account.supportCatReturns" },
];

const HEADINGS: Record<string, MessageKey> = {
  FITMENT: "account.supportHeadFitment",
  FREIGHT_QUOTE: "account.supportHeadFreight",
  ORDER_ISSUE: "account.supportHeadOrder",
  PAYMENT: "account.supportHeadPayment",
  RETURNS: "account.returnAPart",
};

function SupportForm() {
  const t = useT();
  const searchParams = useSearchParams();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TicketResult | null>(null);
  const [form, setForm] = useState({
    customerName: "",
    customerEmail: "",
    orderId: searchParams.get("orderId") || "",
    canonicalPartId: searchParams.get("partId") || "",
    category: CATEGORIES.some((entry) => entry.value === searchParams.get("category")) ? searchParams.get("category")! : "FITMENT",
    subject: searchParams.get("subject") || "",
    message: "",
    shippingCountry: "",
  });
  const [city, setCity] = useState("");
  const sending = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  // What the buyer typed elsewhere arrives through this device, not the URL.
  useEffect(() => {
    const message = takeSupportHandoff();
    setForm((current) => ({ ...current, ...(message ? { message } : {}), shippingCountry: current.shippingCountry || resolveShippingCountry() }));
  }, []);

  const updateField =
    (field: keyof typeof form) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      setForm((prev) => ({ ...prev, [field]: event.target.value }));
    };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (sending.current) return;
    sending.current = true;
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch(`${API_BASE_URL}/support/tickets`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          // The subject and the city line are read by our staff, so they stay in English.
          subject: form.subject.trim() || translate("en", CATEGORIES.find((entry) => entry.value === form.category)!.label),
          message: city.trim() && form.category === "FREIGHT_QUOTE" ? `${form.message}\n\nCity: ${city.trim()}` : form.message,
          shippingCountry: form.category === "FREIGHT_QUOTE" ? form.shippingCountry || undefined : undefined,
          source: searchParams.get("source") === "ask-part" ? "ask-part" : undefined,
          orderId: form.orderId || undefined,
          canonicalPartId: form.canonicalPartId || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("account.supportFailed"));
      const ticket = data as TicketResult;
      setAdvertisingCustomer({
        email: form.customerEmail,
        name: form.customerName,
        country: form.category === "FREIGHT_QUOTE" ? form.shippingCountry : undefined,
      });
      if (ticket.advertising) trackAdvertising(ticket.advertising, { once: true });
      if (ticket.advertisingContact) {
        const { id, item } = ticket.advertisingContact;
        trackAdvertising({
          name: "Contact", id, contact: "seller_message", items: item ? [item] : undefined,
        });
      }
      if (form.category === "FITMENT") trackJourney({ event: "fitment_question", from: form.canonicalPartId ? "listing" : "general" });
      if (form.category === "FREIGHT_QUOTE") trackJourney({ event: "quote_request", quote_kind: "delivery" });
      setResult(ticket);
      window.setTimeout(() => heading.current?.focus(), 0);
      setForm((prev) => ({ ...prev, message: "" }));
      window.scrollTo({ top: 0 });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("account.supportFailed"));
    } finally {
      sending.current = false;
      setSubmitting(false);
    }
  };

  if (result) {
    return (
      <div className="mx-auto max-w-2xl gutter pb-16 pt-8 lg:pt-14">
        <h1 ref={heading} tabIndex={-1} className="page-title outline-none">{t("account.supportSentTitle")}</h1>
        <p className="mt-2 text-lg text-graphite-800">{t("account.supportSentBefore")} <span className="break-anywhere ltr-isolate font-semibold">{form.customerEmail}</span>{t("account.fullStop")}</p>
        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
          <Link href="/search" className={buttonClasses()}>{t("account.browseParts")}</Link>
          <button type="button" onClick={() => setResult(null)} className="text-link min-h-touch">{t("account.supportSendAnother")}</button>
        </div>
      </div>
    );
  }

  const needsOrder = ["ORDER_ISSUE", "PAYMENT", "RETURNS"].includes(form.category);
  // An order opened from its own page is known by an internal id: show its number, never the id.
  const linkedOrder = searchParams.get("orderId");
  const linkedSubject = searchParams.get("subject");

  return (
    <div className="mx-auto max-w-2xl gutter pb-16 pt-6 lg:pt-10">
      <h1 className="page-title">{t(HEADINGS[form.category] ?? "account.supportHowHelp")}</h1>
      <p className="mt-2 text-graphite-700">
        {t("account.supportIntroBefore")} <a href={`https://wa.me/${WHATSAPP_NUMBER}`} target="_blank" rel="noopener noreferrer" data-pb-ad="whatsapp" className="text-link">{t("account.supportIntroLink")}</a>{t("account.fullStop")}
      </p>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <Select label={t("account.supportAbout")} value={form.category} onChange={updateField("category")}>
          {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{t(c.label)}</option>)}
        </Select>

        {linkedSubject ? (
          <p className="break-words rounded-lg bg-canvas-sunk px-4 py-3" dir="auto">{form.subject}</p>
        ) : null}

        {needsOrder && !linkedOrder && (
          <Input label={t("account.supportOrderNumber")} hint={t("account.supportOrderNumberHint")} autoComplete="off" value={form.orderId} onChange={updateField("orderId")} />
        )}

        {form.category === "FREIGHT_QUOTE" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Select label={t("account.deliverTo")} value={form.shippingCountry} onChange={updateField("shippingCountry")}>
              <option value="">{t("account.chooseCountry")}</option>
              <CountryOptions />
            </Select>
            <Input label={t("account.cityOptional")} autoComplete="address-level2" value={city} onChange={(event) => setCity(event.target.value)} />
          </div>
        )}

        <Textarea
          label={t("account.supportMessage")}
          required
          rows={6}
          hint={form.category === "FITMENT" ? t("account.supportHintFitment") : form.category === "RETURNS" ? t("account.supportHintReturns") : undefined}
          value={form.message}
          onChange={updateField("message")}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <Input label={t("account.email")} type="email" inputMode="email" autoComplete="email" required value={form.customerEmail} onChange={updateField("customerEmail")} />
          <Input label={t("account.supportName")} autoComplete="name" required value={form.customerName} onChange={updateField("customerName")} />
        </div>

        <FormError>{error}</FormError>
        <Button type="submit" size="lg" loading={submitting} className="w-full sm:w-auto sm:min-w-48">{t("account.supportSend")}</Button>
      </form>
      <p className="mt-8 border-t border-slate-300 pt-4">{t("account.supportSeveral")} <Link href="/support/parts-list" className="text-link">{t("account.sendPartsList")}</Link></p>
    </div>
  );
}

export default function SupportPage() {
  return (
    <Suspense fallback={<div aria-busy="true" className="mx-auto max-w-2xl gutter py-10"><Skeleton className="h-9 w-64" /><Skeleton className="mt-6 h-96 w-full rounded-xl" /></div>}>
      <SupportForm />
    </Suspense>
  );
}
