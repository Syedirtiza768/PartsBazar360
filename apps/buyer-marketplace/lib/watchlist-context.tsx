"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { planSavedPartsSync } from "./account-sync";
import { API_BASE_URL } from "./api";
import { useAuth } from "./auth-context";
import { useHydrated } from "./use-hydrated";
import type { Part } from "./types";
import { fetchLivePart } from "./live-part";

const STORAGE_KEY = "pb360_watchlist_v1";
/** Part ids the buyer's account was last known to hold, so a part removed on another device is not put back. */
const SYNCED_KEY = "pb360_watchlist_synced_v1";

function readSynced(): string[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(SYNCED_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function writeSynced(ids: string[]) {
  try {
    window.localStorage.setItem(SYNCED_KEY, JSON.stringify(ids));
  } catch {
    // Storage full or blocked: the next sign-in simply sends the list again.
  }
}

type WatchlistContextValue = {
  items: Part[];
  ready: boolean;
  count: number;
  isWatched: (partId: string) => boolean;
  toggle: (part: Part) => boolean;
  remove: (partId: string) => void;
};

const WatchlistContext = createContext<WatchlistContextValue | null>(null);

function readStoredItems(): Part[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function WatchlistProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Part[]>([]);
  const [ready, setReady] = useState(false);

  const latest = useRef<Part[]>([]);
  const persist = useCallback((next: Part[]) => {
    latest.current = next;
    setItems(next);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }, []);
  useEffect(() => { latest.current = items; }, [items]);

  const { token, ready: authReady } = useAuth();
  /**
   * A request to the account's saved parts; answers the account's part ids,
   * or null when signed out or when it fails. The device list still works.
   */
  const account = useCallback(
    async (path: string, init: RequestInit = {}): Promise<string[] | null> => {
      if (!token) return null;
      try {
        const res = await fetch(`${API_BASE_URL}/saved-parts${path}`, {
          ...init,
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return null;
        const rows = (await res.json()) as Array<{ partId?: unknown }>;
        const ids = Array.isArray(rows) ? rows.map((row) => row.partId).filter((id): id is string => typeof id === "string") : [];
        writeSynced(ids);
        return ids;
      } catch {
        return null;
      }
    },
    [token],
  );

  // At sign-in (and on each page load while signed in): join the device's
  // saved parts with the account's. See lib/account-sync.ts for the rule.
  useEffect(() => {
    if (!ready || !authReady || !token) return;
    let cancelled = false;
    (async () => {
      const synced = readSynced();
      const onAccount = await account("");
      if (cancelled || !onAccount) return;
      const plan = planSavedPartsSync(latest.current.map((part) => part.id), onAccount, synced);
      if (plan.upload.length)
        await account("/merge", { method: "POST", body: JSON.stringify({ partIds: plan.upload }) });
      const arrived = (await Promise.all(plan.fetch.map((id) => fetchLivePart(id)))).filter((part): part is Part => part != null);
      if (cancelled) return;
      if (!plan.drop.length && !arrived.length) return;
      const dropped = new Set(plan.drop);
      persist([...latest.current.filter((part) => !dropped.has(part.id)), ...arrived]);
    })();
    return () => { cancelled = true; };
  }, [ready, authReady, token, account, persist]);

  // Re-validate device-local snapshots against the live API so deleted /
  // no-offer parts never linger on the watchlist page or badge count.
  useEffect(() => {
    let cancelled = false;
    const stored = readStoredItems();

    if (stored.length === 0) {
      setItems([]);
      setReady(true);
      return;
    }

    (async () => {
      const lives = await Promise.all(stored.map((part) => fetchLivePart(part.id)));
      if (cancelled) return;
      const next = lives.filter((part): part is Part => part != null);
      setItems(next);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setReady(true);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const isWatched = useCallback(
    (partId: string) => items.some((item) => item.id === partId),
    [items],
  );

  const toggle = useCallback(
    (part: Part) => {
      const exists = items.some((item) => item.id === part.id);
      persist(exists ? items.filter((item) => item.id !== part.id) : [part, ...items]);
      void account(`/${part.id}`, { method: exists ? "DELETE" : "PUT" });
      return !exists;
    },
    [items, persist, account],
  );

  const remove = useCallback(
    (partId: string) => {
      persist(items.filter((item) => item.id !== partId));
      void account(`/${partId}`, { method: "DELETE" });
    },
    [items, persist, account],
  );

  const value = useMemo(
    () => ({ items, ready, count: items.length, isWatched, toggle, remove }),
    [items, ready, isWatched, toggle, remove],
  );

  return <WatchlistContext.Provider value={value}>{children}</WatchlistContext.Provider>;
}

const notWatched = () => false;

export function useWatchlist() {
  const hydrated = useHydrated();
  const value = useContext(WatchlistContext);
  if (!value) throw new Error("useWatchlist must be used within WatchlistProvider");
  return hydrated ? value : { ...value, items: [], count: 0, ready: false, isWatched: notWatched };
}
