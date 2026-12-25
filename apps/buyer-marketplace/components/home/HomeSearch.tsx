"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { CarIcon, ChevronRightIcon } from "@repo/ui/icons";
import { SearchBox } from "@/components/SearchBox";
import { VehiclePickerSheet } from "@/components/VehiclePickerSheet";
import type { VehicleMakeOption } from "@/components/VehiclePicker";
import { useGarage, vehicleShortLabel } from "@/lib/garage-context";
import { setSearchDraft, useSearchDraft } from "@/lib/search-draft";
import { useT } from "@/lib/i18n/client";

/**
 * The large search field. When it scrolls out of view the header shows the
 * same field with the same text; while the header has it this one is inert,
 * so a keyboard or screen reader only ever meets one.
 */
export function HomeSearch({ makes }: { makes?: VehicleMakeOption[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const { heroInView } = useSearchDraft();
  const { activeVehicle, ready } = useGarage();
  const t = useT();

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    setSearchDraft({ heroInView: true });
    const observer = new IntersectionObserver(
      ([entry]) => {
        // Never swap fields under a buyer who is typing in this one.
        if (!entry || (!entry.isIntersecting && node.contains(document.activeElement))) return;
        setSearchDraft({ heroInView: entry.isIntersecting });
      },
      { rootMargin: "-64px 0px 0px 0px" },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      setSearchDraft({ heroInView: true });
    };
  }, []);

  const vehicleRow =
    "flex min-h-12 w-full items-center gap-2.5 rounded-lg border border-slate-300 bg-canvas-raised px-4 text-start font-semibold text-graphite-950 transition-colors hover:border-brand-600 hover:text-brand-700";

  return (
    <div>
      <div ref={ref} inert={!heroInView}>
        <SearchBox size="hero" />
      </div>
      <div className="mt-2.5">
        {ready && activeVehicle ? (
          <Link href={`/search?vehicleConfigId=${activeVehicle.configId}`} className={vehicleRow}>
            <CarIcon className="h-5 w-5 shrink-0" />
            <span className="min-w-0 flex-1 truncate">{t("home.listedFor", { vehicle: vehicleShortLabel(activeVehicle) })}</span>
            <ChevronRightIcon className="h-4 w-4 shrink-0 rtl:rotate-180" />
          </Link>
        ) : (
          <VehiclePickerSheet goToResults initialMakes={makes} className={vehicleRow}>
            <CarIcon className="h-5 w-5 shrink-0" />
            <span className="flex-1">{t("common.chooseVehicle")}</span>
            <ChevronRightIcon className="h-4 w-4 shrink-0 rtl:rotate-180" />
          </VehiclePickerSheet>
        )}
      </div>
      <Link href="/support?category=FITMENT" className="text-link mt-2 inline-flex min-h-touch items-center">
        {t("home.identifyHelp")}
      </Link>
    </div>
  );
}
