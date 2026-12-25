"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@repo/ui/button";
import { Input, Select } from "@repo/ui/field";
import { Skeleton } from "@repo/ui/skeleton";
import { FormError } from "@/components/AuthPage";
import { CountryOptions } from "@/components/CountryOptions";
import { PhoneSignIn } from "@/components/PhoneSignIn";
import { API_BASE_URL } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useT } from "@/lib/i18n/client";
import { tradeStatusText, useTradeAccount, type TradeAccount } from "@/lib/trade";

const EMPTY = { companyName: "", tradeLicenceNo: "", taxNumber: "", contactName: "", city: "", country: "" };

export default function TradeAccountPage() {
  const t = useT();
  const { isAuthenticated, ready, authHeaders } = useAuth();
  const { account, setAccount } = useTradeAccount();
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!account) return;
    setForm({
      companyName: account.companyName,
      tradeLicenceNo: account.tradeLicenceNo ?? "",
      taxNumber: account.taxNumber ?? "",
      contactName: account.contactName ?? "",
      city: account.city ?? "",
      country: account.country ?? "",
    });
  }, [account]);

  const field = (key: keyof typeof EMPTY) => ({
    value: form[key],
    onChange: (event: { target: { value: string } }) => { setForm({ ...form, [key]: event.target.value }); setSaved(false); },
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/trade/account`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify(form),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(typeof body?.message === "string" ? body.message : t("account.tradeSaveFailed"));
      setAccount((body as { account: TradeAccount }).account);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("account.tradeSaveFailed"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <h1 className="page-title">{t("account.tradeAccount")}</h1>
      <p className="mt-2 max-w-[60ch] text-graphite-700">
        {t("account.tradeIntro")}
      </p>
      {!ready || (isAuthenticated && account === undefined) ? (
        <div role="status" aria-label={t("account.tradeOpening")} className="mt-5"><Skeleton className="h-40 w-full rounded-xl" /></div>
      ) : !isAuthenticated ? (
        <div className="panel mt-5 max-w-md p-4 sm:p-5">
          <h2 className="text-lg font-semibold">{t("account.tradeSignInFirst")}</h2>
          <p className="mb-4 mt-1 text-graphite-700">{t("account.tradeSignInWhy")}</p>
          <PhoneSignIn onSignedIn={() => undefined} />
        </div>
      ) : (
        <>
          {account && (
            <p role="status" className={`mt-5 max-w-2xl rounded-lg border px-4 py-3 ${account.status === "APPROVED" ? "border-emerald-300 bg-emerald-50 text-emerald-950" : account.status === "REJECTED" ? "border-red-300 bg-red-50 text-red-950" : "border-amber-300 bg-amber-50 text-amber-950"}`}>
              <strong className="font-semibold">{account.status === "APPROVED" ? t("account.tradeApproved") : account.status === "REJECTED" ? t("account.tradeNotApproved") : t("account.tradeBeingChecked")}</strong>{" "}
              {tradeStatusText(account.status, t)}
              {account.reviewNote && <span className="mt-1 block">{t("account.tradeNoteFromUs", { note: account.reviewNote })}</span>}
            </p>
          )}
          <form onSubmit={submit} className="mt-6 grid max-w-2xl gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><Input label={t("account.tradeCompanyName")} autoComplete="organization" required maxLength={120} {...field("companyName")} /></div>
            <Input label={t("account.tradeLicence")} autoComplete="off" maxLength={60} {...field("tradeLicenceNo")} />
            <Input label={t("account.tradeTaxNumber")} hint={t("account.tradeTaxHint")} autoComplete="off" maxLength={40} {...field("taxNumber")} />
            <Input label={t("account.tradeContactName")} autoComplete="name" maxLength={80} {...field("contactName")} />
            <Input label={t("account.cityOptional")} autoComplete="address-level2" maxLength={60} {...field("city")} />
            <Select label={t("account.tradeCountry")} {...field("country")}>
              <option value="">{t("account.chooseCountry")}</option>
              <CountryOptions />
            </Select>
            <div className="space-y-3 sm:col-span-2">
              <FormError>{error}</FormError>
              {saved && <p role="status" className="font-medium text-emerald-800">{t("account.tradeSaved")}</p>}
              <Button type="submit" size="lg" loading={saving}>{account ? t("account.tradeSaveChanges") : t("account.tradeApply")}</Button>
              {account?.status === "APPROVED" && <p className="text-sm text-graphite-700">{t("account.tradeRecheckNote")}</p>}
            </div>
          </form>
          <p className="mt-8 border-t border-slate-200 pt-5">
            <Link href="/support/parts-list" className="text-link">{t("account.sendPartsList")}</Link> {t("account.tradeLinksMiddle")} <Link href="/account/quotes" className="text-link">{t("account.tradeLinksYourQuotes")}</Link>{t("account.fullStop")}
          </p>
        </>
      )}
    </>
  );
}
