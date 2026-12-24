"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button, buttonClasses } from "@repo/ui/button";
import { Input } from "@repo/ui/field";
import { Skeleton } from "@repo/ui/skeleton";
import { VehiclePicker } from "@/components/VehiclePicker";
import { useGarage, vehicleShortLabel, type SavedVehicle } from "@/lib/garage-context";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/lib/toast-context";

function VehicleRow({ vehicle }: { vehicle: SavedVehicle }) {
  const { activeVehicle, setActive, removeVehicle, updateVehicle } = useGarage();
  const { push } = useToast();
  const [mode, setMode] = useState<"view" | "edit" | "remove">("view");
  const [nickname, setNickname] = useState(vehicle.nickname ?? "");
  const [vin, setVin] = useState(vehicle.vin ?? "");

  const isActive = activeVehicle?.id === vehicle.id;
  const years = vehicle.startYear ? `${vehicle.startYear} to ${vehicle.endYear ?? "now"}` : null;
  const details = [`${vehicle.makeName} ${vehicle.modelName}`, vehicle.generationName, years, vehicle.engine, vehicle.transmission, vehicle.trim]
    .filter(Boolean)
    .join(" · ");

  const save = (event: FormEvent) => {
    event.preventDefault();
    updateVehicle(vehicle.id, { nickname: nickname.trim() || null, vin: vin.trim() || null });
    setMode("view");
    push({ title: "Vehicle saved", tone: "success" });
  };

  return (
    <li className="p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 className="text-lg font-semibold">{vehicleShortLabel(vehicle)}</h3>
        {isActive && <p className="font-medium text-brand-700">In use</p>}
      </div>
      <p className="mt-0.5 text-graphite-700">{details}</p>
      {vehicle.vin && <p className="mt-1 text-sm text-graphite-600">VIN ends in <span className="part-number ltr-isolate">{vehicle.vin.slice(-6)}</span></p>}

      {mode === "edit" ? (
        <form onSubmit={save} className="mt-4 grid gap-4 sm:max-w-md">
          <Input label="Name" value={nickname} onChange={(e) => setNickname(e.target.value)} hint="For example, Weekend car" maxLength={40} />
          <Input
            label="VIN (optional)"
            value={vin}
            onChange={(e) => setVin(e.target.value.toUpperCase())}
            maxLength={17}
            autoComplete="off"
            hint="17 characters. Kept on this device only."
          />
          <div className="flex gap-3">
            <Button type="submit">Save</Button>
            <Button type="button" variant="ghost" onClick={() => setMode("view")}>Cancel</Button>
          </div>
        </form>
      ) : mode === "remove" ? (
        <div className="mt-4 flex flex-wrap items-center gap-3" role="alert">
          <p className="font-medium text-graphite-950">Remove this vehicle?</p>
          <Button variant="danger" onClick={() => removeVehicle(vehicle.id)}>Remove</Button>
          <Button variant="ghost" onClick={() => setMode("view")}>Keep it</Button>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
          <Link href={`/search?vehicleConfigId=${vehicle.configId}`} onClick={() => setActive(vehicle.id)} className={buttonClasses({ variant: isActive ? "primary" : "outline" })}>
            See parts
          </Link>
          {!isActive && <button type="button" onClick={() => setActive(vehicle.id)} className="text-link min-h-touch">Use this vehicle</button>}
          <button type="button" onClick={() => setMode("edit")} className="text-link min-h-touch">Edit</button>
          <button type="button" onClick={() => setMode("remove")} className="text-link min-h-touch">Remove<span className="sr-only"> {vehicleShortLabel(vehicle)}</span></button>
        </div>
      )}
    </li>
  );
}

export default function GaragePage() {
  const { vehicles, ready } = useGarage();
  const { isAuthenticated } = useAuth();
  const empty = ready && vehicles.length === 0;

  return (
    <div className="mx-auto max-w-wide gutter pb-16 pt-6 lg:pt-10">
      <h1 className="page-title">My garage</h1>
      <p className="mt-2 max-w-[60ch] text-graphite-700">
        {isAuthenticated ? "Save a vehicle to see whether a part fits it. Your vehicles are kept on your account, so they are here on any device you sign in on." : "Save a vehicle to see whether a part fits it. You don't need an account: vehicles stay on this device, and follow you to others once you sign in."}
      </p>
      <div className={empty ? "mt-6 max-w-xl" : "mt-6 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_26rem] lg:gap-12"}>
        {!ready ? (
          <Skeleton className="h-40 w-full rounded-xl" />
        ) : (
          !empty && (
            <section aria-labelledby="saved">
              <h2 id="saved" className="section-title">Saved vehicles</h2>
              <ul className="panel mt-3 divide-y divide-slate-200">
                {vehicles.map((vehicle) => <VehicleRow key={vehicle.id} vehicle={vehicle} />)}
              </ul>
            </section>
          )
        )}
        <VehiclePicker />
      </div>
    </div>
  );
}
