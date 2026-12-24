"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { buttonClasses } from "@repo/ui/button";
import { Skeleton } from "@repo/ui/skeleton";
import { PhoneSignIn } from "@/components/PhoneSignIn";
import { API_BASE_URL } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { orderDate } from "@/lib/order-status";
import type { QuoteSummary } from "@/lib/trade";

export default function QuotesPage() {
  const { isAuthenticated, ready, authHeaders } = useAuth();
  const [quotes, setQuotes] = useState<QuoteSummary[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!ready || !isAuthenticated) return;
    let cancelled = false;
    fetch(`${API_BASE_URL}/trade/quotes`, { headers: authHeaders() })
      .then((res) => (res.ok ? (res.json() as Promise<QuoteSummary[]>) : Promise.reject(new Error("unavailable"))))
      .then((list) => { if (!cancelled) { setQuotes(list); setFailed(false); } })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [ready, isAuthenticated, authHeaders]);

  return (
    <>
      <h1 className="page-title">Quotes</h1>
      <p className="mt-2 max-w-[60ch] text-graphite-700">Each parts list you send while signed in is kept here. Open one to see today&apos;s prices and put what is in stock in your cart in one step.</p>
      {!ready ? (
        <div role="status" aria-label="Opening your quotes" className="mt-5"><Skeleton className="h-24 w-full rounded-xl" /></div>
      ) : !isAuthenticated ? (
        <div className="panel mt-5 max-w-md p-4 sm:p-5">
          <h2 className="text-lg font-semibold">Sign in to see your quotes</h2>
          <div className="mt-4"><PhoneSignIn onSignedIn={() => undefined} /></div>
        </div>
      ) : failed ? (
        <p role="alert" className="mt-5 font-medium text-red-700">Your quotes aren&apos;t loading. Try again in a moment.</p>
      ) : !quotes ? (
        <div role="status" aria-label="Opening your quotes" className="mt-5"><Skeleton className="h-24 w-full rounded-xl" /></div>
      ) : quotes.length === 0 ? (
        <div className="mt-5">
          <p className="text-graphite-800">You have no quotes yet.</p>
          <Link href="/support/parts-list" className={`${buttonClasses()} mt-4`}>Send a parts list</Link>
        </div>
      ) : (
        <>
          <ul className="mt-5 space-y-3">
            {quotes.map((quote) => (
              <li key={quote.id} className="panel relative p-4 hover:border-slate-400 sm:p-5">
                <h2 className="text-base font-semibold">
                  <Link href={`/account/quotes/${quote.id}`} className="part-number after:absolute after:inset-0 hover:text-brand-700">{quote.number}</Link>
                  {quote.reference && <span className="ms-3 font-normal text-graphite-800" dir="auto">{quote.reference}</span>}
                </h2>
                <p className="text-graphite-700">
                  {orderDate(quote.createdAt)}, {quote.lineCount} {quote.lineCount === 1 ? "part" : "parts"}, {quote.matchedCount} listed on the site
                </p>
              </li>
            ))}
          </ul>
          <Link href="/support/parts-list" className={`${buttonClasses({ variant: "outline" })} mt-5`}>Send another parts list</Link>
        </>
      )}
    </>
  );
}
