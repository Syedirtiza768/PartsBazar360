"use client";

import { randomId } from "@/lib/uuid";
import { useEffect, useRef } from "react";
import { safeSearchTerm, trackAdvertising } from "@/lib/advertising";

export function SearchAdvertisingTracker({ query }: { query: string }) {
  const tracked = useRef("");
  useEffect(() => {
    if (tracked.current === query) return;
    tracked.current = query;
    const search = safeSearchTerm(query);
    if (search)
      trackAdvertising({ name: "Search", search, id: randomId() });
  }, [query]);
  return null;
}
