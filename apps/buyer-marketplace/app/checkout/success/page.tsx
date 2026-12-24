"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { Button, buttonClasses } from "@repo/ui/button";
import { Checkbox, Input } from "@repo/ui/field";
import { CheckCircleIcon } from "@repo/ui/icons";
import { CopyNumber } from "@/components/CopyNumber";
import { formatPrice } from "@/lib/format";
import {
  getStoredOrder,
  orderMoneyBreakdown,
  type StoredOrder,
} from "@/lib/order-history";
import {
  loadCheckoutAccountStatus,
  loadCheckoutToken,
  trackCheckoutEvent,
} from "@/lib/checkout-session";
import { useAuth } from "@/lib/auth-context";
import { API_BASE_URL } from "@/lib/api";
import { trackAdvertising, type AdvertisingEvent } from "@/lib/advertising";
import {
  pushPurchaseOnce,
  type PurchaseEcommercePayload,
} from "@/lib/ecommerce-tracking";

function SuccessContent() {
  const params = useSearchParams();
  const orderId = params.get("orderId");
  const providerParam = params.get("provider");
  const isCod = providerParam === "cod";
  const provider = providerParam === "tamara" ? "Tamara" : "Stripe";
  const checkoutSessionId = params.get("checkoutSessionId");
  const [order, setOrder] = useState<StoredOrder | null>(null);
  const [accountStatus, setAccountStatus] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [accountSubmitting, setAccountSubmitting] = useState(false);
  const [accountMessage, setAccountMessage] = useState<string | null>(null);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [paymentState, setPaymentState] = useState<
    "checking" | "slow" | "paid" | "failed"
  >("checking");
  const [round, setRound] = useState(0);
  const { authHeaders, createCheckoutAccount } = useAuth();

  useEffect(() => {
    const stored = orderId ? getStoredOrder(orderId) : null;
    setOrder(stored);
    if (stored?.status === "PAID") setPaymentState("paid");
    if (stored?.status === "PAYMENT_FAILED") setPaymentState("failed");
    if (checkoutSessionId) {
      const status = loadCheckoutAccountStatus(checkoutSessionId);
      setAccountStatus(status);
    }
  }, [checkoutSessionId, orderId]);

  useEffect(() => {
    if (!orderId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    setPaymentState((state) => (state === "slow" ? "checking" : state));

    const checkPayment = async () => {
      attempts += 1;
      try {
        const checkoutToken = checkoutSessionId
          ? loadCheckoutToken(checkoutSessionId)
          : null;
        const response = await fetch(
          `${API_BASE_URL}/checkout/orders/${encodeURIComponent(orderId)}`,
          {
            headers: {
              ...authHeaders(),
              ...(checkoutSessionId
                ? { "X-Checkout-Session": checkoutSessionId }
                : {}),
              ...(checkoutToken ? { "X-Checkout-Token": checkoutToken } : {}),
            },
            cache: "no-store",
          },
        );
        if (response.ok) {
          const current = (await response.json()) as {
            status?: string;
            orderNumber?: string | null;
            ecommerce?: PurchaseEcommercePayload | null;
            advertising?: AdvertisingEvent;
          };
          if (cancelled) return;
          setOrder((previous) =>
            previous
              ? {
                  ...previous,
                  orderNumber: current.orderNumber || previous.orderNumber,
                  status: current.status || previous.status,
                }
              : previous,
          );
          // A cash on delivery order is confirmed without being paid; the
          // API only returns a purchase payload once it is confirmed.
          if (current.status === "PAID" || (isCod && current.ecommerce)) {
            setPaymentState("paid");
            if (current.advertising)
              trackAdvertising(current.advertising, { once: true });
            if (current.ecommerce) {
              pushPurchaseOnce(current.ecommerce);
              return;
            }
          }
          if (current.status === "PAYMENT_FAILED") {
            setPaymentState("failed");
            return;
          }
        }
      } catch {
        // A transient status read must not replace the successful provider UI.
      }
      if (!cancelled && attempts < 15) {
        timer = setTimeout(() => void checkPayment(), 2000);
      } else if (!cancelled) {
        // Say so, rather than leaving "confirming" on screen for ever.
        setPaymentState((state) => (state === "checking" ? "slow" : state));
      }
    };

    void checkPayment();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [authHeaders, checkoutSessionId, isCod, orderId, round]);

  useEffect(() => {
    if (
      paymentState === "paid" &&
      accountStatus === "eligible" &&
      checkoutSessionId
    ) {
      void trackCheckoutEvent("account_creation_shown", checkoutSessionId);
    }
  }, [accountStatus, checkoutSessionId, paymentState]);

  const createAccount = async (event: FormEvent) => {
    event.preventDefault();
    if (!checkoutSessionId) return;
    const token = loadCheckoutToken(checkoutSessionId);
    if (!token) {
      setAccountError(
        "This page has been open too long to create an account here. Your order is safe.",
      );
      return;
    }
    setAccountSubmitting(true);
    setAccountError(null);
    try {
      const user = await createCheckoutAccount(
        checkoutSessionId,
        token,
        password,
      );
      setAccountStatus("created");
      setAccountMessage(
        user
          ? "Your account is ready, and you're signed in."
          : "This order is in your account already.",
      );
    } catch (error) {
      setAccountError(
        error instanceof Error ? error.message : "Account creation failed.",
      );
    } finally {
      setAccountSubmitting(false);
    }
  };

  const breakdown = order ? orderMoneyBreakdown(order) : null;
  const total = order ? formatPrice(order.totalAmount, order.currency) : null;
  const number = params.get("displayOrderNumber") || order?.orderNumber || null;

  // The address of this page is not proof of payment: only the order record is.
  const copy = !orderId
    ? { title: "We can't see an order here", text: "Open the link from your confirmation message, or look in your orders." }
    : paymentState === "paid"
      ? isCod
        ? { title: "Order confirmed", text: `Pay ${total ?? "the total"} in cash when it arrives. We call or message you before delivery.` }
        : { title: "Order confirmed", text: `Your payment went through${total ? `: ${total}` : ""}. We'll message you when it ships.` }
      : paymentState === "failed"
        ? { title: isCod ? "The order didn't go through" : "The payment didn't go through", text: "Nothing is ordered yet. Your cart and address are still saved." }
        : paymentState === "slow"
          ? { title: "Not confirmed yet", text: isCod ? "This is taking longer than usual. Please don't order again. Check once more, or ask us." : `${provider} hasn't confirmed the payment yet. Please don't pay again. Check once more, or ask us.` }
          : { title: isCod ? "Confirming your order…" : "Confirming your payment…", text: "This usually takes a few seconds." };

  return (
    <div className="mx-auto max-w-2xl gutter pb-16 pt-8 lg:pt-14">
      <div role="status">
        <h1 className="page-title flex items-center gap-3">
          {orderId && paymentState === "paid" && <CheckCircleIcon className="h-9 w-9 shrink-0 text-emerald-700" />}
          {copy.title}
        </h1>
        <p className="mt-2 text-lg text-graphite-800">{copy.text}</p>
      </div>

      {number && (
        <dl className="panel mt-6 divide-y divide-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-x-4 px-4 py-3 sm:px-5">
            <dt>Order number</dt>
            <dd><CopyNumber value={number} className="font-semibold" /></dd>
          </div>
          {breakdown && order && (
            <>
              <div className="flex justify-between gap-4 px-4 py-3 sm:px-5"><dt>Parts</dt><dd className="price">{formatPrice(breakdown.itemsSubtotal, order.currency)}</dd></div>
              <div className="flex justify-between gap-4 px-4 py-3 sm:px-5"><dt>Delivery</dt><dd className="price">{formatPrice(breakdown.shippingTotal, order.currency)}</dd></div>
              <div className="flex justify-between gap-4 px-4 py-3 text-lg font-semibold sm:px-5">
                <dt>{isCod ? "To pay in cash" : paymentState === "paid" ? "Paid" : "Order total"}</dt>
                <dd className="price">{total}</dd>
              </div>
            </>
          )}
        </dl>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
        {!orderId ? (
          <Link href="/account/purchases" className={buttonClasses({ size: "lg" })}>Your orders</Link>
        ) : paymentState === "failed" ? (
          <Link href="/checkout" className={buttonClasses({ size: "lg" })}>Try again</Link>
        ) : paymentState === "slow" ? (
          <Button size="lg" onClick={() => setRound((value) => value + 1)}>Check again</Button>
        ) : (
          <Link href={`/account/purchases/${encodeURIComponent(orderId)}`} className={buttonClasses({ size: "lg" })}>See your order</Link>
        )}
        <Link href={paymentState === "paid" ? "/search" : "/support?category=PAYMENT"} className="text-link inline-flex min-h-touch items-center">
          {paymentState === "paid" ? "Find another part" : "Ask us"}
        </Link>
      </div>

      {paymentState === "paid" && accountStatus === "eligible" && !accountMessage && (
        <section aria-labelledby="account" className="mt-10 border-t border-slate-300 pt-6">
          <h2 id="account" className="section-title">Keep this order in an account</h2>
          <p className="mt-1 text-graphite-700">Choose a password to see your orders on any device. It&apos;s optional.</p>
          <form onSubmit={createAccount} className="mt-4 max-w-md space-y-4">
            <Input
              label="Password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              minLength={8}
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              hint="At least 8 characters"
              error={accountError ?? undefined}
            />
            <Checkbox label="Show password" checked={showPassword} onChange={(event) => setShowPassword(event.target.checked)} />
            <div className="flex flex-wrap items-center gap-x-6">
              <Button type="submit" loading={accountSubmitting}>Create account</Button>
              <button
                type="button"
                onClick={() => {
                  setAccountStatus("skipped");
                  void trackCheckoutEvent("account_creation_skipped", checkoutSessionId ?? undefined);
                }}
                className="text-link min-h-touch"
              >
                No thanks
              </button>
            </div>
          </form>
        </section>
      )}
      {(accountMessage || (paymentState === "paid" && accountStatus === "existing")) && (
        <p role="status" className="mt-8 font-medium text-emerald-800">{accountMessage ?? "This order is in your account. Sign in to see it."}</p>
      )}
    </div>
  );
}

export default function CheckoutSuccessPage() {
  return (
    <Suspense fallback={<p className="gutter py-16">Opening your order…</p>}>
      <SuccessContent />
    </Suspense>
  );
}
