"use client";

import Link from "next/link";
import { Select } from "@repo/ui/field";
import { CountryOptions } from "@/components/CountryOptions";
import { useAuth } from "@/lib/auth-context";
import { CURRENCY_LABELS, DISPLAY_CURRENCIES, type DisplayCurrency } from "@/lib/currency";
import { useCurrency } from "@/lib/currency-context";
import { useT } from "@/lib/i18n/client";
import { useDestination } from "@/lib/use-destination";

export default function SettingsPage() {
  const t = useT();
  const { currency, setCurrency } = useCurrency();
  const { destination, ready, setDestination } = useDestination();
  const { isAuthenticated } = useAuth();

  return (
    <>
      <h1 className="page-title">{t("account.settings")}</h1>
      <p className="mt-2 text-graphite-700">{t("account.settingsIntro")}</p>
      <div className="panel mt-5 grid max-w-2xl gap-4 p-4 sm:grid-cols-2 sm:p-5">
        <Select label={t("account.deliverTo")} value={ready ? destination : ""} onChange={(event) => setDestination(event.target.value)}>
          <option value="" disabled>{t("account.chooseCountry")}</option>
          <CountryOptions />
        </Select>
        <Select label={t("account.settingsCurrency")} value={currency} onChange={(event) => setCurrency(event.target.value as DisplayCurrency)}>
          {DISPLAY_CURRENCIES.map((code) => <option key={code} value={code}>{CURRENCY_LABELS[code]}</option>)}
        </Select>
      </div>
      {isAuthenticated && <p className="mt-5"><Link href="/forgot-password" className="text-link inline-flex min-h-touch items-center">{t("account.settingsChangePassword")}</Link></p>}
    </>
  );
}
