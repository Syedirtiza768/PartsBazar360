"use client";

import { ltr, withNodes } from "@/lib/i18n/rich";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode } from "react";
import { Button, buttonClasses } from "@repo/ui/button";
import { EmptyState } from "@repo/ui/empty-state";
import { CartIcon } from "@repo/ui/icons";
import { Skeleton } from "@repo/ui/skeleton";
import { CartLineFitment } from "@/components/CartLineFitment";
import { CopyNumber } from "@/components/CopyNumber";
import { PartImage } from "@/components/PartImage";
import { QuantityStepper } from "@/components/QuantityStepper";
import { ReturnsPolicyNote } from "@/components/ReturnsPolicyNote";
import { ShippingDestinationPicker } from "@/components/ShippingDestinationPicker";
import { useAuth } from "@/lib/auth-context";
import { useCart, type CartItem } from "@/lib/cart-context";
import { cartLineView, groupByShipment, shipmentName } from "@/lib/cart-line";
import { useCurrency } from "@/lib/currency-context";
import { leadTimeText } from "@/lib/format";
import type { T } from "@/lib/i18n";
import { useT } from "@/lib/i18n/client";
import { partHref } from "@/lib/seo";
import { useDestination } from "@/lib/use-destination";
import { useShippingQuote } from "@/lib/use-shipping-quote";

/** "Delivery AED 25.00, 2 to 4 business days": the price, and how long it takes when the courier says. */
function deliveryLine(t: T, amount: string, leadTime: string | null): ReactNode {
  return leadTime
    ? withNodes(t("checkout.deliveryAmountLeadTime"), { amount: ltr(amount), leadTime: <bdi>{leadTime}</bdi> })
    : withNodes(t("checkout.deliveryAmount"), { amount: ltr(amount) });
}

function CartLine({ item }: { item: CartItem }) {
  const { cart, updateQuantity, removeItem, loading } = useCart();
  const { format } = useCurrency();
  const t = useT();
  const part = item.sellerOffer.canonicalPart;
  const view = cartLineView(item, t);
  const href = part ? partHref(part) : "/search";

  return (
    <li className="grid grid-cols-[5rem_minmax(0,1fr)] gap-x-4 p-4 sm:grid-cols-[7rem_minmax(0,1fr)] sm:p-5">
      <Link href={href} tabIndex={-1} aria-hidden="true" className="relative h-20 w-20 overflow-hidden rounded-lg border border-slate-200 bg-white sm:h-28 sm:w-28">
        <PartImage src={part?.imageUrls?.[0]} alt="" className="object-contain p-1.5" />
      </Link>
      <div className="min-w-0">
        <div className="sm:flex sm:items-start sm:justify-between sm:gap-6">
          <div className="min-w-0">
            <h3 className="font-semibold leading-snug">
              <Link href={href} className="break-words hover:text-brand-700" dir="auto">{view.name}</Link>
            </h3>
            {view.number && <CopyNumber value={view.number} className="mt-0.5 text-sm" />}
            {view.summary && <p className="mt-0.5 text-sm text-graphite-700">{view.summary}</p>}
          </div>
          <div className="mt-2 shrink-0 sm:mt-0 sm:text-end">
            <p className="price text-lg">{ltr(format(item.sellerOffer.price * item.quantity, item.sellerOffer.currency))}</p>
            {item.quantity > 1 && <p className="text-sm text-graphite-600">{withNodes(t("checkout.cartPriceEach"), { amount: ltr(format(item.sellerOffer.price, item.sellerOffer.currency)) })}</p>}
          </div>
        </div>
        <div className="mt-2">
          <CartLineFitment cartId={cart.id ?? undefined} itemId={item.id} partId={part?.id} intendedVehicleConfigId={item.intendedVehicleConfigId} />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-5">
          <QuantityStepper
            quantity={item.quantity}
            disabled={loading}
            onChange={(next) => { if (next >= 1) void updateQuantity(item.id, next); }}
            label={t("checkout.cartQuantityOf", { name: view.name })}
          />
          <button type="button" onClick={() => void removeItem(item.id)} disabled={loading} className="text-link min-h-touch disabled:opacity-50">
            {t("common.remove")}<span className="sr-only"> {view.name}</span>
          </button>
        </div>
      </div>
    </li>
  );
}

