"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Button, buttonClasses } from "@repo/ui/button";
import { Input } from "@repo/ui/field";
import { Skeleton } from "@repo/ui/skeleton";
import { ChassisLookup } from "@/components/ChassisLookup";
import { VehiclePicker, type VehicleMakeOption, type VehiclePreset } from "@/components/VehiclePicker";
import { API_BASE_URL } from "@/lib/api";
import { useT } from "@/lib/i18n/client";
import { useGarage, vehicleShortLabel, type SavedVehicle } from "@/lib/garage-context";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/lib/toast-context";

function VehicleRow({ vehicle }: { vehicle: SavedVehicle }) {
  const { activeVehicle, setActive, removeVehicle, updateVehicle } = useGarage();
  const { push } = useToast();
  const t = useT();
  const [mode, setMode] = useState<"view" | "edit" | "remove">("view");
  const [nickname, setNickname] = useState(vehicle.nickname ?? "");
  const [vin, setVin] = useState(vehicle.vin ?? "");

  const isActive = activeVehicle?.id === vehicle.id;
  const years = vehicle.startYear ? t("garage.years", { start: vehicle.startYear, end: vehicle.endYear ?? t("garage.now") }) : null;
  const details = [`${vehicle.makeName} ${vehicle.modelName}`, vehicle.generationName, years, vehicle.engine, vehicle.transmission, vehicle.trim]
    .filter(Boolean)
    .join(" · ");

  const save = (event: FormEvent) => {
    event.preventDefault();
    updateVehicle(vehicle.id, { nickname: nickname.trim() || null, vin: vin.trim() || null });
    setMode("view");
    push({ title: t("garage.savedToast"), tone: "success" });
  };

  return (
    <li className="p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 className="text-lg font-semibold">{vehicleShortLabel(vehicle)}</h3>
        {isActive && <p className="font-medium text-brand-700">{t("garage.inUse")}</p>}
      </div>
      <p className="mt-0.5 text-graphite-700">{details}</p>
      {vehicle.vin && <p className="mt-1 text-sm text-graphite-600">{t("garage.vinEnds")} <span className="part-number ltr-isolate">{vehicle.vin.slice(-6)}</span></p>}

      {mode === "edit" ? (
        <form onSubmit={save} className="mt-4 grid gap-4 sm:max-w-md">
          <Input label={t("garage.name")} value={nickname} onChange={(e) => setNickname(e.target.value)} hint={t("garage.nameHint")} maxLength={40} />
          <Input
            label={t("garage.vinOptional")}
            value={vin}
            onChange={(e) => setVin(e.target.value.toUpperCase())}
            maxLength={17}
            autoComplete="off"
            hint={t("garage.vinHint")}
          />
          <div className="flex gap-3">
            <Button type="submit">{t("common.save")}</Button>
            <Button type="button" variant="ghost" onClick={() => setMode("view")}>{t("common.cancel")}</Button>
          </div>
        </form>
      ) : mode === "remove" ? (
        <div className="mt-4 flex flex-wrap items-center gap-3" role="alert">
          <p className="font-medium text-graphite-950">{t("garage.removeAsk")}</p>
          <Button variant="danger" onClick={() => removeVehicle(vehicle.id)}>{t("common.remove")}</Button>
          <Button variant="ghost" onClick={() => setMode("view")}>{t("garage.keep")}</Button>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
          <Link href={`/search?vehicleConfigId=${vehicle.configId}`} onClick={() => setActive(vehicle.id)} className={buttonClasses({ variant: isActive ? "primary" : "outline" })}>
            {t("garage.seeParts")}
          </Link>
          {!isActive && <button type="button" onClick={() => setActive(vehicle.id)} className="text-link min-h-touch">{t("garage.use")}</button>}
          <button type="button" onClick={() => setMode("edit")} className="text-link min-h-touch">{t("common.edit")}</button>
          <button type="button" onClick={() => setMode("remove")} className="text-link min-h-touch">{t("common.remove")}<span className="sr-only"> {vehicleShortLabel(vehicle)}</span></button>
        </div>
      )}
    </li>
  );
}

export default function GaragePage() {
  const { vehicles, ready } = useGarage();
  const { isAuthenticated } = useAuth();
  const empty = ready && vehicles.length === 0;
  const t = useT();
  const [makes, setMakes] = useState<VehicleMakeOption[]>([]);
  const [preset, setPreset] = useState<VehiclePreset | null>(null);

  // One list for both panels: the chassis reader says when a make is not in it.
  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE_URL}/vehicles/makes`, { cache: "force-cache" })
      .then((response) => (response.ok ? response.json() : []))
      .then((rows) => !cancelled && Array.isArray(rows) && setMakes(rows))
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  return (
    <div className="mx-auto max-w-wide gutter pb-16 pt-6 lg:pt-10">
      <h1 className="page-title">{t("common.myGarage")}</h1>
      <p className="mt-2 max-w-[60ch] text-graphite-700">
        {isAuthenticated ? t("garage.introAccount") : t("garage.introGuest")}
      </p>
      <div className={empty ? "mt-6 max-w-xl" : "mt-6 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_26rem] lg:gap-12"}>
        {!ready ? (
          <Skeleton className="h-40 w-full rounded-xl" />
        ) : (
          !empty && (
            <section aria-labelledby="saved">
              <h2 id="saved" className="section-title">{t("garage.savedVehicles")}</h2>
              <ul className="panel mt-3 divide-y divide-slate-200">
                {vehicles.map((vehicle) => <VehicleRow key={vehicle.id} vehicle={vehicle} />)}
              </ul>
            </section>
          )
        )}
        <div className="grid content-start gap-6">
          <ChassisLookup makes={makes} onRead={setPreset} />
          <VehiclePicker initialMakes={makes.length ? makes : undefined} preset={preset} />
        </div>
      </div>
    </div>
  );
}
