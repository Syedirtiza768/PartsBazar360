"use client";

import { useCallback, useEffect, useState } from "react";
import { API_BASE_URL } from "./api";
import { useAuth } from "./auth-context";
import { translator, type MessageKey, type T } from "./i18n";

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

const TRADE_STATUS_KEY: Record<TradeStatus, MessageKey> = {
  PENDING: "account.tradeStatusPending",
  APPROVED: "account.tradeStatusApproved",
  REJECTED: "account.tradeStatusRejected",
};

/** What a trade status means to the buyer, in their words. */
export function tradeStatusText(status: TradeStatus, t: T = translator("en")): string {
  return t(TRADE_STATUS_KEY[status]);
}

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