export default function CartPage() {
  const { cart, subtotal, itemCount, loading, status, refresh } = useCart();
  const { format, currency: displayCurrency } = useCurrency();
  const { authHeaders } = useAuth();
  const { destination, ready: destinationReady, setDestination } = useDestination();
  const router = useRouter();
  const t = useT();
  const items = cart.items;
  const groups = groupByShipment(items);
  const currency = items.find((item) => item.sellerOffer.currency)?.sellerOffer.currency ?? null;

  const { quote, loading: quoting, error: quoteError } = useShippingQuote({
    cartId: cart.id,
    country: destination,
    currency: displayCurrency,
    enabled: destinationReady && items.length > 0,
    authHeaders,
  });
  const shipment = (name: string) => quote?.sellerQuotes.find((entry) => entry.shipmentLabel === name);
  const total = quote?.available && quote.totalAmount != null ? quote.totalAmount : null;
  const needsQuote = Boolean(quote && !quote.available);
  const checkout = () => router.push("/checkout");
  const quoteHref = `/support?category=FREIGHT_QUOTE&subject=${encodeURIComponent("Delivery quote for my cart")}`;

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-wide gutter pb-16 pt-6 lg:pt-10">
        <h1 className="page-title">{t("common.cart")}</h1>
        <div className="mt-6">
          {status === "loading" ? (
            <div role="status" aria-label={t("checkout.cartOpening")}><Skeleton className="h-36 w-full rounded-xl" /></div>
          ) : status === "error" ? (
            <EmptyState heading="h2" variant="page" icon={<CartIcon />} title={t("checkout.cartDidNotOpen")} description={t("checkout.partsStillSaved")}>
              <Button onClick={() => void refresh()}>{t("common.tryAgain")}</Button>
            </EmptyState>
          ) : (
            <EmptyState heading="h2" variant="page" icon={<CartIcon />} title={t("checkout.cartEmpty")} description={t("checkout.cartEmptyHint")}>
              <Link href="/search" className={buttonClasses()}>{t("checkout.browseParts")}</Link>
              <Link href="/watchlist" className={buttonClasses({ variant: "outline" })}>{t("checkout.savedParts")}</Link>
            </EmptyState>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-wide gutter pb-12 pt-4 lg:pb-16 lg:pt-10">
      <h1 className="page-title">{t("common.cart")}</h1>
      <div className="mt-5 grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_23rem] lg:gap-10">
        <div className="space-y-5">
          {groups.map((group) => {
            const delivery = shipment(group.name);
            return (
              <section key={group.name} aria-label={shipmentName(group.name, t)} className="panel">
                {(groups.length > 1 || delivery) && (
                  <header className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-slate-200 px-4 py-3 sm:px-5">
                    <h2 className="text-base font-semibold">{groups.length > 1 ? shipmentName(group.name, t) : t("common.delivery")}</h2>
                    {delivery && (
                      <p className="text-sm text-graphite-700">
                        {delivery.requiresFreightQuote || delivery.availabilityReason === "SPECIAL_HANDLING_REVIEW"
                          ? t("checkout.deliveryByQuote")
                          : !delivery.available
                            ? t("checkout.cartNoDeliveryTo", { country: destination })
                            : deliveryLine(t, format(delivery.amount, quote?.currency), leadTimeText(delivery.leadTime, t))}
                      </p>
                    )}
                  </header>
                )}
                <ul className="divide-y divide-slate-200">
                  {group.items.map((item) => <CartLine key={item.id} item={item} />)}
                </ul>
              </section>
            );
          })}
          {groups.length > 1 && <p className="text-graphite-700">{t("checkout.cartSeparateDeliveries", { n: groups.length })}</p>}
        </div>

        <aside aria-labelledby="total" className="panel p-4 sm:p-5 lg:sticky lg:top-36">
          <h2 id="total" className="text-lg font-semibold">{t("common.total")}</h2>
          <div className="mt-1"><ShippingDestinationPicker destination={destination} onDestinationChange={setDestination} /></div>
          <dl className="mt-3 space-y-2" aria-live="polite">
            <div className="flex justify-between gap-4">
              <dt>{t(itemCount === 1 ? "checkout.partsCountOne" : "checkout.partsCountMany", { n: itemCount })}</dt>
              <dd className="price">{ltr(format(subtotal, currency))}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt>{t("common.delivery")}</dt>
              <dd className={total !== null ? "price" : "text-end text-graphite-700"}>
                {quoting ? t("checkout.gettingPrice")
                  : total !== null ? ltr(format(quote!.shippingTotal ?? 0, quote!.currency))
                  : !destination ? t("checkout.chooseCountry")
                  : needsQuote ? t("checkout.byQuote")
                  : quoteError ? t("checkout.cartShownAtCheckout") : ""}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 border-t border-slate-200 pt-3 text-lg font-semibold">
              <dt>{total !== null ? t("common.total") : t("checkout.cartBeforeDelivery")}</dt>
              <dd className="price text-xl">{ltr(total !== null ? format(total, quote!.currency) : format(subtotal, currency))}</dd>
            </div>
          </dl>
          {needsQuote ? (
            <>
              <p className="mt-3 text-graphite-800">{t("checkout.cartNeedsQuote")}</p>
              <Link href={quoteHref} className={`${buttonClasses({ size: "lg" })} mt-3 w-full`}>
                {t("checkout.getDeliveryQuote")}
              </Link>
            </>
          ) : (
            <Button fullWidth size="lg" className="mt-4" onClick={checkout} disabled={loading}>{t("checkout.checkout")}</Button>
          )}
          <ReturnsPolicyNote className="mt-3" />
        </aside>
      </div>

      <section aria-label={t("checkout.cartTotalAndCheckout")} className="fixed inset-x-0 bottom-0 z-sticky border-t border-slate-300 bg-canvas-raised pb-safe lg:hidden">
        <div className="flex items-center justify-between gap-3 gutter py-2">
          <p className="min-w-0">
            <span className="price block text-lg leading-tight">{ltr(total !== null ? format(total, quote!.currency) : format(subtotal, currency))}</span>
            <span className="block text-sm text-graphite-700">{total !== null ? t("checkout.cartWithDelivery") : t("checkout.cartBeforeDeliveryNote")}</span>
          </p>
          {needsQuote
            ? <Link href={quoteHref} className={`${buttonClasses({ size: "lg" })} shrink-0`}>{t("checkout.cartGetQuote")}</Link>
            : <Button size="lg" className="min-w-40" onClick={checkout} disabled={loading}>{t("checkout.checkout")}</Button>}
        </div>
      </section>
    </div>
  );
}
