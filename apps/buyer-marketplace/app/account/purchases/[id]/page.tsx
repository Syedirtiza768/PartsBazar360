"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { buttonClasses } from "@repo/ui/button";
import { Skeleton } from "@repo/ui/skeleton";
import { CopyNumber } from "@/components/CopyNumber";
import { PartImage } from "@/components/PartImage";
import { BuyAgain } from "@/components/BuyAgain";
import { OrderDocument } from "@/components/OrderDocument";
import { cartLineView } from "@/lib/cart-line";
import { orderDate, paymentLabel, shipmentLabel } from "@/lib/order-status";
import { partHref } from "@/lib/seo";
import {
  getStoredOrders,
  orderMoneyBreakdown,
  type StoredOrder,
} from "@/lib/order-history";
import { formatPrice } from "@/lib/format";
import { API_BASE_URL } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useLang, useT } from "@/lib/i18n/client";
import { loadCheckoutToken } from "@/lib/checkout-session";
import { buyerPaymentStatus } from "@/lib/payment-options";

type Shipment = StoredOrder["sellerOrders"][number];
type ServerOrder = Omit<StoredOrder, "items" | "paymentStatus" | "vehicle" | "sellerOrders"> & {
  paymentIntent?: { status?: string; provider?: string } | null;
  sellerOrders: Array<Shipment & { items: StoredOrder["items"] }>;
};

