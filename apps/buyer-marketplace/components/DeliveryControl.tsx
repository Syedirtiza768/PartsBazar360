"use client";

import { useState } from "react";
import { Button } from "@repo/ui/button";
import { cn } from "@repo/ui/cn";
import { Select } from "@repo/ui/field";
import { MapPinIcon } from "@repo/ui/icons";
import { Sheet } from "@repo/ui/sheet";
import { CURRENCY_LABELS, DISPLAY_CURRENCIES, type DisplayCurrency } from "@/lib/currency";
import { useCurrency } from "@/lib/currency-context";
import { CountryOptions } from "@/components/CountryOptions";
import { useT } from "@/lib/i18n/client";
import { countryLabel } from "@/lib/shipping-destination";
import { useDestination } from "@/lib/use-destination";

/** "Deliver to UAE · AED". Opens the country and currency choice. */
export function DeliveryControl({ className }: { className?: string }) {
  const t = useT();
  const { destination, setDestination } = useDestination();
  const { currency, setCurrency } = useCurrency();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "flex min-h-touch items-center gap-2 rounded-md px-2 text-start text-sm text-graphite-800 transition-colors hover:text-brand-700",
          className,
        )}
      >
        <MapPinIcon className="h-5 w-5 shrink-0" />
        <span className="min-w-0 leading-tight">
          <span className="block text-xs text-graphite-600">{t("part.deliverTo")}</span>
          <span className="block max-w-[10rem] truncate font-semibold">
            {destination ? countryLabel(destination, t) : t("part.chooseCountry")} · {currency}
          </span>
        </span>
      </button>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={t("part.deliveryAndCurrency")}
        size="sm"
        footer={<Button fullWidth size="lg" onClick={() => setOpen(false)}>{t("part.done")}</Button>}
      >
        <div className="space-y-5">
          <Select label={t("part.deliverTo")} value={destination} onChange={(event) => setDestination(event.target.value)}>
            <option value="" disabled>{t("part.chooseCountry")}</option>
            <CountryOptions />
          </Select>
          <Select
            label={t("part.showPricesIn")}
            value={currency}
            onChange={(event) => setCurrency(event.target.value as DisplayCurrency)}
            hint={t("part.alsoPayInCurrency")}
          >
            {DISPLAY_CURRENCIES.map((code) => <option key={code} value={code}>{CURRENCY_LABELS[code]}</option>)}
          </Select>
        </div>
      </Sheet>
    </>
  );
}
