"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent } from "react";
import { Button, buttonClasses } from "@repo/ui/button";
import { Input, Select, Textarea } from "@repo/ui/field";
import { XIcon, PlusIcon } from "@repo/ui/icons";
import { FormError } from "@/components/AuthPage";
import { CountryOptions } from "@/components/CountryOptions";
import { WhatsAppGlyph } from "@/components/luxury/WhatsAppGlyph";
import { API_BASE_URL } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useCurrency } from "@/lib/currency-context";
import { buyerVisibleOffers, lowestOfferPrice, offerCurrency } from "@/lib/format";
import type { MessageKey } from "@/lib/i18n";
import { useLang, useT } from "@/lib/i18n/client";
import { trackJourney } from "@/lib/journey-tracking";
import { WHATSAPP_NUMBER } from "@/lib/luxury-campaign";
import { partName } from "@/lib/part-view";
import { clampQuantity, MAX_ROWS, parsePartsList, partsListMessage, type PartsListRow } from "@/lib/parts-list";
import { partHref } from "@/lib/seo";
import type { BrowseResponse, Part } from "@/lib/types";
import { useDestination } from "@/lib/use-destination";

type Match = { text: string; state: "checking" | "found" | "none" | "error"; total?: number; part?: Part };

const DRAFT_KEY = "pb360_parts_list_v1";
/** The value goes in the message our staff read, so it stays in English; the label is in the buyer's language. */
const WHEN: Array<{ value: string; label: MessageKey }> = [
  { value: "As soon as possible", label: "account.listWhenAsap" },
  { value: "This week", label: "account.listWhenWeek" },
  { value: "This month", label: "account.listWhenMonth" },
  { value: "No rush", label: "account.listWhenNoRush" },
];

let nextId = 0;
const row = (text = "", quantity = 1): PartsListRow => ({ id: `row-${nextId++}`, text, quantity });

