"use client";

import { useState } from "react";
import { SlidersIcon } from "@repo/ui/icons";
import { Sheet } from "@repo/ui/sheet";
import {
  FilterApplyFooter,
  MobileFilterDrillIn,
  MobileFilterRows,
  useStagedFilters,
} from "@/components/FilterSectionsClient";
import type { FilterGroupId, SearchParamsShape } from "@/lib/filter-params";
import { useT } from "@/lib/i18n/client";
import type { FacetsResponse } from "@/lib/types";

export function FilterDrawer({
  activeCount = 0,
  facets,
  params,
  resultCount,
  path = "/search",
}: {
  activeCount?: number;
  facets: FacetsResponse;
  params: SearchParamsShape;
  resultCount?: number;
  path?: string;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [activeGroup, setActiveGroup] = useState<FilterGroupId | null>(null);
  const controller = useStagedFilters({
    params,
    resultCount,
    path,
    onApply: () => {
      setOpen(false);
      setActiveGroup(null);
    },
  });

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex h-11 shrink-0 items-center gap-2 rounded-lg border border-slate-400 bg-white px-4 font-semibold text-graphite-950 hover:border-graphite-600 lg:hidden"
        aria-expanded={open}
      >
        <SlidersIcon className="h-4 w-4" />
        {t("listing.filters")}
        {activeCount > 0 && <span className="font-normal tabular-nums">({activeCount})</span>}
      </button>

      <Sheet
        open={open}
        onClose={() => {
          setOpen(false);
          setActiveGroup(null);
        }}
        // From the bottom of a phone, a dialog on a tablet. One height, so the
        // sheet does not jump between the list and a single filter.
        side="center"
        size="md"
        className="max-sm:h-[88dvh]"
        title={t("listing.filters")}
        footer={
          <FilterApplyFooter
            controller={controller}
            resultCount={resultCount}
          />
        }
      >
        {activeGroup ? (
          <MobileFilterDrillIn
            groupId={activeGroup}
            facets={facets}
            controller={controller}
            onBack={() => setActiveGroup(null)}
          />
        ) : (
          <MobileFilterRows
            facets={facets}
            params={params}
            controller={controller}
            onOpenGroup={setActiveGroup}
          />
        )}
      </Sheet>
    </>
  );
}
