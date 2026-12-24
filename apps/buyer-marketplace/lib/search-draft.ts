"use client";

import { useSyncExternalStore } from "react";

/**
 * The text in the search field, shared by the field in the home hero and the
 * one in the header. The buyer sees one field that moves: only one of the two
 * is ever reachable, and what was typed is in both.
 */
interface SearchDraft {
  query: string;
  /** The home hero's own field is on screen. */
  heroInView: boolean;
}

let state: SearchDraft = { query: "", heroInView: true };
const SERVER: SearchDraft = state;
const listeners = new Set<() => void>();

export function setSearchDraft(patch: Partial<SearchDraft>) {
  const next = { ...state, ...patch };
  if (next.query === state.query && next.heroInView === state.heroInView) return;
  state = next;
  listeners.forEach((listener) => listener());
}

export function useSearchDraft(): SearchDraft {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
    () => SERVER,
  );
}
