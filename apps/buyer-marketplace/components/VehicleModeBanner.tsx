"use client";

import Link from "next/link";
import { useGarage, vehicleFullLabel } from "@/lib/garage-context";
import { useT } from "@/lib/i18n/client";
import { VehiclePickerSheet } from "./VehiclePickerSheet";

/** Results are limited to one vehicle. Says which, and how to leave. */
export function VehicleModeBanner({ configId, allPartsHref = "/search" }: { configId: string; allPartsHref?: string }) {
  const t = useT();
  const { vehicles, ready } = useGarage();
  // A shared link can carry a vehicle this device doesn't have saved.
  const vehicle = ready ? vehicles.find((entry) => entry.configId === configId) : null;
  return (
    <div className="border-s-4 border-brand-600 bg-white px-4 py-3">
      <p className="font-semibold text-graphite-950">{vehicle ? t("listing.onlyListedFor", { vehicle: vehicleFullLabel(vehicle) }) : t("listing.onlyListedForOne")}</p>
      <p className="mt-0.5 text-sm text-graphite-700">{t("listing.vehicleModeHelp")}</p>
      <p className="flex flex-wrap gap-x-5">
        <Link href={allPartsHref} rel="nofollow" className="text-link inline-flex min-h-touch items-center text-sm">{t("listing.showAllParts")}</Link>
        <VehiclePickerSheet className="text-link inline-flex min-h-touch items-center text-sm">{t("listing.changeVehicle")}</VehiclePickerSheet>
      </p>
    </div>
  );
}
