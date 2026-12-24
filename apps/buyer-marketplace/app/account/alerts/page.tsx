"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { buttonClasses } from "@repo/ui/button";
import { Skeleton } from "@repo/ui/skeleton";
import { PhoneSignIn } from "@/components/PhoneSignIn";
import { API_BASE_URL } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { orderDate } from "@/lib/order-status";

type Alert = { id: string; query: string; createdAt: string; lastNotifiedAt: string | null };

export default function AlertsPage() {
  const { isAuthenticated, ready, authHeaders } = useAuth();
  const [alerts, setAlerts] = useState<Alert[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async (path = "", method = "GET") => {
    try {
      const res = await fetch(`${API_BASE_URL}/alerts${path}`, { method, headers: authHeaders() });
      if (!res.ok) throw new Error("unavailable");
      setAlerts((await res.json()) as Alert[]);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [authHeaders]);

  useEffect(() => {
    if (ready && isAuthenticated) void load();
  }, [ready, isAuthenticated, load]);

  return (
    <>
      <h1 className="page-title">Alerts</h1>
      <p className="mt-2 max-w-[60ch] text-graphite-700">
        When a search finds nothing, ask us to tell you when the part is listed. We write at most once a day about an alert, three times in all.
      </p>
      {!ready ? (
        <div role="status" aria-label="Opening your alerts" className="mt-5"><Skeleton className="h-24 w-full rounded-xl" /></div>
      ) : !isAuthenticated ? (
        <div className="panel mt-5 max-w-md p-4 sm:p-5">
          <h2 className="text-lg font-semibold">Sign in to keep alerts</h2>
          <p className="mb-4 mt-1 text-graphite-700">We need to know where to write to you.</p>
          <PhoneSignIn onSignedIn={() => undefined} />
        </div>
      ) : failed ? (
        <p role="alert" className="mt-5 font-medium text-red-700">Your alerts aren&apos;t loading. Try again in a moment.</p>
      ) : !alerts ? (
        <div role="status" aria-label="Opening your alerts" className="mt-5"><Skeleton className="h-24 w-full rounded-xl" /></div>
      ) : alerts.length === 0 ? (
        <div className="mt-5">
          <p className="text-graphite-800">You have no alerts. Search for a part; if we don&apos;t have it, press “Tell me when one arrives”.</p>
          <Link href="/search" className={`${buttonClasses()} mt-4`}>Search for a part</Link>
        </div>
      ) : (
        <ul className="mt-5 divide-y divide-slate-200 rounded-xl border border-slate-300 bg-white">
          {alerts.map((alert) => (
            <li key={alert.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 sm:px-5">
              <div className="min-w-0">
                <Link href={`/search?q=${encodeURIComponent(alert.query)}`} className="break-words font-semibold hover:text-brand-700" dir="auto">{alert.query}</Link>
                <p className="text-sm text-graphite-700">
                  Set {orderDate(alert.createdAt)}
                  {alert.lastNotifiedAt ? `, last message ${orderDate(alert.lastNotifiedAt)}` : ""}
                </p>
              </div>
              <button type="button" className="text-link min-h-touch" onClick={() => void load(`/${alert.id}`, "DELETE")}>
                Remove<span className="sr-only"> the alert for {alert.query}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
