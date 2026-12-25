"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { cn } from "@repo/ui/cn";
import {
  decideConditionSync,
  listingScopeKey,
  type ConditionPreference,
} from "@repo/catalog-contracts";
import { API_BASE_URL } from "@/lib/api";
import { numberLocale, type MessageKey } from "@/lib/i18n";
import { useLang, useT } from "@/lib/i18n/client";
import {
  conditionLabel,
  csvList,
  type SearchParamsShape,
} from "@/lib/filter-params";
import { useConditionPreference } from "@/lib/condition-context";

const OPTIONS: Array<{ value: ConditionPreference | null; label: MessageKey }> = [
  { value: null, label: "part.conditionAll" },
  { value: "NEW", label: "common.new" },
  { value: "USED", label: "common.used" },
];

/**
 * The All / New / Used control in the header.
 *
 * One control for phone and desktop. On a listing it changes that listing's
 * `condition` filter straight away; everywhere it sets the choice that the
 * next listing opens with.
 */
export function ConditionControl({ className }: { className?: string }) {
  const t = useT();
  const { controlValue, choose, pending } = useConditionPreference();

  return (
    <div
      role="group"
      aria-label={t("part.partCondition")}
      aria-busy={pending || undefined}
      className={cn("flex shrink-0 items-stretch", className)}
    >
      {OPTIONS.map((option) => {
        const active = controlValue === (option.value ?? "ALL");
        return (
          <button
            key={option.label}
            type="button"
            aria-pressed={active}
            onClick={() => choose(option.value)}
            className={cn(
              "relative flex min-h-11 min-w-11 items-center justify-center px-2.5 text-sm font-medium transition-colors sm:px-3",
              active
                ? "font-semibold text-graphite-950 after:absolute after:inset-x-2.5 after:bottom-1.5 after:h-0.5 after:bg-brand-600 sm:after:inset-x-3"
                : "text-graphite-600 hover:text-graphite-950",
            )}
          >
            {t(option.label)}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Rendered by every listing page (search, category, brand, make). It tells the
 * header what the page shows and keeps the page and the remembered choice in
 * step, by the rules in `decideConditionSync`.
 *
 * It draws something in two cases only: while the page is being reloaded with
 * the choice, and on a part-number search, where the choice is not applied.
 */
export function ConditionListingSync({
  path,
  params,
  applicable,
  className,
}: {
  path: string;
  params: SearchParamsShape;
  /** False on a part-number search. */
  applicable: boolean;
  className?: string;
}) {
  const t = useT();
  const {
    preference,
    ready,
    pending,
    setPreference,
    registerListing,
    showListingWith,
    previousListing,
  } = useConditionPreference();
  const key = JSON.stringify(params);

  useEffect(() => {
    registerListing({
      path,
      params: JSON.parse(key) as SearchParamsShape,
      applicable,
    });
  }, [registerListing, path, key, applicable]);

  // Only when the page itself goes away, not on every filter change.
  useEffect(() => () => registerListing(null), [registerListing]);

  useEffect(() => {
    if (!ready) return;
    const current = JSON.parse(key) as SearchParamsShape;
    const scopeKey = listingScopeKey(path, current);
    const decision = decideConditionSync({
      preference,
      urlCondition: current.condition,
      scopeKey,
      previous: previousListing.current,
      applicable,
    });
    previousListing.current = { scopeKey, urlCondition: current.condition };
    if (decision.action === "apply") {
      showListingWith(decision.condition, "replace");
    } else if (decision.action === "adopt") {
      setPreference(decision.preference);
    } else if (decision.action === "clear") {
      setPreference(null);
    }
  }, [
    ready,
    preference,
    key,
    path,
    applicable,
    previousListing,
    showListingWith,
    setPreference,
  ]);

  const urlHasCondition = csvList(params.condition).length > 0;
  if (!ready || !preference || urlHasCondition) return null;
  const label = conditionLabel(preference, t);

  if (!applicable) {
    return (
      <p className={cn("text-sm text-graphite-600", className)}>
        {t("part.conditionNotApplied", { condition: label })}
      </p>
    );
  }
  if (pending) {
    return (
      <p role="status" className={cn("text-sm text-graphite-600", className)}>
        {t("part.showingConditionOnly", { condition: label.toLowerCase() })}
      </p>
    );
  }
  return null;
}

/**
 * Shown when a listing is empty and a condition filter is on. It counts the
 * same listing in every condition and offers it, so a remembered choice can
 * never leave a buyer at a dead end without saying why.
 */
export function AllConditionsLink({
  countParams,
  href,
  condition,
  className,
}: {
  /** The listing's full query, including a category page's own scope. */
  countParams: SearchParamsShape;
  /** The same listing without the condition filter. */
  href: string;
  /** The `condition` parameter in force. */
  condition: string | undefined;
  className?: string;
}) {
  const t = useT();
  const lang = useLang();
  const [count, setCount] = useState<number | null>(null);
  const query = JSON.stringify(countParams);

  useEffect(() => {
    const controller = new AbortController();
    const qs = new URLSearchParams();
    for (const [key, value] of Object.entries(
      JSON.parse(query) as SearchParamsShape,
    )) {
      if (
        value &&
        !["page", "pageSize", "sort", "condition"].includes(key)
      ) {
        qs.set(key, value);
      }
    }
    qs.set("countOnly", "true");
    setCount(null);
    fetch(`${API_BASE_URL}/search/parts?${qs.toString()}`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        if (body && typeof body.total === "number") setCount(body.total);
      })
      .catch(() => {
        /* No count: the note is not shown. */
      });
    return () => controller.abort();
  }, [query]);

  const chosen = csvList(condition).map((value) =>
    conditionLabel(value, t).toLowerCase(),
  );
  if (chosen.length === 0 || !count) return null;
  const counted = lang === "ar" ? count.toLocaleString(numberLocale(lang)) : count.toLocaleString();

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-4 border-s-4 border-brand-600 bg-white px-4 py-2",
        className,
      )}
    >
      <p className="text-graphite-800">
        {t("part.nothingListedAs", { conditions: chosen.join(t("part.joinOr")) })}{" "}
        {t(count === 1 ? "part.otherConditionsOne" : "part.otherConditionsMany", { count: counted })}
      </p>
      <Link
        href={href}
        rel="nofollow"
        className="text-link inline-flex min-h-touch items-center"
      >
        {t("part.showAllConditions")}
      </Link>
    </div>
  );
}
