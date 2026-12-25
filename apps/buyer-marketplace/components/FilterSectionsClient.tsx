"use client";

import { groupLabel } from "@/lib/i18n/groups";
import {
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from "@repo/ui/icons";
import { buttonClasses } from "@repo/ui/button";
import { cn } from "@repo/ui/cn";
import { API_BASE_URL } from "@/lib/api";
import { useCurrency } from "@/lib/currency-context";
import { numberLocale, type Lang, type T } from "@/lib/i18n";
import { useLang, useT } from "@/lib/i18n/client";
import { isBrandChoice, publicLabel } from "@/lib/part-view";
import type { FacetsResponse, CategoryGroupFacet, Facet } from "@/lib/types";
import {
  FILTER_GROUPS,
  countFilterState,
  displayLabelFor,
  filterStateKey,
  filterStateToHref,
  groupSelectedCount,
  groupSelectionSummary,
  normalizePriceInput,
  paramsToFilterState,
  priceRangeError,
  type FacetField,
  type FilterGroupId,
  type FilterState,
  type SearchParamsShape,
} from "@/lib/filter-params";

export type StagedFilterController = {
  applied: FilterState;
  appliedKey: string;
  pending: FilterState;
  pendingKey: string;
  isDirty: boolean;
  pendingCount: number;
  priceError: string | null;
  previewResultCount?: number;
  isPreviewLoading: boolean;
  toggle: (field: FacetField, value: string) => void;
  clearField: (field: FacetField) => void;
  clearGroup: (groupId: FilterGroupId) => void;
  updatePrice: (next: { minPrice?: string; maxPrice?: string }) => void;
  /** The currency the price range is being typed in. */
  priceCurrency: string;
  toggleInterchange: () => void;
  apply: () => void;
  reset: () => void;
};

/** Counts read as they did in English; Arabic keeps Western digits. */
function formatCount(value: number, lang: Lang): string {
  return lang === "en" ? value.toLocaleString() : value.toLocaleString(numberLocale(lang));
}

function formatResultLabel(resultCount: number | undefined, t: T, lang: Lang) {
  if (resultCount == null) return t("listing.showResults");
  return t(resultCount === 1 ? "listing.showPartsOne" : "listing.showPartsMany", { n: formatCount(resultCount, lang) });
}

export function useStagedFilters({
  params,
  resultCount,
  onApply,
  path = "/search",
}: {
  params: SearchParamsShape;
  resultCount?: number;
  onApply?: () => void;
  path?: string;
}): StagedFilterController {
  const router = useRouter();
  const t = useT();
  // A new range is typed in the currency the buyer is viewing prices in. A
  // range already applied keeps the currency it was typed in.
  const { currency: displayCurrency } = useCurrency();
  const applied = useMemo(() => paramsToFilterState(params), [params]);
  const appliedKey = filterStateKey(applied);
  const [pending, setPending] = useState<FilterState>(applied);
  const [previewResultCount, setPreviewResultCount] = useState<
    number | undefined
  >(resultCount);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);

  useEffect(() => {
    setPending(paramsToFilterState(params));
  }, [appliedKey, params]);

  const pendingKey = filterStateKey(pending);
  const isDirty = pendingKey !== appliedKey;
  const priceError = priceRangeError(pending, t);

  useEffect(() => {
    if (!isDirty || priceError) {
      setPreviewResultCount(resultCount);
      setIsPreviewLoading(false);
      return;
    }

    const controller = new AbortController();
    setIsPreviewLoading(true);

    const timer = window.setTimeout(async () => {
      try {
        const href = filterStateToHref(params, pending, path);
        const query = href.includes("?")
          ? href.slice(href.indexOf("?") + 1)
          : "";
        const search = new URLSearchParams(query);

        // The preview only needs the authoritative total. Removing display-only
        // parameters keeps the request small and ensures page size cannot win
        // over the one-result limit in the API controller.
        search.delete("page");
        search.delete("pageSize");
        search.delete("sort");
        search.set("limit", "1");
        search.set("countOnly", "true");

        const response = await fetch(
          `${API_BASE_URL}/search/parts?${search.toString()}`,
          {
            cache: "no-store",
            signal: controller.signal,
          },
        );
        if (!response.ok)
          throw new Error(`Count preview failed (${response.status})`);

        const data = (await response.json()) as { total?: unknown };
        const total =
          typeof data.total === "number" && Number.isFinite(data.total)
            ? data.total
            : undefined;
        setPreviewResultCount(total);
      } catch (error) {
        if (!(error instanceof Error && error.name === "AbortError")) {
          setPreviewResultCount(undefined);
        }
      } finally {
        if (!controller.signal.aborted) setIsPreviewLoading(false);
      }
    }, 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [appliedKey, isDirty, params, path, pending, pendingKey, priceError, resultCount]);

  const toggle = (field: FacetField, value: string) => {
    setPending((prev) => {
      const list = prev[field];
      const next = list.includes(value)
        ? list.filter((v) => v !== value)
        : [...list, value];
      return { ...prev, [field]: next };
    });
  };

  const clearField = (field: FacetField) => {
    setPending((prev) => ({ ...prev, [field]: [] }));
  };

  const clearGroup = (groupId: FilterGroupId) => {
    setPending((prev) => {
      if (groupId === "category")
        return { ...prev, category: [], categoryGroup: [] };
      if (groupId === "price")
        return { ...prev, minPrice: "", maxPrice: "", priceCurrency: "" };
      if (groupId === "interchange")
        return { ...prev, includeInterchange: true };
      return { ...prev, [groupId]: [] };
    });
  };

  const updatePrice = (next: { minPrice?: string; maxPrice?: string }) => {
    setPending((prev) => ({
      ...prev,
      ...next,
      priceCurrency: prev.priceCurrency || displayCurrency,
    }));
  };

  const toggleInterchange = () => {
    setPending((prev) => ({
      ...prev,
      includeInterchange: !prev.includeInterchange,
    }));
  };

  const apply = () => {
    if (priceError) return;
    router.push(filterStateToHref(params, pending, path));
    onApply?.();
  };

  return {
    applied,
    appliedKey,
    pending,
    pendingKey,
    isDirty,
    pendingCount: countFilterState(pending),
    priceError,
    previewResultCount,
    isPreviewLoading,
    toggle,
    clearField,
    clearGroup,
    updatePrice,
    priceCurrency: pending.priceCurrency || displayCurrency,
    toggleInterchange,
    apply,
    reset: () => setPending(applied),
  };
}

function cleanFacets(field: FacetField, facets: Facet[]) {
  return facets.filter((facet) => {
    // Import leftovers ("General", "Unclassified", "-") are not choices.
    if (publicLabel(facet.name) === null || publicLabel(displayLabelFor(field, facet.name)) === null) return false;
    // The brand field also holds part numbers and whole listing titles.
    return field !== "brand" || isBrandChoice(facet.name);
  });
}

function sortedFacets(
  field: FacetField,
  facets: Facet[],
  selected: Set<string>,
) {
  return cleanFacets(field, facets)
    .filter((facet) => facet.count > 0 || selected.has(facet.name))
    .sort((a, b) => {
      const aSelected = selected.has(a.name);
      const bSelected = selected.has(b.name);
      if (aSelected !== bSelected) return aSelected ? -1 : 1;
      // Most stock first, so the short list shows what is worth choosing.
      return b.count - a.count || a.name.localeCompare(b.name);
    });
}

function FilterOption({
  active,
  disabled,
  label,
  count,
  onToggle,
}: {
  active: boolean;
  disabled?: boolean;
  label: string;
  count?: number;
  onToggle: () => void;
}) {
  const lang = useLang();
  return (
    <label
      className={cn(
        "flex min-h-touch cursor-pointer items-center gap-3 rounded-md px-1 text-graphite-800 hover:text-graphite-950 lg:min-h-9 lg:text-sm",
        disabled && "cursor-default text-graphite-500",
        active && "font-semibold text-graphite-950",
      )}
    >
      <input
        type="checkbox"
        checked={active}
        disabled={disabled}
        onChange={onToggle}
        className="h-5 w-5 shrink-0 accent-[#075c60] lg:h-4 lg:w-4"
      />
      <span className="min-w-0 flex-1 break-words">{label}</span>
      {count != null && <span className="shrink-0 text-sm font-normal tabular-nums text-graphite-600">{formatCount(count, lang)}</span>}
    </label>
  );
}

function FilterGroupShell({
  title,
  selectedCount,
  open,
  onToggle,
  onClear,
  children,
}: {
  title: string;
  selectedCount: number;
  open: boolean;
  onToggle: () => void;
  onClear: () => void;
  children: ReactNode;
}) {
  const t = useT();
  return (
    <section className="border-b border-slate-200 last:border-0">
      <h2 className="flex items-center text-base">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="flex min-h-touch min-w-0 flex-1 items-center gap-2 px-1 text-start font-semibold text-graphite-950"
        >
          {title}
          {selectedCount > 0 && <span className="font-normal text-graphite-600">({selectedCount})</span>}
          <ChevronDownIcon className={cn("ms-auto h-4 w-4 shrink-0 text-graphite-600 transition-transform", open && "rotate-180")} />
        </button>
        {selectedCount > 0 && (
          <button type="button" onClick={onClear} className="text-link min-h-touch px-2 text-sm">
            {t("listing.clear")}<span className="sr-only"> {title}</span>
          </button>
        )}
      </h2>
      {open && <div className="pb-3">{children}</div>}
    </section>
  );
}

function FacetOptions({
  field,
  facets,
  selected,
  onToggle,
  previewLimit = 7,
}: {
  field: FacetField;
  facets: Facet[];
  selected: Set<string>;
  onToggle: (value: string) => void;
  previewLimit?: number;
}) {
  const t = useT();
  const [showAll, setShowAll] = useState(false);
  const options = sortedFacets(field, facets, selected);
  if (options.length === 0) {
    return (
      <p className="px-1 py-2 text-sm text-graphite-600">
        {t("listing.noOptions")}
      </p>
    );
  }
  const limit = Math.max(previewLimit, selected.size);
  const visible = showAll ? options : options.slice(0, limit);

  return (
    <>
      {visible.map((facet) => (
        <FilterOption
          key={facet.name}
          active={selected.has(facet.name)}
          disabled={facet.count === 0 && !selected.has(facet.name)}
          label={displayLabelFor(field, facet.name, t)}
          count={facet.count}
          onToggle={() => onToggle(facet.name)}
        />
      ))}
      {options.length > limit && (
        <button
          type="button"
          onClick={() => setShowAll((value) => !value)}
          className="text-link flex min-h-touch items-center px-1 text-sm lg:min-h-9"
        >
          {showAll ? t("listing.showFewer") : t("listing.showMore", { n: options.length - limit })}
        </button>
      )}
    </>
  );
}

function CategoryOptions({
  categoryGroups,
  selectedGroups,
  selectedCats,
  onToggleGroup,
  onToggleCategory,
  previewLimit = 7,
}: {
  categoryGroups: CategoryGroupFacet[];
  selectedGroups: Set<string>;
  selectedCats: Set<string>;
  onToggleGroup: (name: string) => void;
  onToggleCategory: (name: string) => void;
  previewLimit?: number;
}) {
  const t = useT();
  const [showAll, setShowAll] = useState(false);
  const sorted = categoryGroups
    .filter((group) => {
      const name = group.name.trim();
      if (!name) return false;
      if (group.count > 0)
        return publicLabel(name) !== null || selectedGroups.has(group.name);
      return (
        selectedGroups.has(group.name) ||
        group.categories.some((cat) => selectedCats.has(cat.name))
      );
    })
    .sort((a, b) => {
      const aSelected =
        selectedGroups.has(a.name) ||
        a.categories.some((cat) => selectedCats.has(cat.name));
      const bSelected =
        selectedGroups.has(b.name) ||
        b.categories.some((cat) => selectedCats.has(cat.name));
      if (aSelected !== bSelected) return aSelected ? -1 : 1;
      return b.count - a.count || a.name.localeCompare(b.name);
    });

  if (sorted.length === 0) {
    return (
      <p className="px-1 py-2 text-sm text-graphite-600">
        {t("listing.noCategories")}
      </p>
    );
  }

  const limit = Math.max(previewLimit, selectedGroups.size + selectedCats.size);
  const visible = showAll ? sorted : sorted.slice(0, limit);

  return (
    <>
      <div className="space-y-1">
        {visible.map((group) => {
          const groupSelected = selectedGroups.has(group.name);
          const hasSelectedChild = group.categories.some((cat) =>
            selectedCats.has(cat.name),
          );
          const cats = group.categories
            .filter((cat) => {
              const name = cat.name.trim();
              if (!publicLabel(name))
                return selectedCats.has(cat.name);
              return cat.count > 0 || selectedCats.has(cat.name);
            })
            .sort((a, b) => {
              const aSelected = selectedCats.has(a.name);
              const bSelected = selectedCats.has(b.name);
              if (aSelected !== bSelected) return aSelected ? -1 : 1;
              return a.name.localeCompare(b.name, undefined, {
                sensitivity: "base",
              });
            });

          return (
            <div key={group.name}>
              <FilterOption
                active={groupSelected}
                disabled={group.count === 0 && !groupSelected}
                label={groupLabel(t, group.name)}
                count={group.count}
                onToggle={() => onToggleGroup(group.name)}
              />
              {cats.length > 0 && (
                <details
                  className="group/cat ms-8 lg:ms-7"
                  open={groupSelected || hasSelectedChild}
                >
                  <summary className="text-link flex min-h-touch cursor-pointer list-none items-center px-1 text-sm lg:min-h-9 [&::-webkit-details-marker]:hidden">
                    <span className="group-open/cat:hidden">
                      {t("listing.typesOfParts", { name: group.name.toLowerCase() })}
                    </span>
                    <span className="hidden group-open/cat:inline">
                      {t("listing.hideTypes")}
                    </span>
                  </summary>
                  <div className="border-s border-slate-200 ps-3">
                    {cats.map((cat) => (
                      <FilterOption
                        key={cat.name}
                        active={selectedCats.has(cat.name)}
                        disabled={
                          cat.count === 0 && !selectedCats.has(cat.name)
                        }
                        label={cat.name}
                        count={cat.count}
                        onToggle={() => onToggleCategory(cat.name)}
                      />
                    ))}
                  </div>
                </details>
              )}
            </div>
          );
        })}
      </div>
      {sorted.length > limit && (
        <button
          type="button"
          onClick={() => setShowAll((value) => !value)}
          className="text-link flex min-h-touch items-center px-1 text-sm lg:min-h-9"
        >
          {showAll ? t("listing.showFewer") : t("listing.showMore", { n: sorted.length - limit })}
        </button>
      )}
    </>
  );
}

function PriceOptions({
  minPrice,
  maxPrice,
  currency,
  error,
  onChange,
}: {
  minPrice: string;
  maxPrice: string;
  /** Shown beside the inputs, so the buyer knows what the numbers mean. */
  currency: string;
  error: string | null;
  onChange: (next: { minPrice?: string; maxPrice?: string }) => void;
}) {
  const t = useT();
  return (
    <div className="grid grid-cols-2 gap-3 px-1 py-1.5">
      <label className="min-w-0">
        <span className="mb-1 block text-sm text-graphite-700">
          {t("listing.priceMin", { currency })}
        </span>
        <input
          inputMode="decimal"
          value={minPrice}
          onChange={(event) =>
            onChange({ minPrice: normalizePriceInput(event.target.value) })
          }
          className="h-11 w-full rounded-lg border border-slate-400 bg-white px-3 text-base tabular-nums text-graphite-950 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/25"
          placeholder="0"
        />
      </label>
      <label className="min-w-0">
        <span className="mb-1 block text-sm text-graphite-700">
          {t("listing.priceMax", { currency })}
        </span>
        <input
          inputMode="decimal"
          value={maxPrice}
          onChange={(event) =>
            onChange({ maxPrice: normalizePriceInput(event.target.value) })
          }
          className="h-11 w-full rounded-lg border border-slate-400 bg-white px-3 text-base tabular-nums text-graphite-950 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/25"
          placeholder={t("listing.priceMaxPlaceholder")}
        />
      </label>
      {error && (
        <p className="col-span-2 px-0.5 text-xs font-medium text-red-700" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function InterchangeOptions({
  includeInterchange,
  onToggle,
}: {
  includeInterchange: boolean;
  onToggle: () => void;
}) {
  const t = useT();
  return (
    <>
      <FilterOption active={includeInterchange} label={t("listing.includeReplacementNumbers")} onToggle={onToggle} />
      <p className="px-1 text-sm text-graphite-600">{t("listing.interchangeHelp")}</p>
    </>
  );
}

function FilterGroupBody({
  groupId,
  facets,
  controller,
  previewLimit,
}: {
  groupId: FilterGroupId;
  facets: FacetsResponse;
  controller: StagedFilterController;
  previewLimit?: number;
}) {
  const { pending } = controller;

  if (groupId === "category") {
    return (
      <CategoryOptions
        categoryGroups={facets.categoryGroups ?? []}
        selectedGroups={new Set(pending.categoryGroup)}
        selectedCats={new Set(pending.category)}
        onToggleGroup={(name) => controller.toggle("categoryGroup", name)}
        onToggleCategory={(name) => controller.toggle("category", name)}
        previewLimit={previewLimit}
      />
    );
  }

  if (groupId === "price") {
    return (
      <PriceOptions
        minPrice={pending.minPrice}
        maxPrice={pending.maxPrice}
        currency={controller.priceCurrency}
        error={controller.priceError}
        onChange={controller.updatePrice}
      />
    );
  }

  if (groupId === "interchange") {
    return (
      <InterchangeOptions
        includeInterchange={pending.includeInterchange}
        onToggle={controller.toggleInterchange}
      />
    );
  }

  const facetMap: Record<
    Exclude<FilterGroupId, "category" | "price" | "interchange">,
    Facet[]
  > = {
    condition: facets.conditions ?? [],
    partType: facets.partTypes ?? [],
    brand: facets.brands ?? [],
    make: facets.makes ?? [],
    sourceTag: facets.sourceTags ?? [],
  };

  return (
    <FacetOptions
      field={groupId}
      facets={facetMap[groupId]}
      selected={new Set(pending[groupId])}
      onToggle={(value) => controller.toggle(groupId, value)}
      previewLimit={previewLimit}
    />
  );
}

function groupAvailable(
  groupId: FilterGroupId,
  facets: FacetsResponse,
  params: SearchParamsShape,
) {
  if (groupId === "interchange") return Boolean(params.q);
  if (groupId === "price") return true;
  if (groupId === "category") return (facets.categoryGroups ?? []).length > 0;
  if (groupId === "condition") return (facets.conditions ?? []).length > 0;
  if (groupId === "partType") return (facets.partTypes ?? []).length > 0;
  if (groupId === "brand") return (facets.brands ?? []).length > 0;
  if (groupId === "make") return (facets.makes ?? []).length > 0;
  return (facets.sourceTags ?? []).length > 0;
}

export function FilterApplyFooter({
  controller,
  resultCount,
}: {
  controller: StagedFilterController;
  resultCount?: number;
}) {
  const t = useT();
  const lang = useLang();
  const waiting = controller.isDirty && controller.isPreviewLoading;
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={controller.reset}
        disabled={!controller.isDirty}
        className="text-link min-h-touch shrink-0 px-1 disabled:no-underline disabled:opacity-40"
      >
        {t("listing.undo")}
      </button>
      <button
        type="button"
        onClick={controller.apply}
        disabled={Boolean(controller.priceError) || waiting}
        className={cn(buttonClasses({ size: "lg" }), "flex-1 lg:h-11")}
      >
        <span aria-live="polite">
          {waiting ? t("listing.counting") : formatResultLabel(controller.isDirty ? controller.previewResultCount : resultCount, t, lang)}
        </span>
      </button>
    </div>
  );
}

/** The filter rail beside the results on a desktop. */
export function FilterRail({
  facets,
  params,
  resultCount,
  path = "/search",
}: {
  facets: FacetsResponse;
  params: SearchParamsShape;
  resultCount?: number;
  path?: string;
}) {
  const t = useT();
  const controller = useStagedFilters({ params, resultCount, path });
  const groups = FILTER_GROUPS.filter((group) => groupAvailable(group.id, facets, params));
  const [closed, setClosed] = useState<Set<FilterGroupId>>(() => new Set(["partType", "make", "sourceTag", "interchange"]));
  const isOpen = (id: FilterGroupId) => !closed.has(id) || groupSelectedCount(id, controller.pending) > 0;

  return (
    <div className="flex max-h-[calc(100dvh-9rem)] flex-col">
      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto pe-3">
        {groups.map((group) => (
          <FilterGroupShell
            key={group.id}
            title={t(group.titleKey)}
            selectedCount={groupSelectedCount(group.id, controller.pending)}
            open={isOpen(group.id)}
            onToggle={() =>
              setClosed((current) => {
                const next = new Set(current);
                if (!next.delete(group.id)) next.add(group.id);
                return next;
              })
            }
            onClear={() => controller.clearGroup(group.id)}
          >
            <FilterGroupBody groupId={group.id} facets={facets} controller={controller} previewLimit={6} />
          </FilterGroupShell>
        ))}
      </div>
      {controller.isDirty && (
        <div className="border-t border-slate-300 bg-canvas py-3 pe-3">
          <FilterApplyFooter controller={controller} resultCount={resultCount} />
        </div>
      )}
    </div>
  );
}

export function MobileFilterRows({
  facets,
  params,
  controller,
  onOpenGroup,
}: {
  facets: FacetsResponse;
  params: SearchParamsShape;
  controller: StagedFilterController;
  onOpenGroup: (groupId: FilterGroupId) => void;
}) {
  const t = useT();
  return (
    <div className="divide-y divide-slate-200">
      {FILTER_GROUPS.filter((group) =>
        groupAvailable(group.id, facets, params),
      ).map((group) => {
        const selectedCount = groupSelectedCount(group.id, controller.pending);
        return (
          <button
            key={group.id}
            type="button"
            onClick={() => onOpenGroup(group.id)}
            className="flex min-h-16 w-full items-center justify-between gap-3 py-2.5 text-start"
          >
            <span className="min-w-0">
              <span className="block font-semibold text-graphite-950">
                {t(group.titleKey)}{selectedCount > 0 ? ` (${selectedCount})` : ""}
              </span>
              <span className="mt-0.5 block truncate text-sm text-graphite-600">
                {groupSelectionSummary(group.id, controller.pending, t("listing.filterAny"), t)}
              </span>
            </span>
            <ChevronRightIcon className="h-4 w-4 shrink-0 text-slate-400 rtl:rotate-180" />
          </button>
        );
      })}
    </div>
  );
}

export function MobileFilterDrillIn({
  groupId,
  facets,
  controller,
  onBack,
}: {
  groupId: FilterGroupId;
  facets: FacetsResponse;
  controller: StagedFilterController;
  onBack: () => void;
}) {
  const t = useT();
  const group = FILTER_GROUPS.find((item) => item.id === groupId);
  return (
    <div>
      <button
        type="button"
        onClick={onBack}
        className="-ms-2 mb-3 inline-flex min-h-touch items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-brand-700"
      >
        <ChevronLeftIcon className="h-4 w-4 rtl:rotate-180" />
        {t("listing.filters")}
      </button>
      <div className="mb-3 flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-slate-950">
            {group ? t(group.titleKey) : t("listing.filterFallback")}
          </h2>
          <p className="truncate text-sm text-graphite-600">
            {groupSelectionSummary(groupId, controller.pending, t("listing.filterAny"), t)}
          </p>
        </div>
        {groupSelectedCount(groupId, controller.pending) > 0 && (
          <button
            type="button"
            onClick={() => controller.clearGroup(groupId)}
            className="text-sm font-semibold text-brand-700"
          >
            {t("listing.clear")}
          </button>
        )}
      </div>
      <FilterGroupBody
        groupId={groupId}
        facets={facets}
        controller={controller}
        previewLimit={24}
      />
    </div>
  );
}
