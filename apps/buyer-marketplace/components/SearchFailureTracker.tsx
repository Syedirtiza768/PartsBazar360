"use client";

import { useEffect, useRef } from "react";
import { noResultsEvent, trackJourney } from "@/lib/journey-tracking";

/** Counts a search that found nothing, once for each query. */
export function SearchFailureTracker({ query, isNumber }: { query: string; isNumber: boolean }) {
  const sent = useRef("");
  useEffect(() => {
    if (!query || sent.current === query) return;
    sent.current = query;
    trackJourney(noResultsEvent(query, isNumber));
  }, [query, isNumber]);
  return null;
}
