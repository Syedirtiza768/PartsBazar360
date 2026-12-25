"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { buttonClasses } from "@repo/ui/button";
import { ChevronRightIcon } from "@repo/ui/icons";
import { Skeleton } from "@repo/ui/skeleton";
import { useAuth } from "@/lib/auth-context";
import { useGarage } from "@/lib/garage-context";
import { useLang, useT } from "@/lib/i18n/client";
import { getStoredOrders, type StoredOrder } from "@/lib/order-history";
import { orderDate, orderLabel } from "@/lib/order-status";
import { useWatchlist } from "@/lib/watchlist-context";

export default function AccountOverviewPage() {
  const t = useT();
  const lang = useLang();
  const { vehicles, activeVehicle } = useGarage();
  const { count: saved } = useWatchlist();
  const { user, ready, isAuthenticated, logout } = useAuth();
  const [latest, setLatest] = useState<StoredOrder | null>(null);

  useEffect(() => setLatest(getStoredOrders()[0] ?? null), []);

  const rows = [
    { href: "/account/purchases", label: t("common.orders"), detail: latest ? t("account.overviewLatest", { date: orderDate(latest.createdAt, lang), status: orderLabel(latest, t).toLowerCase() }) : t("account.overviewOrdersHint") },
    { href: "/garage", label: t("account.navGarage"), detail: activeVehicle ? (vehicles.length > 1 ? t("account.overviewVehicleAndMore", { vehicle: `${activeVehicle.makeName} ${activeVehicle.modelName}`, n: vehicles.length - 1 }) : `${activeVehicle.makeName} ${activeVehicle.modelName}`) : t("account.overviewGarageHint") },
    { href: "/watchlist", label: t("account.navSavedParts"), detail: saved ? t("account.overviewSavedCount", { n: saved }) : t("account.overviewSavedNone") },
    { href: "/account/returns", label: t("common.returns"), detail: t("account.overviewReturnsHint") },
  ];

  return (
    <>
      <h1 className="page-title">{isAuthenticated && user?.name ? user.name : t("common.account")}</h1>
      {!ready ? (
        <Skeleton className="mt-3 h-11 w-64" />
      ) : isAuthenticated && user ? (
        <p className="mt-1 flex flex-wrap items-center gap-x-5 text-graphite-700">
          <span className="break-anywhere ltr-isolate">{user.email || user.phone}</span>
          <button type="button" onClick={logout} className="text-link min-h-touch">{t("account.signOut")}</button>
        </p>
      ) : (
        <>
          <p className="mt-2 max-w-[52ch] text-graphite-700">{t("account.overviewSignedOut")}</p>
          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
            <Link href="/login" className={buttonClasses()}>{t("common.signIn")}</Link>
            <Link href="/signup" className="text-link inline-flex min-h-touch items-center">{t("account.createAnAccount")}</Link>
          </div>
        </>
      )}
      <ul className="panel mt-6 divide-y divide-slate-200">
        {rows.map((row) => (
          <li key={row.href}>
            <Link href={row.href} className="group flex min-h-16 items-center gap-4 px-4 py-3 sm:px-5">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-graphite-950 group-hover:text-brand-700">{row.label}</span>
                <span className="block text-sm text-graphite-700">{row.detail}</span>
              </span>
              <ChevronRightIcon className="h-4 w-4 shrink-0 text-graphite-600 rtl:rotate-180" />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
