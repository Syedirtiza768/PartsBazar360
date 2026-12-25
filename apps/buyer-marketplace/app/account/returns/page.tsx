"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { buttonClasses } from "@repo/ui/button";
import { useLang, useT } from "@/lib/i18n/client";
import { getStoredOrders, type StoredOrder } from "@/lib/order-history";
import { orderDate, orderLabel } from "@/lib/order-status";

export default function ReturnsPage() {
  const t = useT();
  const lang = useLang();
  const [orders, setOrders] = useState<StoredOrder[] | null>(null);
  useEffect(() => setOrders(getStoredOrders()), []);

  return (
    <>
      <h1 className="page-title">{t("common.returns")}</h1>
      <p className="mt-2 max-w-[60ch] text-graphite-700">
        {t("account.returnsIntroBefore")} <Link href="/return-policy" className="text-link">{t("account.returnsPolicyLink")}</Link>{t("account.fullStop")}
      </p>
      {orders && orders.length > 0 && (
        <section aria-labelledby="which" className="mt-6">
          <h2 id="which" className="text-lg font-semibold">{t("account.returnsWhichOrder")}</h2>
          <ul className="panel mt-3 divide-y divide-slate-200">
            {orders.map((order) => (
              <li key={order.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 sm:px-5">
                <span className="min-w-0">
                  <span className="part-number ltr-isolate break-anywhere block font-semibold text-graphite-950">{order.orderNumber || orderDate(order.createdAt, lang)}</span>
                  <span className="block text-sm text-graphite-700">{[order.orderNumber && orderDate(order.createdAt, lang), orderLabel(order, t)].filter(Boolean).join(`${t("account.comma")} `)}</span>
                </span>
                <Link href={`/support?orderId=${encodeURIComponent(order.id)}&category=RETURNS&subject=${encodeURIComponent(`Return for order ${order.orderNumber || ""}`.trim())}`} className="text-link inline-flex min-h-touch items-center">
                  {t("account.returnAPart")}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {orders && (
        <p className="mt-6">
          {orders.length > 0 ? (
            <>{t("account.returnsOtherDevice")} <Link href="/support?category=RETURNS" className="text-link">{t("account.returnsWriteWithNumber")}</Link></>
          ) : (
            <Link href="/support?category=RETURNS" className={buttonClasses()}>{t("account.returnsAsk")}</Link>
          )}
        </p>
      )}
    </>
  );
}
