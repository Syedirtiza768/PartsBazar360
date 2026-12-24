"use client";

import { useEffect, useState } from "react";
import { API_BASE_URL } from "./api";
import { publicLabel } from "./part-view";

export interface SuggestPart {
  id: string;
  title: string;
  brand: string | null;
  category: string | null;
  imageUrl: string | null;
  minPrice: number | null;
  currency: string | null;
  manufacturerPartNumber: string | null;
}

export interface SuggestResponse {
  parts: SuggestPart[];
  categories: string[];
  categoryGroups: string[];
  brands: string[];
  makes: string[];
}

export type SuggestStatus = "idle" | "loading" | "ready" | "error";

const CACHE_TTL = 60_000;
const CACHE_MAX = 50;
const DEBOUNCE_MS = 180;
const cache = new Map<string, { data: SuggestResponse; ts: number }>();

const names = (list: unknown): string[] =>
  Array.isArray(list) ? list.filter((name): name is string => publicLabel(name) !== null) : [];

/**
 * Suggestions for what is typed. A slower, earlier answer can never replace a
 * later one, and a failed request ends as "error" rather than loading for ever.
 */
export function useSearchSuggestions(query: string, enabled: boolean) {
  const text = query.trim();
  const [answer, setAnswer] = useState<{ text: string; data: SuggestResponse | null } | null>(null);

  useEffect(() => {
    if (!enabled || text.length < 2) return;
    const cached = cache.get(text);
    if (cached && Date.now() - cached.ts < CACHE_TTL) {
      setAnswer({ text, data: cached.data });
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/search/suggest?q=${encodeURIComponent(text)}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(String(res.status));
        const body = await res.json();
        const data: SuggestResponse = {
          parts: Array.isArray(body.parts) ? body.parts : [],
          categories: names(body.categories),
          categoryGroups: names(body.categoryGroups),
          brands: names(body.brands),
          makes: names(body.makes),
        };
        if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
        cache.set(text, { data, ts: Date.now() });
        if (!controller.signal.aborted) setAnswer({ text, data });
      } catch {
        if (!controller.signal.aborted) setAnswer({ text, data: null });
      }
    }, DEBOUNCE_MS);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [text, enabled]);

  const current = answer?.text === text;
  const status: SuggestStatus =
    !enabled || text.length < 2 ? "idle" : !current ? "loading" : answer?.data ? "ready" : "error";
  return { status, results: status === "ready" ? answer!.data : null };
}
