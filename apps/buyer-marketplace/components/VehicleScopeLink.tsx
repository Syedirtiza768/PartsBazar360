"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CarIcon } from "@repo/ui/icons";
import { cn } from "@repo/ui/cn";
import { API_BASE_URL } from "@/lib/api";
import { buildHref, type SearchParamsShape } from "@/lib/filter-params";
import { useGarage, vehicleShortLabel } from "@/lib/garage-context";
import { numberLocale } from "@/lib/i18n";
import { useLang, useT } from "@/lib/i18n/client";

/**
 * Shown on search results that are NOT narrowed to a vehicle, when the buyer
 * has an active vehicle in the garage. It offers the same search narrowed to
 * that vehicle and says how many parts that leaves.
 *
 * The vehicle is offered, not applied silently: most listings carry no fitment
 * data, so narrowing every search would hide parts that may well fit. The
 * buyer sees the count first and chooses.
 *
 * Also used on category, brand and make landing pages: `params` is then the
 * page's own scope, and the link leads to the same listings on /search
 * narrowed to the vehicle (landing-page URLs stay free of vehicle parameters).
 */
export function VehicleScopeLink({
  params,
  className,
}: {
  params: SearchParamsShape;
  className?: string;
}) {
  const t = useT();
  const lang = useLang();
  const { activeVehicle, ready } = useGarage();
  const [count, setCount] = useState<number | null>(null);
  const configId = activeVehicle?.configId;
  const query = JSON.stringify(params);

  useEffect(() => {
    if (!ready || !configId) return;
    const controller = new AbortController();
    const qs = new URLSearchParams();
    for (const [key, value] of Object.entries(
      JSON.parse(query) as SearchParamsShape,
    )) {
      if (value && key !== "page" && key !== "pageSize" && key !== "sort") {
        qs.set(key, value);
      }
    }
    qs.set("vehicleConfigId", configId);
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
        /* The link still works without a count. */
      });
    return () => controller.abort();
  }, [ready, configId, query]);

  if (!ready || !activeVehicle) return null;

  const label = vehicleShortLabel(activeVehicle);
  if (count === 0) {
    return <p className={cn("text-sm text-graphite-700", className)}>{t("listing.scopeNone", { vehicle: label })}</p>;
  }
  return (
    <p className={className}>
      <Link href={buildHref(params, { vehicleConfigId: activeVehicle.configId })} rel="nofollow" className="text-link inline-flex min-h-touch items-center gap-2">
        <CarIcon className="h-5 w-5 shrink-0" />
        {count === null
          ? t("listing.scopeOnly", { vehicle: label })
          : t("listing.scopeCount", { n: lang === "en" ? count.toLocaleString() : count.toLocaleString(numberLocale(lang)), vehicle: label })}
      </Link>
    </p>
  );
}
