"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, buttonClasses } from "@repo/ui/button";
import { cn } from "@repo/ui/cn";
import { API_BASE_URL } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

/**
 * "Tell me when one arrives": keeps a search (a part number, or a name and a
 * car) on the buyer's account, and we write when a listing for it appears.
 * Most used parts are single units, so what is missing today is often listed
 * later. A guest is sent to sign in and comes back to the same page.
 */
export function AlertButton({ query, className }: { query: string; className?: string }) {
  const { isAuthenticated, ready, authHeaders } = useAuth();
  const pathname = usePathname();
  // The page to come back to after signing in, with its search. Read on the
  // device, so the page needs no search-params boundary to render.
  const [query_, setQuery] = useState("");
  useEffect(() => setQuery(window.location.search), [pathname]);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const [message, setMessage] = useState<string | null>(null);
  const wanted = query.replace(/\s+/g, " ").trim();
  if (wanted.length < 3 || wanted.length > 120) return null;

  if (ready && !isAuthenticated) {
    return (
      <Link href={`/login?next=${encodeURIComponent(`${pathname}${query_}`)}`} className={cn(buttonClasses({ variant: "outline" }), className)}>
        Sign in to be told when one arrives
      </Link>
    );
  }

  if (state === "saved") {
    return (
      <p role="status" className={className}>
        We&apos;ll write to you when “{wanted}” is listed. <Link href="/account/alerts" className="text-link">Your alerts</Link>
      </p>
    );
  }

  const save = async () => {
    setState("saving");
    setMessage(null);
    try {
      const res = await fetch(`${API_BASE_URL}/alerts`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ query: wanted }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(typeof body?.message === "string" ? body.message : "We couldn't save the alert. Try again.");
      }
      setState("saved");
    } catch (error) {
      setState("failed");
      setMessage(error instanceof Error ? error.message : "We couldn't save the alert. Try again.");
    }
  };

  return (
    <span className={className}>
      <Button variant="outline" onClick={() => void save()} loading={state === "saving"} disabled={!ready}>
        Tell me when one arrives
      </Button>
      {message && <span role="alert" className="mt-2 block font-medium text-red-700">{message}</span>}
    </span>
  );
}
