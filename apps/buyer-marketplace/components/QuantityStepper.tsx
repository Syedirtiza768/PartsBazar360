"use client";

import { MinusIcon, PlusIcon } from "@repo/ui/icons";
import { useT } from "@/lib/i18n/client";

export function QuantityStepper({
  quantity,
  onChange,
  disabled = false,
  label,
}: {
  quantity: number;
  onChange: (next: number) => void;
  disabled?: boolean;
  /** Names the control for a screen reader. "Quantity" when not given. */
  label?: string;
}) {
  const t = useT();
  return (
    <div
      className="inline-flex items-center rounded-lg border border-slate-400 bg-white"
      role="group"
      aria-label={label ?? t("common.quantity")}
    >
      <button
        type="button"
        onClick={() => onChange(quantity - 1)}
        disabled={disabled || quantity <= 1}
        aria-label={t("part.decreaseQuantity")}
        className="flex h-11 w-11 items-center justify-center rounded-s-lg text-graphite-800 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:text-slate-400 disabled:hover:bg-transparent"
      >
        <MinusIcon className="h-4 w-4" />
      </button>
      <span className="w-9 select-none text-center font-semibold tabular-nums text-slate-900" aria-live="polite">
        {quantity}
      </span>
      <button
        type="button"
        onClick={() => onChange(quantity + 1)}
        disabled={disabled}
        aria-label={t("part.increaseQuantity")}
        className="flex h-11 w-11 items-center justify-center rounded-e-lg text-graphite-800 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:text-slate-400 disabled:hover:bg-transparent"
      >
        <PlusIcon className="h-4 w-4" />
      </button>
    </div>
  );
}
