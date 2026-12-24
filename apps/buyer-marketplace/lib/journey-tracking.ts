import { safeSearchTerm } from "./advertising";

/**
 * Three signals that shopping events do not cover: a search that found
 * nothing, a question about fit, and a request for a price. Counts only.
 * Never a name, contact, VIN, address or the text a buyer typed in a form.
 */
export type JourneyEvent =
  | { event: "search_no_results"; search_kind: "number" | "words"; search_term?: string }
  | { event: "fitment_question"; from: "listing" | "general" }
  | { event: "quote_request"; quote_kind: "delivery" | "parts_list"; line_count?: number };

export function trackJourney(entry: JourneyEvent) {
  if (typeof window === "undefined") return;
  // `Window.dataLayer` is typed for ecommerce events; this is a plain GTM event.
  const gtm = window as unknown as { dataLayer?: unknown[] };
  gtm.dataLayer = gtm.dataLayer || [];
  gtm.dataLayer.push(entry);
}

export function noResultsEvent(query: string, isNumber: boolean): JourneyEvent {
  const term = safeSearchTerm(query);
  return { event: "search_no_results", search_kind: isNumber ? "number" : "words", ...(term ? { search_term: term } : {}) };
}
