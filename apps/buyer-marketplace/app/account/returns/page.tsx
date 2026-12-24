"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { buttonClasses } from "@repo/ui/button";
import { getStoredOrders, type StoredOrder } from "@/lib/order-history";
import { orderDate, orderLabel } from "@/lib/order-status";

export default function ReturnsPage() {
  const [orders, setOrders] = useState<StoredOrder[] | null>(null);
  useEffect(() => setOrders(getStoredOrders()), []);

  return (
    <>
      <h1 className="page-title">Returns</h1>
      <p className="mt-2 max-w-[60ch] text-graphite-700">
        Ask within 14 days of delivery, and before you send anything back. Not every part can be returned: see the <Link href="/return-policy" className="text-link">returns policy</Link>.
      </p>
      {orders && orders.length > 0 && (
        <section aria-labelledby="which" className="mt-6">
          <h2 id="which" className="text-lg font-semibold">Which order is it?</h2>
          <ul className="panel mt-3 divide-y divide-slate-200">
            {orders.map((order) => (
              <li key={order.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 sm:px-5">
                <span className="min-w-0">
                  <span className="part-number ltr-isolate break-anywhere block font-semibold text-graphite-950">{order.orderNumber || orderDate(order.createdAt)}</span>
                  <span className="block text-sm text-graphite-700">{[order.orderNumber && orderDate(order.createdAt), orderLabel(order)].filter(Boolean).join(", ")}</span>
                </span>
                <Link href={`/support?orderId=${encodeURIComponent(order.id)}&category=RETURNS&subject=${encodeURIComponent(`Return for order ${order.orderNumber || ""}`.trim())}`} className="text-link inline-flex min-h-touch items-center">
                  Return a part
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {orders && (
        <p className="mt-6">
          {orders.length > 0 ? (
            <>Ordered on another device? <Link href="/support?category=RETURNS" className="text-link">Write to us with the order number</Link></>
          ) : (
            <Link href="/support?category=RETURNS" className={buttonClasses()}>Ask for a return</Link>
          )}
        </p>
      )}
    </>
  );
}
