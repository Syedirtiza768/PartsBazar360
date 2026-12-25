"use client";

import { cn } from "@repo/ui/cn";
import { useCurrency } from "@/lib/currency-context";
import { useT } from "@/lib/i18n/client";

const SIZES = {
  sm: "text-sm",
  md: "text-lg",
  lg: "text-2xl",
  xl: "text-3xl",
};

export function Price({
  amount,
  currency,
  size = "md",
  from = false,
  className,
}: {
  amount: number | null | undefined;
  currency?: string | null;
  size?: keyof typeof SIZES;
  /** Renders a "From" qualifier for multi-offer lowest prices. */
  from?: boolean;
  className?: string;
}) {
  const t = useT();
  const { format } = useCurrency();

  return (
    <span className={cn("inline-flex items-baseline gap-1", className)}>
      {from && <span className="text-xs font-normal text-graphite-600">{t("part.priceFrom")}</span>}
      <span className={cn("price ltr-isolate", SIZES[size])}>{format(amount, currency)}</span>
    </span>
  );
}
