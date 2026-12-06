"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { buttonClasses } from "@repo/ui/button";
import { EmptyState } from "@repo/ui/empty-state";
import {
  ArrowRightIcon,
  PackageIcon,
  ReceiptIcon,
  StoreIcon,
} from "@repo/ui/icons";
import { getStoredOrders, type StoredOrder } from "@/lib/order-history";
import { formatPrice } from "@/lib/format";
import { useAuth } from "@/lib/auth-context";
import { API_BASE_URL } from "@/lib/api";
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
  sellerOrders: Array<
    StoredOrder["sellerOrders"][number] & { items: StoredOrder["items"] }
  >;
};

export default function PurchasesPage() {
  const [orders, setOrders] = useState<StoredOrder[] | null>(null);
  const { isAuthenticated, authHeaders, ready } = useAuth();
  useEffect(() => {
    const load = async () => {
      const localOrders = getStoredOrders();
      if (!ready || !isAuthenticated) {
        setOrders(localOrders);
        return;
      }
      try {
        const response = await fetch(`${API_BASE_URL}/checkout/orders`, {
          headers: authHeaders(),
        });
        if (!response.ok) throw new Error("Order history unavailable");
        const serverOrders = (await response.json()) as ServerOrder[];
        setOrders(
          serverOrders.map((order) => ({
            id: order.id,
            orderNumber: order.orderNumber,
            createdAt: order.createdAt,
            status: order.status,
            paymentStatus: buyerPaymentStatus(order.paymentIntent),
            totalAmount: order.totalAmount,
            currency: order.currency,
            sellerOrders: order.sellerOrders,
            items: order.sellerOrders.flatMap(
              (sellerOrder) => sellerOrder.items,
            ),
            shippingAddress: order.shippingAddress || {},
            vehicle: null,
          })),
        );
      } catch {
        setOrders(localOrders);
      }
    };
    void load();
    window.addEventListener("pb360:orders-changed", load);
    return () => window.removeEventListener("pb360:orders-changed", load);
  }, [authHeaders, isAuthenticated, ready]);

  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-2 border-b-2 border-graphite-950 pb-3">
        <div className="min-w-0">
          <p className="eyebrow">Purchase history</p>
          <h2 className="mt-1 font-display text-2xl font-black uppercase text-slate-950 sm:text-3xl">
            Orders & tracking
          </h2>
        </div>
        {orders && (
          <span className="font-mono text-xs font-bold text-graphite-600">
            {orders.length} orders
          </span>
        )}
      </div>
      {orders?.length === 0 ? (
        <div className="mt-6 border-2 border-slate-950 bg-white">
          <EmptyState
            variant="page"
            icon={<ReceiptIcon />}
            title="No purchases on this device"
            description="Completed checkouts will appear here with delivery tracking and support options."
          >
            <Link href="/search" className={buttonClasses()}>
              Shop parts
            </Link>
          </EmptyState>
        </div>
      ) : (
        <div className="mt-5 space-y-4">
          {(orders || []).map((order) => (
            <article
              key={order.id}
              className="border border-stone-300 bg-white"
            >
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-300 bg-canvas-sunk px-4 py-3 sm:px-5">
                <div className="min-w-0">
                  <p className="part-number break-anywhere font-bold text-graphite-950">
                    Order {order.orderNumber || order.id}
                  </p>
                  <p className="mt-0.5 text-xs text-graphite-600">
                    Placed {new Date(order.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <span className="border border-brand-300 bg-brand-50 px-2.5 py-1 text-xs font-black uppercase tracking-wide text-brand-800">
                  {order.paymentStatus.replace(/_/g, " ")}
                </span>
              </header>
              <div className="grid gap-5 p-4 sm:p-5 lg:grid-cols-[1fr_auto]">
                <div>
                  <p className="flex items-center gap-2 text-sm font-bold text-slate-950">
                    <PackageIcon className="h-4 w-4 text-brand-700" />
                    {order.items.reduce(
                      (sum, item) => sum + item.quantity,
                      0,
                    )}{" "}
                    item{order.items.length === 1 ? "" : "s"} across{" "}
                    {order.sellerOrders.length} shipment
                    {order.sellerOrders.length === 1 ? "" : "s"}
                  </p>
                  <ul className="mt-3 space-y-2">
                    {order.items.slice(0, 3).map((item) => (
                      <li
                        key={item.id}
                        className="flex items-center gap-2 text-sm text-slate-600"
                      >
                        <StoreIcon className="h-4 w-4 text-slate-400" />
                        <span className="line-clamp-1">
                          {item.quantity} ×{" "}
                          {item.sellerOffer.canonicalPart?.title ||
                            "Marketplace part"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-t border-stone-200 pt-4 lg:block lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
                  <p className="price text-xl">
                    {formatPrice(order.totalAmount, order.currency)}
                  </p>
                  <Link
                    href={`/account/purchases/${encodeURIComponent(order.id)}`}
                    className="inline-flex min-h-touch items-center gap-2 text-sm font-black uppercase tracking-wide text-brand-700 lg:mt-3"
                  >
                    Order details <ArrowRightIcon className="h-4 w-4" />
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