export function PartsListForm() {
  const t = useT();
  const lang = useLang();
  // A price inside an Arabic sentence keeps its own left-to-right order.
  const ltr = (text: string) => (lang === "ar" ? `\u2066${text}\u2069` : text);
  const { format } = useCurrency();
  const { destination, setDestination } = useDestination();
  const [rows, setRows] = useState<PartsListRow[]>(() => [row(), row(), row()]);
  const [matches, setMatches] = useState<Record<string, Match>>({});
  const { isAuthenticated, authHeaders, user } = useAuth();
  const [form, setForm] = useState({ vehicle: "", when: WHEN[0]!.value, name: "", email: "", phone: "", note: "", reference: "" });
  /** The quote kept on the buyer's account for this list, when they are signed in. */
  const [quote, setQuote] = useState<{ id: string; number: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sentCount, setSentCount] = useState<number | null>(null);
  // A second press can arrive before React has disabled the button.
  const busy = useRef(false);
  const restored = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  // Opening a listing and coming back must not lose the list. This tab only.
  useEffect(() => {
    try {
      const draft = JSON.parse(window.sessionStorage.getItem(DRAFT_KEY) || "null");
      if (Array.isArray(draft?.rows) && draft.rows.length) {
        const saved = draft.rows.slice(0, MAX_ROWS).map((entry: PartsListRow) => row(String(entry.text ?? ""), clampQuantity(entry.quantity)));
        setRows(saved);
        saved.forEach((entry: PartsListRow) => void check(entry.id, entry.text));
      }
      if (draft?.form) setForm((current) => ({ ...current, ...draft.form }));
    } catch {
      // A broken draft is dropped.
    }
    restored.current = true;
  }, []);

  useEffect(() => {
    if (!restored.current || sentCount !== null) return;
    try {
      window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ rows, form }));
    } catch {
      // Storage blocked: the list still works on this page.
    }
  }, [rows, form, sentCount]);

  // A signed-in buyer's email is filled in for them, and stays theirs to change.
  useEffect(() => {
    if (user?.email) setForm((current) => (current.email ? current : { ...current, email: user.email! }));
  }, [user?.email]);

  async function check(id: string, value: string) {
    const text = value.trim();
    if (text.length < 3) {
      setMatches((all) => Object.fromEntries(Object.entries(all).filter(([key]) => key !== id)));
      return;
    }
    setMatches((all) => ({ ...all, [id]: { text, state: "checking" } }));
    // Ignore an answer about text that has since been changed.
    const settle = (match: Omit<Match, "text">) =>
      setMatches((all) => (all[id]?.text === text ? { ...all, [id]: { text, ...match } } : all));
    try {
      const response = await fetch(`${API_BASE_URL}/search/parts?q=${encodeURIComponent(text)}&limit=1`);
      if (!response.ok) throw new Error(String(response.status));
      const body = (await response.json()) as BrowseResponse & { relaxed?: boolean };
      const part = body.items?.[0];
      settle(part && !body.relaxed ? { state: "found", total: body.total, part } : { state: "none" });
    } catch {
      settle({ state: "error" });
    }
  }

  const change = (id: string, patch: Partial<PartsListRow>) =>
    setRows((all) => all.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)));

  const filled = rows.filter((entry) => entry.text.trim());

  const paste = (event: ClipboardEvent<HTMLInputElement>, id: string) => {
    const pasted = parsePartsList(event.clipboardData.getData("text"));
    if (pasted.length < 2) return;
    event.preventDefault();
    const lines = event.clipboardData.getData("text").split(/\r?\n/).filter((line) => line.trim()).length;
    setError(lines + filled.length > MAX_ROWS ? t("account.listTooLong", { max: MAX_ROWS }) : null);
    const added = pasted.map((entry) => row(entry.text, entry.quantity));
    setRows((all) => {
      const index = all.findIndex((entry) => entry.id === id);
      const before = all.slice(0, index);
      const after = all.slice(index + 1).filter((entry) => entry.text.trim());
      const own = all[index]?.text.trim() ? [all[index]!] : [];
      return [...before, ...own, ...added, ...after].slice(0, MAX_ROWS);
    });
    added.forEach((entry) => void check(entry.id, entry.text));
  };

  const request = filled.map((entry) => {
    const match = matches[entry.id];
    return { text: entry.text.trim(), quantity: entry.quantity, found: match?.state === "found" && match.part ? partName(match.part) : null };
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy.current) return;
    if (!filled.length) {
      setError(t("account.listEmpty"));
      return;
    }
    busy.current = true;
    setSending(true);
    setError(null);
    try {
      // Signed in: keep the list as a quote first, so the team's message can
      // name it. If that fails the list is still sent. The subject and the
      // message are read by our staff, so they stay in English.
      let kept: { id: string; number: string } | null = null;
      if (isAuthenticated) {
        kept = await fetch(`${API_BASE_URL}/trade/quotes`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders() },
          body: JSON.stringify({
            lines: request.map(({ text, quantity }) => ({ text, quantity })),
            reference: form.reference, vehicle: form.vehicle, country: destination, note: form.note,
          }),
        }).then((res) => (res.ok ? (res.json() as Promise<{ id: string; number: string }>) : null)).catch(() => null);
      }
      const response = await fetch(`${API_BASE_URL}/support/tickets`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName: form.name.trim() || undefined,
          customerEmail: form.email.trim(),
          category: "GENERAL",
          subject: `Parts list: ${filled.length} ${filled.length === 1 ? "part" : "parts"}${kept ? ` (quote ${kept.number})` : ""}`,
          message: partsListMessage({ rows: request, vehicle: form.vehicle, country: destination, when: form.when, phone: form.phone, note: [form.reference.trim() && `Reference: ${form.reference.trim()}`, form.note].filter(Boolean).join("\n") }),
          shippingCountry: destination || undefined,
        }),
      });
      if (!response.ok) throw new Error(String(response.status));
      trackJourney({ event: "quote_request", quote_kind: "parts_list", line_count: filled.length });
      window.sessionStorage.removeItem(DRAFT_KEY);
      setQuote(kept);
      setSentCount(filled.length);
      window.scrollTo({ top: 0 });
      window.setTimeout(() => heading.current?.focus(), 0);
    } catch {
      setError(t("account.listFailed"));
    } finally {
      busy.current = false;
      setSending(false);
    }
  };

  if (sentCount !== null) {
    return (
      <div className="mx-auto max-w-2xl gutter pb-16 pt-8 lg:pt-14">
        <h1 ref={heading} tabIndex={-1} className="page-title outline-none">{t("account.listSentTitle")}</h1>
        <p className="mt-2 text-lg text-graphite-800">
          {t(sentCount === 1 ? "account.listSentOneBefore" : "account.listSentManyBefore", { n: sentCount })} <span className="break-anywhere ltr-isolate font-semibold">{form.email}</span>{t("account.fullStop")}
        </p>
        {quote ? (
          <p className="mt-3 text-graphite-800">
            {t("account.listKeptBefore")} <span className="part-number ltr-isolate font-semibold">{quote.number}</span>{t("account.listKeptAfter")}
          </p>
        ) : !isAuthenticated ? (
          <p className="mt-3 text-graphite-800">
            <Link href="/login?next=/support/parts-list" className="text-link">{t("account.listSignInLink")}</Link> {t("account.listSignInAfter")}
          </p>
        ) : null}
        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
          {quote && <Link href={`/account/quotes/${quote.id}`} className={buttonClasses()}>{t("account.listOpenQuote")}</Link>}
          <Link href="/search" className={buttonClasses(quote ? { variant: "outline" } : undefined)}>{t("account.browseParts")}</Link>
          <button type="button" className="text-link min-h-touch" onClick={() => { setRows([row(), row(), row()]); setMatches({}); setSentCount(null); }}>{t("account.listSendAnother")}</button>
        </div>
      </div>
    );
  }

  // The first chat message is read by our staff, so it stays in English.
  const chat = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(["Hello, please price these parts:", ...request.map((entry) => `${entry.text} x${entry.quantity}`)].join("\n"))}`;

  return (
    <form onSubmit={submit} className="mx-auto max-w-3xl gutter pb-16 pt-6 lg:pt-10">
      <h1 className="page-title">{t("account.sendPartsList")}</h1>
      <p className="mt-2 max-w-[56ch] text-graphite-700">{t("account.listIntro")}</p>

      <fieldset className="mt-6">
        <legend className="text-lg font-semibold text-graphite-950">{t("account.parts")}</legend>
        <ol className="panel mt-3 divide-y divide-slate-200">
          {rows.map((entry, index) => {
            const match = matches[entry.id];
            const offers = match?.part ? buyerVisibleOffers(match.part.offers) : [];
            const price = lowestOfferPrice(offers);
            return (
              <li key={entry.id} className="grid grid-cols-[minmax(0,1fr)_4.5rem_2.75rem] items-center gap-2 px-3 py-2 sm:px-4">
                <input
                  aria-label={t("account.listPartLabel", { n: index + 1 })}
                  placeholder={index === 0 ? t("account.listPartPlaceholder") : undefined}
                  value={entry.text}
                  onChange={(event) => change(entry.id, { text: event.target.value })}
                  onBlur={(event) => { if (event.target.value.trim() !== match?.text) void check(entry.id, event.target.value); }}
                  onPaste={(event) => paste(event, entry.id)}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  maxLength={120}
                  className="min-h-touch w-full min-w-0 rounded-lg border border-slate-400 bg-white px-3 text-graphite-950 placeholder:text-graphite-600"
                />
                <input
                  aria-label={t("account.listQuantityLabel", { n: index + 1 })}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={999}
                  value={entry.quantity || ""}
                  onChange={(event) => change(entry.id, { quantity: event.target.value ? clampQuantity(event.target.value) : 0 })}
                  onBlur={() => { if (!entry.quantity) change(entry.id, { quantity: 1 }); }}
                  className="min-h-touch w-full rounded-lg border border-slate-400 bg-white px-2 text-center tabular-nums text-graphite-950"
                />
                <button type="button" aria-label={t("account.listRemovePart", { n: index + 1 })} onClick={() => setRows((all) => (all.length > 1 ? all.filter((other) => other.id !== entry.id) : [row()]))} className="grid h-11 w-11 place-items-center rounded-lg text-graphite-600 hover:text-graphite-950">
                  <XIcon className="h-4 w-4" />
                </button>
                {match && (
                  <p role="status" className="col-span-3 break-words pb-1 text-sm text-graphite-700">
                    {match.state === "checking" ? t("account.listLooking")
                      : match.state === "error" ? t("account.listLookupError")
                      : match.state === "none" ? t("account.listNotListed")
                      : <><Link href={match.total === 1 ? partHref(match.part!) : `/search?q=${encodeURIComponent(match.text)}`} className="text-link">{match.total === 1 ? partName(match.part!, t) : t("account.listListings", { n: String(match.total) })}</Link>{price !== null && <> {t("account.listFromPrice", { price: ltr(format(price, offerCurrency(offers))) })}</>}</>}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
        {rows.length < MAX_ROWS && (
          <button type="button" onClick={() => setRows((all) => [...all, row()])} className="text-link mt-1 inline-flex min-h-touch items-center gap-1.5"><PlusIcon className="h-4 w-4" />{t("account.listAddPart")}</button>
        )}
      </fieldset>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Input label={t("account.listVehicle")} hint={t("account.listVehicleHint")} value={form.vehicle} onChange={(event) => setForm({ ...form, vehicle: event.target.value })} autoComplete="off" />
        </div>
        <Select label={t("account.deliverTo")} value={destination} onChange={(event) => setDestination(event.target.value)}>
          <option value="" disabled>{t("account.chooseCountry")}</option>
          <CountryOptions />
        </Select>
        <Select label={t("account.listWhen")} value={form.when} onChange={(event) => setForm({ ...form, when: event.target.value })}>
          {WHEN.map((option) => <option key={option.value} value={option.value}>{t(option.label)}</option>)}
        </Select>
        <Input label={t("account.email")} type="email" inputMode="email" autoComplete="email" required value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
        <Input label={t("account.listPhone")} type="tel" inputMode="tel" autoComplete="tel" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} />
        <Input label={t("account.listName")} autoComplete="organization" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
        <Input label={t("account.listReference")} hint={t("account.listReferenceHint")} autoComplete="off" maxLength={80} value={form.reference} onChange={(event) => setForm({ ...form, reference: event.target.value })} />
        <div className="sm:col-span-2">
          <Textarea label={t("account.listAnythingElse")} rows={3} value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} />
        </div>
      </div>

      <div className="mt-6 space-y-3">
        <FormError>{error}</FormError>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <Button type="submit" size="lg" loading={sending} className="w-full sm:w-auto">{filled.length ? t(filled.length === 1 ? "account.listSendOne" : "account.listSendMany", { n: filled.length }) : t("account.listSendEmpty")}</Button>
          <a href={chat} target="_blank" rel="noopener noreferrer" data-pb-ad="whatsapp" className="text-link inline-flex min-h-touch items-center gap-2"><WhatsAppGlyph className="h-5 w-5 text-[#128c4b]" />{t("account.listSendWhatsApp")}</a>
        </div>
      </div>
    </form>
  );
}
