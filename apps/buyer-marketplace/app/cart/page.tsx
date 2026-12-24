"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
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
import { cartLineView, groupByShipment } from "@/lib/cart-line";
import { useCurrency } from "@/lib/currency-context";
import { leadTimeText } from "@/lib/format";
import { partHref } from "@/lib/seo";
import { useDestination } from "@/lib/use-destination";
import { useShippingQuote } from "@/lib/use-shipping-quote";

function CartLine({ item }: { item: CartItem }) {
  const { cart, updateQuantity, removeItem, loading } = useCart();
  const { format } = useCurrency();
  const part = item.sellerOffer.canonicalPart;
  const view = cartLineView(item);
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
            <p className="price text-lg">{format(item.sellerOffer.price * item.quantity, item.sellerOffer.currency)}</p>
            {item.quantity > 1 && <p className="text-sm text-graphite-600">{format(item.sellerOffer.price, item.sellerOffer.currency)} each</p>}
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
            label={`Quantity of ${view.name}`}
          />
          <button type="button" onClick={() => void removeItem(item.id)} disabled={loading} className="text-link min-h-touch disabled:opacity-50">
            Remove<span className="sr-only"> {view.name}</span>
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
        <h1 className="page-title">Cart</h1>
        <div className="mt-6">
          {status === "loading" ? (
            <div role="status" aria-label="Opening your cart"><Skeleton className="h-36 w-full rounded-xl" /></div>
          ) : status === "error" ? (
            <EmptyState heading="h2" variant="page" icon={<CartIcon />} title="Your cart didn't open" description="Your parts are still saved. Try again in a moment.">
              <Button onClick={() => void refresh()}>Try again</Button>
            </EmptyState>
          ) : (
            <EmptyState heading="h2" variant="page" icon={<CartIcon />} title="Your cart is empty" description="Find a part by its name or the number on your old one.">
              <Link href="/search" className={buttonClasses()}>Browse parts</Link>
              <Link href="/watchlist" className={buttonClasses({ variant: "outline" })}>Saved parts</Link>
            </EmptyState>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-wide gutter pb-12 pt-4 lg:pb-16 lg:pt-10">
      <h1 className="page-title">Cart</h1>
      <div className="mt-5 grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_23rem] lg:gap-10">
        <div className="space-y-5">
          {groups.map((group) => {
            const delivery = shipment(group.name);
            return (
              <section key={group.name} aria-label={group.name} className="panel">
                {(groups.length > 1 || delivery) && (
                  <header className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-slate-200 px-4 py-3 sm:px-5">
                    <h2 className="text-base font-semibold">{groups.length > 1 ? group.name : "Delivery"}</h2>
                    {delivery && (
                      <p className="text-sm text-graphite-700">
                        {delivery.requiresFreightQuote || delivery.availabilityReason === "SPECIAL_HANDLING_REVIEW"
                          ? "Delivery by quote"
                          : !delivery.available
                            ? `No delivery to ${destination}`
                            : [`Delivery ${format(delivery.amount, quote?.currency)}`, leadTimeText(delivery.leadTime)].filter(Boolean).join(", ")}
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
          {groups.length > 1 && <p className="text-graphite-700">These parts come in {groups.length} separate deliveries.</p>}
        </div>

        <aside aria-labelledby="total" className="panel p-4 sm:p-5 lg:sticky lg:top-36">
          <h2 id="total" className="text-lg font-semibold">Total</h2>
          <div className="mt-1"><ShippingDestinationPicker destination={destination} onDestinationChange={setDestination} /></div>
          <dl className="mt-3 space-y-2" aria-live="polite">
            <div className="flex justify-between gap-4">
              <dt>{itemCount} {itemCount === 1 ? "part" : "parts"}</dt>
              <dd className="price">{format(subtotal, currency)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt>Delivery</dt>
              <dd className={total !== null ? "price" : "text-end text-graphite-700"}>
                {quoting ? "Getting the price…"
                  : total !== null ? format(quote!.shippingTotal ?? 0, quote!.currency)
                  : !destination ? "Choose a country"
                  : needsQuote ? "By quote"
                  : quoteError ? "Shown at checkout" : ""}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 border-t border-slate-200 pt-3 text-lg font-semibold">
              <dt>{total !== null ? "Total" : "Before delivery"}</dt>
              <dd className="price text-xl">{total !== null ? format(total, quote!.currency) : format(subtotal, currency)}</dd>
            </div>
          </dl>
          {needsQuote ? (
            <>
              <p className="mt-3 text-graphite-800">We need to price this delivery ourselves. Ask for a quote before you order.</p>
              <Link href={quoteHref} className={`${buttonClasses({ size: "lg" })} mt-3 w-full`}>
                Get a delivery quote
              </Link>
            </>
          ) : (
            <Button fullWidth size="lg" className="mt-4" onClick={checkout} disabled={loading}>Checkout</Button>
          )}
          <ReturnsPolicyNote className="mt-3" />
        </aside>
      </div>

      <section aria-label="Total and checkout" className="fixed inset-x-0 bottom-0 z-sticky border-t border-slate-300 bg-canvas-raised pb-safe lg:hidden">
        <div className="flex items-center justify-between gap-3 gutter py-2">
          <p className="min-w-0">
            <span className="price block text-lg leading-tight">{total !== null ? format(total, quote!.currency) : format(subtotal, currency)}</span>
            <span className="block text-sm text-graphite-700">{total !== null ? "with delivery" : "before delivery"}</span>
          </p>
          {needsQuote
            ? <Link href={quoteHref} className={`${buttonClasses({ size: "lg" })} shrink-0`}>Get a quote</Link>
            : <Button size="lg" className="min-w-40" onClick={checkout} disabled={loading}>Checkout</Button>}
        </div>
      </section>
    </div>
  );
}
