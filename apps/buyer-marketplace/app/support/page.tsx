"use client";

import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button, buttonClasses } from "@repo/ui/button";
import { Input, Select, Textarea } from "@repo/ui/field";
import { Skeleton } from "@repo/ui/skeleton";
import { FormError } from "@/components/AuthPage";
import { CountryOptions } from "@/components/CountryOptions";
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

const CATEGORIES = [
  { value: "FITMENT", label: "Does a part fit my vehicle?" },
  { value: "GENERAL", label: "A question about a part" },
  { value: "FREIGHT_QUOTE", label: "A delivery quote" },
  { value: "ORDER_ISSUE", label: "An order" },
  { value: "PAYMENT", label: "A payment" },
  { value: "RETURNS", label: "A return" },
];

const HEADINGS: Record<string, string> = {
  FITMENT: "Check that a part fits",
  FREIGHT_QUOTE: "Get a delivery quote",
  ORDER_ISSUE: "Help with an order",
  PAYMENT: "Help with a payment",
  RETURNS: "Return a part",
};

function SupportForm() {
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
          subject: form.subject.trim() || CATEGORIES.find((entry) => entry.value === form.category)!.label,
          message: city.trim() && form.category === "FREIGHT_QUOTE" ? `${form.message}\n\nCity: ${city.trim()}` : form.message,
          shippingCountry: form.category === "FREIGHT_QUOTE" ? form.shippingCountry || undefined : undefined,
          source: searchParams.get("source") === "ask-part" ? "ask-part" : undefined,
          orderId: form.orderId || undefined,
          canonicalPartId: form.canonicalPartId || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Your message wasn't sent. It's still here, so try again in a moment.");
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
      setError(err instanceof Error ? err.message : "Your message wasn't sent. It's still here, so try again in a moment.");
    } finally {
      sending.current = false;
      setSubmitting(false);
    }
  };

  if (result) {
    return (
      <div className="mx-auto max-w-2xl gutter pb-16 pt-8 lg:pt-14">
        <h1 ref={heading} tabIndex={-1} className="page-title outline-none">We have your message</h1>
        <p className="mt-2 text-lg text-graphite-800">We&apos;ll reply by email to <span className="break-anywhere font-semibold">{form.customerEmail}</span>.</p>
        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
          <Link href="/search" className={buttonClasses()}>Browse parts</Link>
          <button type="button" onClick={() => setResult(null)} className="text-link min-h-touch">Send another message</button>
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
      <h1 className="page-title">{HEADINGS[form.category] ?? "How can we help?"}</h1>
      <p className="mt-2 text-graphite-700">
        We reply by email. For a quick question or a photo, <a href={`https://wa.me/${WHATSAPP_NUMBER}`} target="_blank" rel="noopener noreferrer" data-pb-ad="whatsapp" className="text-link">message us on WhatsApp</a>.
      </p>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <Select label="What is it about?" value={form.category} onChange={updateField("category")}>
          {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </Select>

        {linkedSubject ? (
          <p className="break-words rounded-lg bg-canvas-sunk px-4 py-3" dir="auto">{form.subject}</p>
        ) : null}

        {needsOrder && !linkedOrder && (
          <Input label="Order number (optional)" hint="It's in your confirmation message" autoComplete="off" value={form.orderId} onChange={updateField("orderId")} />
        )}

        {form.category === "FREIGHT_QUOTE" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Select label="Deliver to" value={form.shippingCountry} onChange={updateField("shippingCountry")}>
              <option value="">Choose country</option>
              <CountryOptions />
            </Select>
            <Input label="City (optional)" autoComplete="address-level2" value={city} onChange={(event) => setCity(event.target.value)} />
          </div>
        )}

        <Textarea
          label="Your message"
          required
          rows={6}
          hint={form.category === "FITMENT" ? "Give the vehicle's make, model, year and engine, or its VIN. Add any number on your old part." : form.category === "RETURNS" ? "Tell us which part, and why it's going back." : undefined}
          value={form.message}
          onChange={updateField("message")}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Email" type="email" inputMode="email" autoComplete="email" required value={form.customerEmail} onChange={updateField("customerEmail")} />
          <Input label="Name" autoComplete="name" required value={form.customerName} onChange={updateField("customerName")} />
        </div>

        <FormError>{error}</FormError>
        <Button type="submit" size="lg" loading={submitting} className="w-full sm:w-auto sm:min-w-48">Send</Button>
      </form>
      <p className="mt-8 border-t border-slate-300 pt-4">Several parts at once? <Link href="/support/parts-list" className="text-link">Send a parts list</Link></p>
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