function safeTrackingUrl(value?: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export default function PurchaseDetailsPage() {
  const t = useT();
  const lang = useLang();
  const params = useParams<{ id: string }>();
  const { isAuthenticated, authHeaders, ready } = useAuth();
  const [order, setOrder] = useState<StoredOrder | null | undefined>(undefined);
  const [live, setLive] = useState(false);
  const [looking, setLooking] = useState(true);
  useEffect(() => {
    const orderId = decodeURIComponent(params.id);
    const local = getStoredOrders().find((item) => item.id === orderId) || null;
    setOrder(local);
    if (!ready) return;
    const checkoutSessionId = local?.checkoutSessionId || null;
    const checkoutToken = checkoutSessionId ? loadCheckoutToken(checkoutSessionId) : null;
    if (!isAuthenticated && !checkoutToken) {
      setLooking(false);
      return;
    }

    let cancelled = false;
    fetch(`${API_BASE_URL}/checkout/orders/${encodeURIComponent(orderId)}`, {
      headers: {
        ...authHeaders(),
        ...(checkoutSessionId && checkoutToken
          ? { "X-Checkout-Session": checkoutSessionId, "X-Checkout-Token": checkoutToken }
          : {}),
      },
      cache: "no-store",
    })
      .then((response) => (response.ok ? (response.json() as Promise<ServerOrder>) : null))
      .then((server) => {
        if (cancelled || !server) return;
        setLive(true);
        setOrder((current) => ({
          id: server.id,
          orderNumber: server.orderNumber,
          checkoutSessionId,
          createdAt: server.createdAt,
          status: server.status,
          paymentStatus: buyerPaymentStatus(server.paymentIntent, current?.paymentStatus || "PENDING"),
          totalAmount: server.totalAmount,
          currency: server.currency,
          sellerOrders: server.sellerOrders,
          items: current?.items?.length
            ? current.items
            : server.sellerOrders.flatMap((sellerOrder) => sellerOrder.items),
          shippingAddress: current?.shippingAddress || server.shippingAddress,
          vehicle: current?.vehicle ?? null,
        }));
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLooking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [params.id, ready, isAuthenticated, authHeaders]);

  if (order === undefined || (order === null && looking)) {
    return <div role="status" aria-label={t("account.orderOpening")}><Skeleton className="h-9 w-56" /><Skeleton className="mt-5 h-64 w-full rounded-xl" /></div>;
  }
  if (!order) {
    return (
      <>
        <h1 className="page-title">{t("account.orderHiddenTitle")}</h1>
        <p className="mt-2 max-w-[54ch] text-graphite-700">{t("account.orderHiddenIntro")}</p>
        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2">
          {!isAuthenticated && <Link href="/login?next=/account/purchases" className={buttonClasses()}>{t("common.signIn")}</Link>}
          <Link href="/support?category=ORDER_ISSUE" className="text-link inline-flex min-h-touch items-center">{t("account.orderAskUs")}</Link>
        </div>
      </>
    );
  }

  const breakdown = orderMoneyBreakdown(order);
  const number = order.orderNumber;
  // The subject goes on the ticket our staff read, so it stays in English.
  const about = (category: string, subject: string) =>
    `/support?orderId=${encodeURIComponent(order.id)}&category=${category}&subject=${encodeURIComponent(number ? `${subject} ${number}` : subject)}`;
  const several = order.sellerOrders.length > 1;
  const address = order.shippingAddress;
  // Offers a discount only when the record itself shows one.
  const discount = Math.round((breakdown.itemsSubtotal + breakdown.shippingTotal - breakdown.totalAmount) * 100) / 100;

  return (
    <>
      <p><Link href="/account/purchases" className="text-link inline-flex min-h-touch items-center">{t("account.allOrders")}</Link></p>
      <h1 className="page-title">{number ? <>{t("account.orderWord")} <span className="part-number ltr-isolate break-anywhere">{number}</span></> : t("account.yourOrder")}</h1>
      <p className="mt-1 text-lg text-graphite-800">{t("account.dateAndStatus", { date: orderDate(order.createdAt, lang), status: paymentLabel(order, t).toLowerCase() })}</p>

      <div className="mt-5 grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-4">
          <section aria-labelledby="delivery" className="panel">
            <h2 id="delivery" className="px-4 pt-4 text-lg font-semibold sm:px-5">{t("common.delivery")}</h2>
            <ul className="divide-y divide-slate-200">
              {order.sellerOrders.map((shipment, index) => {
                const url = safeTrackingUrl(shipment.trackingUrl);
                const state = shipmentLabel(shipment.status, t);
                return (
                  <li key={shipment.id || index} className="px-4 py-4 sm:px-5">
                    <p className="font-semibold text-graphite-950">{[several && t("account.shipmentN", { n: index + 1 }), state].filter(Boolean).join(": ") || t("account.shipmentWaiting")}</p>
                    {!live && <p className="mt-1 text-graphite-700">{t("account.orderStale")} {isAuthenticated ? t("account.orderUnreachable") : t("account.orderSignInLatest")}</p>}
                    {shipment.trackingNumber ? (
                      <p className="mt-1 flex flex-wrap items-center gap-x-4">
                        <span>{shipment.carrier ?? t("account.trackingNumber")}</span>
                        <CopyNumber value={shipment.trackingNumber} />
                        {url && <a href={url} target="_blank" rel="noopener noreferrer" className="text-link inline-flex min-h-touch items-center">{t("account.trackIt")}<span className="sr-only">{" "}{t("common.opensInNewTab")}</span></a>}
                      </p>
                    ) : shipment.status === "DELIVERED" || shipment.status === "CANCELLED" || !live ? null : (
                      <p className="mt-1 text-graphite-700">{t("account.trackingLater")}</p>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          <section aria-labelledby="parts" className="panel">
            <h2 id="parts" className="px-4 pt-4 text-lg font-semibold sm:px-5">{t("account.parts")}</h2>
            <ul className="divide-y divide-slate-200">
              {order.items.map((item) => {
                const view = cartLineView(item, t);
                const part = item.sellerOffer.canonicalPart;
                return (
                  <li key={item.id} className="grid grid-cols-[4rem_minmax(0,1fr)] gap-4 px-4 py-4 sm:px-5">
                    <span className="relative h-16 w-16 overflow-hidden rounded-lg border border-slate-200 bg-white">
                      <PartImage src={part?.imageUrls?.[0]} alt="" className="object-contain p-1" />
                    </span>
                    <div className="min-w-0 sm:flex sm:justify-between sm:gap-4">
                      <div className="min-w-0">
                        <h3 className="break-words font-semibold" dir="auto">
                          {item.quantity > 1 ? `${item.quantity} × ` : ""}
                          {part?.id ? <Link href={partHref(part)} className="inline-block py-0.5 hover:text-brand-700">{view.name}</Link> : view.name}
                        </h3>
                        {view.number && <CopyNumber value={view.number} className="text-sm" />}
                        {view.summary && <p className="text-sm text-graphite-700">{view.summary}</p>}
                        <BuyAgain partId={part?.id} name={view.name} number={view.number} />
                      </div>
                      <p className="price mt-1 shrink-0 sm:mt-0">{formatPrice(item.sellerOffer.price * item.quantity, item.sellerOffer.currency)}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>

        <aside className="space-y-4">
          <div className="panel p-4 sm:p-5">
            <h2 className="text-lg font-semibold">{order.paymentStatus === "CASH_ON_DELIVERY" ? t("account.toPayInCash") : t("common.total")}</h2>
            <dl className="mt-3 space-y-2">
              <div className="flex justify-between gap-4"><dt>{t("account.parts")}</dt><dd className="price">{formatPrice(breakdown.itemsSubtotal, order.currency)}</dd></div>
              <div className="flex justify-between gap-4"><dt>{t("common.delivery")}</dt><dd className="price">{formatPrice(breakdown.shippingTotal, order.currency)}</dd></div>
              {discount > 0 && <div className="flex justify-between gap-4"><dt>{t("account.discountCode")}</dt><dd className="price">−{formatPrice(discount, order.currency)}</dd></div>}
              <div className="flex justify-between gap-4 border-t border-slate-200 pt-3 text-lg font-semibold"><dt>{t("common.total")}</dt><dd className="price">{formatPrice(breakdown.totalAmount, order.currency)}</dd></div>
            </dl>
          </div>
          {address?.line1 && (
            <div className="panel p-4 sm:p-5">
              <h2 className="text-lg font-semibold">{t("account.deliveryAddress")}</h2>
              <address className="mt-2 break-words not-italic">
                {address.name}<br />
                {[address.line1, address.line2].filter(Boolean).join(", ")}<br />
                {[address.city, address.postalCode].filter(Boolean).join(", ")}, {address.country}
              </address>
            </div>
          )}
          <OrderDocument orderNumber={order.orderNumber} />
          <p className="flex flex-wrap gap-x-6 print:hidden">
            <Link href={about("ORDER_ISSUE", "Question about order")} className="text-link inline-flex min-h-touch items-center">{t("account.orderAsk")}</Link>
            <Link href={about("RETURNS", "Return for order")} className="text-link inline-flex min-h-touch items-center">{t("account.returnAPart")}</Link>
          </p>
        </aside>
      </div>
    </>
  );
}
