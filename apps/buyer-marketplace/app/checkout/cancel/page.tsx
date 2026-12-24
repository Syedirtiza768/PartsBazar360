"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { buttonClasses } from "@repo/ui/button";

function CancelContent() {
  const params = useSearchParams();
  const displayOrderNumber = params.get("displayOrderNumber");
  const provider = params.get("provider") === "tamara" ? "Tamara" : "Stripe";
  const failed = params.get("reason") === "failed";

  return (
    <div className="mx-auto max-w-2xl gutter pb-16 pt-8 lg:pt-14">
      <h1 className="page-title">{failed ? "The payment didn't go through" : "You haven't paid yet"}</h1>
      <p className="mt-2 text-lg text-graphite-800">
        {failed ? `${provider} couldn't take the payment.` : `You left ${provider} before paying.`} Your cart and address are still saved.
      </p>
      {displayOrderNumber && <p className="mt-3">Order number <span className="part-number ltr-isolate break-anywhere font-semibold">{displayOrderNumber}</span></p>}
      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
        <Link href="/checkout" className={buttonClasses({ size: "lg" })}>Back to checkout</Link>
        <Link href="/support?category=PAYMENT" className="text-link inline-flex min-h-touch items-center">Ask us</Link>
      </div>
    </div>
  );
}

export default function CheckoutCancelPage() {
  return (
    <Suspense
      fallback={
        <p className="gutter py-16">Opening…</p>
      }
    >
      <CancelContent />
    </Suspense>
  );
}
