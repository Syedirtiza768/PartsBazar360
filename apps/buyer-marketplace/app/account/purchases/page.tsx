"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { buttonClasses } from "@repo/ui/button";
import { EmptyState } from "@repo/ui/empty-state";
import { ReceiptIcon } from "@repo/ui/icons";
import { Skeleton } from "@repo/ui/skeleton";
import { API_BASE_URL } from "@/lib/api";
import { PhoneSignIn } from "@/components/PhoneSignIn";
import { useAuth } from "@/lib/auth-context";
import { cartLineView } from "@/lib/cart-line";
import { formatPrice } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n/client";
import { getStoredOrders, type StoredOrder } from "@/lib/order-history";
import { orderDate, orderLabel } from "@/lib/order-status";
import { buyerPaymentStatus } from "@/lib/payment-options";

type ServerOrder = {
  id: string;
  orderNumber?: string | null;
  createdAt: string;
  status: string;
  totalAmount: number;
  currency: string;
  shippingAddress: StoredOrder["shippingAddress"];
  paymentIntent?: { status?: string; provider?: string } | null;
  sellerOrders: Array<StoredOrder["sellerOrders"][number] & { items: StoredOrder["items"] }>;
};

export default function PurchasesPage() {
  const t = useT();
  const lang = useLang();
  const [orders, setOrders] = useState<StoredOrder[] | null>(null);
  const [failed, setFailed] = useState(false);
  const { isAuthenticated, authHeaders, ready } = useAuth();

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    const load = async () => {
      const local = getStoredOrders();
      if (!isAuthenticated) {
        setOrders(local);
        return;
      }
      try {
        const response = await fetch(`${API_BASE_URL}/checkout/orders`, { headers: authHeaders() });
        if (!response.ok) throw new Error("Order history unavailable");
        const server = (await response.json()) as ServerOrder[];
        if (cancelled) return;
        setFailed(false);
        setOrders(
          server.map((order) => ({
            id: order.id,
            orderNumber: order.orderNumber,
            createdAt: order.createdAt,
            status: order.status,
            paymentStatus: buyerPaymentStatus(order.paymentIntent),
            totalAmount: order.totalAmount,
            currency: order.currency,
            sellerOrders: order.sellerOrders,
            items: order.sellerOrders.flatMap((shipment) => shipment.items),
            shippingAddress: order.shippingAddress || {},
            vehicle: null,
          })),
        );
      } catch {
        if (cancelled) return;
        setFailed(true);
        setOrders(local);
      }
    };
    void load();
    window.addEventListener("pb360:orders-changed", load);
    return () => {
      cancelled = true;
      window.removeEventListener("pb360:orders-changed", load);
    };
  }, [authHeaders, isAuthenticated, ready]);

  return (
    <>
      <h1 className="page-title">{t("common.orders")}</h1>
      {ready && !isAuthenticated && (
        <section aria-labelledby="find-orders" className="panel mt-5 max-w-md p-4 sm:p-5">
          <h2 id="find-orders" className="text-lg font-semibold">{t("account.findOrdersTitle")}</h2>
          <p className="mb-4 mt-1 text-graphite-700">{t("account.findOrdersIntro")}</p>
          <PhoneSignIn onSignedIn={() => undefined} />
        </section>
      )}
      {failed && <p role="status" className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-amber-950">{t("account.ordersFailed")}</p>}
      {!orders ? (
        <div role="status" aria-label={t("account.ordersOpening")} className="mt-5"><Skeleton className="h-32 w-full rounded-xl" /></div>
      ) : orders.length === 0 ? (
        <div className="mt-5">
          <EmptyState heading="h2" variant="page" icon={<ReceiptIcon />} title={t("account.ordersNoneTitle")} description={isAuthenticated ? t("account.ordersNoneSignedIn") : t("account.ordersNoneGuest")}>
            <Link href="/search" className={buttonClasses({ variant: isAuthenticated ? "primary" : "outline" })}>{t("account.browseParts")}</Link>
          </EmptyState>
        </div>
      ) : (
        <ul className="mt-5 space-y-4">
          {orders.map((order) => (
            <li key={order.id} className="panel relative p-4 hover:border-slate-400 sm:p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                <h2 className="text-base font-semibold">
                  <Link href={`/account/purchases/${encodeURIComponent(order.id)}`} className="part-number break-anywhere after:absolute after:inset-0 hover:text-brand-700">
                    {order.orderNumber || t("account.orderOf", { date: orderDate(order.createdAt, lang) })}
                  </Link>
                </h2>
                <p className="price text-lg">{formatPrice(order.totalAmount, order.currency)}</p>
              </div>
              <p className="text-graphite-700">{[order.orderNumber && orderDate(order.createdAt, lang), orderLabel(order, t)].filter(Boolean).join(`${t("account.comma")} `)}</p>
              <ul className="mt-2">
                {order.items.slice(0, 3).map((item) => (
                  <li key={item.id} className="break-words" dir="auto">{item.quantity > 1 ? `${item.quantity} × ` : ""}{cartLineView(item, t).name}</li>
                ))}
                {order.items.length > 3 && <li className="text-graphite-700">{t("account.andMore", { n: order.items.length - 3 })}</li>}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
