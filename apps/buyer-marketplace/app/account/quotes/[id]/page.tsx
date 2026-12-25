"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Button, buttonClasses } from "@repo/ui/button";
import { Skeleton } from "@repo/ui/skeleton";
import { API_BASE_URL } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useCart } from "@/lib/cart-context";
import { useCurrency } from "@/lib/currency-context";
import { buyerVisibleOffers } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n/client";
import { fetchLivePart } from "@/lib/live-part";
import { orderDate } from "@/lib/order-status";
import { partName } from "@/lib/part-view";
import { partHref } from "@/lib/seo";
import type { Quote } from "@/lib/trade";
import type { Part } from "@/lib/types";

/** A line as it stands today: the live listing decides, never the price kept with the quote. */
function liveOffer(part: Part | null | undefined) {
  return part ? buyerVisibleOffers(part.offers).find((offer) => offer.inStock !== false) : undefined;
}

export default function QuotePage() {
  const t = useT();
  const lang = useLang();
  // A price inside an Arabic sentence keeps its own left-to-right order.
  const ltr = (text: string) => (lang === "ar" ? `\u2066${text}\u2069` : text);
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { isAuthenticated, ready, authHeaders } = useAuth();
  const { addToCart } = useCart();
  const { format, convert, currency } = useCurrency();
  const [quote, setQuote] = useState<Quote | null | undefined>(undefined);
  const [parts, setParts] = useState<Record<string, Part | null>>({});
  const [adding, setAdding] = useState(false);
  const [result, setResult] = useState<{ added: number; failed: number } | null>(null);

  useEffect(() => {
    if (!ready) return;
    if (!isAuthenticated) { setQuote(null); return; }
    let cancelled = false;
    fetch(`${API_BASE_URL}/trade/quotes/${encodeURIComponent(id)}`, { headers: authHeaders() })
      .then((res) => (res.ok ? (res.json() as Promise<Quote>) : null))
      .then(async (loaded) => {
        if (cancelled) return;
        setQuote(loaded);
        const ids = [...new Set((loaded?.lines ?? []).map((line) => line.canonicalPartId).filter((value): value is string => Boolean(value)))];
        const live = await Promise.all(ids.map((partId) => fetchLivePart(partId)));
        if (!cancelled) setParts(Object.fromEntries(ids.map((partId, index) => [partId, live[index] ?? null])));
      })
      .catch(() => { if (!cancelled) setQuote(null); });
    return () => { cancelled = true; };
  }, [id, ready, isAuthenticated, authHeaders]);

  const lines = useMemo(() => (quote?.lines ?? []).map((line) => {
    const part = line.canonicalPartId ? parts[line.canonicalPartId] : undefined;
    const offer = liveOffer(part);
    return { line, part, offer, checking: Boolean(line.canonicalPartId) && part === undefined };
  }), [quote, parts]);
  const available = lines.filter((entry) => entry.offer);
  const total = available.reduce((sum, entry) => sum + convert(entry.offer!.price, entry.offer!.currency) * entry.line.quantity, 0);

  const addAll = async () => {
    setAdding(true);
    let added = 0;
    let failed = 0;
    // One at a time: the cart is one record, and each add reads the last.
    for (const entry of available) {
      try {
        await addToCart(entry.offer!.id, Math.max(entry.line.quantity, entry.offer!.moq ?? 1));
        added++;
      } catch {
        failed++;
      }
    }
    setResult({ added, failed });
    setAdding(false);
  };

  const remove = async () => {
    await fetch(`${API_BASE_URL}/trade/quotes/${encodeURIComponent(id)}`, { method: "DELETE", headers: authHeaders() }).catch(() => undefined);
    router.replace("/account/quotes");
  };

  if (quote === undefined) return <div role="status" aria-label={t("account.quoteOpening")}><Skeleton className="h-48 w-full rounded-xl" /></div>;
  if (!quote) {
    return (
      <>
        <h1 className="page-title">{t("account.quoteNotFound")}</h1>
        <p className="mt-2 text-graphite-700">{t("account.quoteNotFoundIntro")}</p>
        <Link href="/account/quotes" className={`${buttonClasses()} mt-5`}>{t("account.yourQuotes")}</Link>
      </>
    );
  }

  return (
    <>
      <p><Link href="/account/quotes" className="text-link">{t("account.quotes")}</Link></p>
      <h1 className="page-title mt-1"><span className="part-number">{quote.number}</span></h1>
      <p className="mt-1 text-graphite-700">
        {orderDate(quote.createdAt, lang)}
        {quote.reference && <>{t("account.comma")} {t("account.quoteYourReference")} <span className="font-semibold text-graphite-950" dir="auto">{quote.reference}</span></>}
        {quote.vehicle && <>{t("account.comma")} {quote.vehicle}</>}
      </p>

      <ol className="panel mt-5 divide-y divide-slate-200">
        {lines.map(({ line, part, offer, checking }) => (
          <li key={line.id} className="grid gap-x-4 gap-y-1 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:px-5">
            <div className="min-w-0">
              <p className="break-words font-semibold" dir="auto">{line.quantity > 1 ? `${line.quantity} × ` : ""}{line.text}</p>
              <p className="text-sm text-graphite-700">
                {checking ? t("account.quoteChecking")
                  : part ? <Link href={partHref(part)} className="text-link">{partName(part, t)}</Link>
                  : line.canonicalPartId ? t("account.quoteListingGone")
                  : t("account.quoteNotListed")}
              </p>
            </div>
            <p className="sm:text-end">
              {offer ? <><span className="price">{format(convert(offer.price, offer.currency) * line.quantity, currency)}</span><span className="block text-sm text-graphite-700">{line.quantity > 1 ? t("account.quoteEachInStock", { price: ltr(format(offer.price, offer.currency)) }) : t("account.inStock")}</span></>
                : part && !checking ? <span className="text-graphite-700">{t("account.soldOut")}</span>
                : null}
            </p>
          </li>
        ))}
      </ol>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
        <p className="text-graphite-800">
          {t("account.quoteInStockToday", { n: available.length, total: lines.length })}
          {available.length > 0 && <>{t("account.quoteTotalBefore")} <span className="price ltr-isolate text-lg">{format(total, currency)}</span> {t("account.quoteTotalAfter")}</>}
        </p>
        <Button size="lg" onClick={() => void addAll()} loading={adding} disabled={!available.length}>
          {available.length ? t("account.quoteAddNToCart", { n: available.length }) : t("account.quoteNothingToAdd")}
        </Button>
      </div>
      {result && (
        <p role="status" className="mt-3 font-medium text-emerald-800">
          {result.failed ? t("account.quoteAddedSomeFailed", { added: result.added, failed: result.failed }) : t("account.quoteAdded", { added: result.added })} <Link href="/cart" className="text-link">{t("account.goToCart")}</Link>
        </p>
      )}
      <p className="mt-2 max-w-[60ch] text-sm text-graphite-700">{t("account.quotePricesNote")}</p>

      <p className="mt-8 flex flex-wrap gap-x-6 border-t border-slate-200 pt-5">
        <Link href="/support/parts-list" className="text-link inline-flex min-h-touch items-center">{t("account.sendAnotherPartsList")}</Link>
        <button type="button" className="text-link min-h-touch" onClick={() => void remove()}>{t("account.quoteRemove")}</button>
      </p>
    </>
  );
}
