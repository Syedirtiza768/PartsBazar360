"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type MutableRefObject,
  type ReactNode,
} from "react";
import { useHydrated } from "./use-hydrated";
import { useRouter } from "next/navigation";
import {
  CONDITION_PREFERENCE_STORAGE_KEY,
  conditionControlValue,
  parseConditionPreference,
  type ConditionPreference,
} from "@repo/catalog-contracts";
import { buildHref, type SearchParamsShape } from "@/lib/filter-params";

/**
 * The buyer's remembered condition choice: All, New or Used.
 *
 * Kept on the device, like the garage. It is applied as the ordinary
 * `condition` URL parameter, never as hidden state, so the URL stays the one
 * description of what a listing shows. The rules are in
 * `@repo/catalog-contracts` (`condition-preference.ts`), where they are tested.
 */

/** A listing page tells the header what it is showing. */
export interface ConditionListing {
  /** Path the listing's filter links are built on (`/search`, a category). */
  path: string;
  /** The listing's own URL parameters. */
  params: SearchParamsShape;
  /** False on a part-number search: the choice is never applied by itself. */
  applicable: boolean;
}

interface ConditionContextValue {
  preference: ConditionPreference | null;
  /** True once device storage has been read. */
  ready: boolean;
  /** Position the header control shows; null when the page fits none. */
  controlValue: ConditionPreference | "ALL" | null;
  /** True while a listing is being reloaded with the choice. */
  pending: boolean;
  /** The header control: remember the choice and show it on this page. */
  choose: (value: ConditionPreference | null) => void;
  /** Change the remembered choice without navigating. */
  setPreference: (value: ConditionPreference | null) => void;
  /** Called by a listing page while it is on screen. */
  registerListing: (listing: ConditionListing | null) => void;
  /** Reload the current listing with a condition (or without one). */
  showListingWith: (
    condition: ConditionPreference | null,
    mode: "push" | "replace",
  ) => void;
  /** The listing the buyer was on immediately before this one. */
  previousListing: MutableRefObject<{
    scopeKey: string;
    urlCondition: string | undefined;
  } | null>;
}

const ConditionContext = createContext<ConditionContextValue | undefined>(
  undefined,
);

function readStorage(): ConditionPreference | null {
  if (typeof window === "undefined") return null;
  try {
    return parseConditionPreference(
      window.localStorage.getItem(CONDITION_PREFERENCE_STORAGE_KEY),
    );
  } catch {
    return null;
  }
}

function writeStorage(value: ConditionPreference | null) {
  try {
    if (value) {
      window.localStorage.setItem(CONDITION_PREFERENCE_STORAGE_KEY, value);
    } else {
      window.localStorage.removeItem(CONDITION_PREFERENCE_STORAGE_KEY);
    }
  } catch {
    // Storage blocked: the choice lasts for this visit only.
  }
}

export function ConditionPreferenceProvider({
  children,
}: {
  children: ReactNode;
}) {
  const router = useRouter();
  const [preference, setPreferenceState] = useState<ConditionPreference | null>(
    null,
  );
  const [ready, setReady] = useState(false);
  const [listing, setListing] = useState<ConditionListing | null>(null);
  const [pending, startTransition] = useTransition();
  const listingRef = useRef<ConditionListing | null>(null);
  const previousListing = useRef<{
    scopeKey: string;
    urlCondition: string | undefined;
  } | null>(null);
  /** The listing URL already being loaded, so it is not requested twice. */
  const loadingHref = useRef<string | null>(null);

  useEffect(() => {
    setPreferenceState(readStorage());
    setReady(true);
    // Another tab changed the choice.
    const onStorage = (event: StorageEvent) => {
      if (event.key === CONDITION_PREFERENCE_STORAGE_KEY) {
        setPreferenceState(parseConditionPreference(event.newValue));
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const setPreference = useCallback((value: ConditionPreference | null) => {
    setPreferenceState(value);
    writeStorage(value);
  }, []);

  const registerListing = useCallback((next: ConditionListing | null) => {
    listingRef.current = next;
    loadingHref.current = null;
    setListing(next);
    // Leaving listings altogether: the next one is a fresh arrival.
    if (!next) previousListing.current = null;
  }, []);

  const showListingWith = useCallback(
    (condition: ConditionPreference | null, mode: "push" | "replace") => {
      const current = listingRef.current;
      if (!current) return;
      const href = buildHref(
        current.params,
        { condition: condition ?? undefined },
        current.path,
      );
      if (loadingHref.current === href) return;
      loadingHref.current = href;
      startTransition(() => {
        if (mode === "push") router.push(href, { scroll: false });
        else router.replace(href, { scroll: false });
      });
    },
    [router],
  );

  const choose = useCallback(
    (value: ConditionPreference | null) => {
      setPreference(value);
      if (listingRef.current) showListingWith(value, "push");
    },
    [setPreference, showListingWith],
  );

  const controlValue = useMemo(
    () =>
      conditionControlValue({
        preference,
        listing: listing
          ? {
              urlCondition: listing.params.condition,
              applicable: listing.applicable,
            }
          : undefined,
      }),
    [preference, listing],
  );

  const value = useMemo(
    () => ({
      preference,
      ready,
      controlValue,
      pending,
      choose,
      setPreference,
      registerListing,
      showListingWith,
      previousListing,
    }),
    [
      preference,
      ready,
      controlValue,
      pending,
      choose,
      setPreference,
      registerListing,
      showListingWith,
    ],
  );

  return (
    <ConditionContext.Provider value={value}>
      {children}
    </ConditionContext.Provider>
  );
}

export function useConditionPreference() {
  const hydrated = useHydrated();
  const ctx = useContext(ConditionContext);
  if (!ctx) {
    throw new Error(
      "useConditionPreference must be used within a ConditionPreferenceProvider",
    );
  }
  return hydrated ? ctx : { ...ctx, preference: null, ready: false };
}
