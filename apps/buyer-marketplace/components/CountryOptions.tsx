"use client";

import { useT } from "@/lib/i18n/client";
import { SHIPPING_COUNTRIES, countryLabel } from "@/lib/shipping-destination";

/** Gulf countries first: most orders go there, and the full list is long. */
const NEARBY = ["UAE", "United Arab Emirates", "Saudi Arabia", "Kuwait", "Qatar", "Bahrain", "Oman"].filter((name) => SHIPPING_COUNTRIES.includes(name));

/**
 * The option's value is the English name, which is what is stored and sent
 * for a delivery price. The Gulf names are shown in the buyer's language.
 */
export function CountryOptions() {
  const t = useT();
  return (
    <>
      <optgroup label={t("part.countriesGulf")}>{NEARBY.map((name) => <option key={name} value={name}>{countryLabel(name, t)}</option>)}</optgroup>
      <optgroup label={t("part.countriesAll")}>
        {SHIPPING_COUNTRIES.filter((name) => !NEARBY.includes(name)).map((name) => <option key={name} value={name}>{name}</option>)}
      </optgroup>
    </>
  );
}
