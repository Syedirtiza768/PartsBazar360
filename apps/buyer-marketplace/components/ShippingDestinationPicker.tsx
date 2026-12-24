"use client";

import { useId } from "react";
import { CountryOptions } from "@/components/CountryOptions";

/** "Deliver to [country]", inline. */
export function ShippingDestinationPicker({ destination, onDestinationChange }: {
  destination: string;
  onDestinationChange: (country: string) => void;
}) {
  const id = useId();
  return (
    <div id="shipping-destination" className="flex items-center gap-2">
      <label htmlFor={id} className="shrink-0 text-graphite-700">Deliver to</label>
      <select
        id={id}
        value={destination}
        onChange={(event) => onDestinationChange(event.target.value)}
        className="min-h-touch w-0 min-w-0 flex-1 cursor-pointer truncate border-0 border-b border-slate-400 bg-transparent py-1 pe-1 font-semibold text-graphite-950 hover:border-brand-600"
      >
        <option value="" disabled>Choose country</option>
        <CountryOptions />
      </select>
    </div>
  );
}
