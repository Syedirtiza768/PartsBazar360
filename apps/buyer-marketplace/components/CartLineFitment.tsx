"use client";

import { useState } from "react";
import Link from "next/link";
import { FitmentBadge } from "./FitmentBadge";
import { usePartFitment } from "@/lib/use-part-fitment";
import type { FitmentState } from "@/lib/fitment";
import { useGarage, vehicleShortLabel } from "@/lib/garage-context";
import { useCart } from "@/lib/cart-context";
import { useT } from "@/lib/i18n/client";

/** Each cart line keeps its own intended vehicle; changing the garage's active
 * vehicle never silently reassigns the rest of a mixed-vehicle cart. */
export function CartLineFitment({
  cartId,
  itemId,
  partId,
  intendedVehicleConfigId,
  fitmentStatus,
  onChanged,
}: {
  cartId?: string;
  itemId: string;
  partId?: string;
  intendedVehicleConfigId?: string | null;
  fitmentStatus?: "CONFIRMED" | "UNVERIFIED" | "NO_VEHICLE" | "CONFLICT";
  onChanged?: () => void;
}) {
  const { activeVehicle, vehicles, ready } = useGarage();
  const { setIntendedVehicle } = useCart();
  const t = useT();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const intendedVehicle = vehicles.find(
    (vehicle) => vehicle.configId === intendedVehicleConfigId,
  );
  const browserState = usePartFitment(
    partId,
    intendedVehicleConfigId,
    intendedVehicle,
  );
  const serverStateByStatus: Record<
    "CONFIRMED" | "UNVERIFIED" | "NO_VEHICLE" | "CONFLICT",
    FitmentState
  > = {
    CONFIRMED: "verified",
    UNVERIFIED: "check",
    NO_VEHICLE: "unknown",
    CONFLICT: "incompatible",
  };
  const serverState: FitmentState | null = fitmentStatus
    ? serverStateByStatus[fitmentStatus]
    : null;
  const state = serverState ?? browserState;

  const assignActiveVehicle = async () => {
    if (!cartId || !activeVehicle || saving) return;
    setSaving(true);
    setError(null);
    try {
      await setIntendedVehicle(itemId, activeVehicle.configId);
      onChanged?.();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : t("checkout.fitVehicleUpdateFailed"),
      );
    } finally {
      setSaving(false);
    }
  };

  const clearVehicle = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await setIntendedVehicle(itemId, null);
      onChanged?.();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : t("checkout.fitVehicleClearFailed"),
      );
    } finally {
      setSaving(false);
    }
  };

  if (!ready) return null;

  const link = "text-link inline-flex min-h-touch items-center";
  const vehicle = intendedVehicle ? vehicleShortLabel(intendedVehicle) : null;
  return (
    <div className="text-sm">
      {intendedVehicleConfigId ? (
        state ? <FitmentBadge state={state} vehicleName={vehicle} /> : <p role="status" className="text-graphite-700">{t("checkout.fitChecking")}</p>
      ) : (
        <p className="text-graphite-700">{t("checkout.fitMatchNumber")}</p>
      )}
      <p className="flex flex-wrap gap-x-5">
        {activeVehicle && activeVehicle.configId !== intendedVehicleConfigId && (
          <button type="button" onClick={() => void assignActiveVehicle()} disabled={saving} className={link}>
            {saving ? t("checkout.fitCheckingShort") : t("checkout.fitCheckAgainstNamed", { vehicle: vehicleShortLabel(activeVehicle) })}
          </button>
        )}
        {!activeVehicle && !intendedVehicleConfigId && <Link href="/garage" className={link}>{t("checkout.fitCheckAgainstVehicle")}</Link>}
        {intendedVehicleConfigId && state !== "verified" && (
          <button type="button" onClick={() => void clearVehicle()} disabled={saving} className={link}>{vehicle != null ? t("checkout.fitNotForNamed", { vehicle }) : t("checkout.fitNotForThisVehicle")}</button>
        )}
      </p>
      {error && <p role="alert" className="font-medium text-red-700">{error}</p>}
    </div>
  );
}
