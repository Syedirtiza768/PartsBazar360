"use client";

import Link from "next/link";
import { useGarage } from "@/lib/garage-context";
import { useHydrated } from "@/lib/use-hydrated";

/**
 * Offers the buyer's saved vehicle as the car for a job list. Offered, never
 * applied: the list changes only when the buyer follows the link.
 */
export function KitGarageLink({ path, make, model }: { path: string; make?: string; model?: string }) {
  const hydrated = useHydrated();
  const { activeVehicle } = useGarage();
  if (!hydrated || !activeVehicle?.makeName || !activeVehicle.modelName) return null;
  const same =
    activeVehicle.makeName.toLowerCase() === (make ?? "").toLowerCase() &&
    activeVehicle.modelName.toLowerCase() === (model ?? "").toLowerCase();
  if (same) return null;
  const href = `${path}?${new URLSearchParams({ make: activeVehicle.makeName, model: activeVehicle.modelName })}`;
  return (
    <p className="mt-3">
      <Link href={href} rel="nofollow" className="text-link inline-flex min-h-touch items-center">
        Use my {activeVehicle.makeName} {activeVehicle.modelName}
      </Link>
    </p>
  );
}
