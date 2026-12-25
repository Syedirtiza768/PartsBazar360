"use client";

import { cn } from "@repo/ui/cn";
import { AlertTriangleIcon, CheckCircleIcon, InfoIcon, XCircleIcon } from "@repo/ui/icons";
import { fitmentCopy, type FitmentState } from "@/lib/fitment";
import { useT } from "@/lib/i18n/client";

const LOOK: Record<FitmentState, { className: string; Icon: typeof InfoIcon }> = {
  verified: { className: "text-emerald-800", Icon: CheckCircleIcon },
  likely: { className: "text-graphite-800", Icon: InfoIcon },
  check: { className: "text-amber-800", Icon: AlertTriangleIcon },
  unknown: { className: "text-amber-800", Icon: AlertTriangleIcon },
  incompatible: { className: "text-red-700", Icon: XCircleIcon },
  universal: { className: "text-graphite-800", Icon: InfoIcon },
};

/** The fitment line. Icon and words carry the state; colour only repeats it. */
export function FitmentBadge({
  state,
  vehicleName,
  className,
}: {
  state: FitmentState;
  /** "BMW 5 Series 2011". Personalises the line. */
  vehicleName?: string | null;
  className?: string;
}) {
  const t = useT();
  const { className: tone, Icon } = LOOK[state];
  const copy = fitmentCopy(state, t);
  return (
    <p className={cn("flex items-start gap-1.5 text-sm font-medium", tone, className)}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <span className="min-w-0">{vehicleName ? copy.withVehicle(vehicleName) : copy.label}</span>
    </p>
  );
}
