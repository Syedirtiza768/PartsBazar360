"use client";

import { useCallback, useEffect, useState } from "react";
import { API_BASE_URL } from "./api";
import { useAuth } from "./auth-context";

export type TradeStatus = "PENDING" | "APPROVED" | "REJECTED";

export interface TradeAccount {
  id: string;
  companyName: string;
  tradeLicenceNo: string | null;
  taxNumber: string | null;
  contactName: string | null;
  city: string | null;
  country: string | null;
  status: TradeStatus;
  reviewNote: string | null;
}

export interface QuoteLine {
  id: string;
  position: number;
  text: string;
  quantity: number;
  canonicalPartId: string | null;
  matchedTitle: string | null;
  unitPrice: number | null;
  currency: string | null;
}

export interface Quote {
  id: string;
  number: string;
  reference: string | null;
  vehicle: string | null;
  country: string | null;
  note: string | null;
  createdAt: string;
  lines: QuoteLine[];
}

export interface QuoteSummary extends Omit<Quote, "lines"> {
  lineCount: number;
  matchedCount: number;
}

/** What a trade status means to the buyer, in their words. */
export const TRADE_STATUS_TEXT: Record<TradeStatus, string> = {
  PENDING: "We are checking your details. This usually takes one working day.",
  APPROVED: "Your trade account is approved. Your company name and tax number are printed on your order documents.",
  REJECTED: "We could not approve these details. Correct them and send them again, or contact us.",
};

/**
 * The signed-in buyer's trade account: undefined while loading, null when
 * they have none (or are signed out).
 */
export function useTradeAccount() {
  const { isAuthenticated, ready, authHeaders } = useAuth();
  const [account, setAccount] = useState<TradeAccount | null | undefined>(undefined);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/trade/account`, { headers: authHeaders() });
      setAccount(res.ok ? (((await res.json()) as { account: TradeAccount | null }).account ?? null) : null);
    } catch {
      setAccount(null);
    }
  }, [authHeaders]);

  useEffect(() => {
    if (!ready) return;
    if (!isAuthenticated) { setAccount(null); return; }
    void load();
  }, [ready, isAuthenticated, load]);

  return { account, setAccount };
}
