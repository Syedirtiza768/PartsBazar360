"use client";

import { useEffect } from "react";
import { setSearchDraft } from "@/lib/search-draft";

/** Puts the search a page was opened with into the search field. */
export function SearchDraftSync({ query }: { query: string }) {
  useEffect(() => {
    setSearchDraft({ query });
  }, [query]);
  return null;
}
