"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { buttonClasses } from "@repo/ui/button";
import { useT } from "@/lib/i18n/client";

function CancelContent() {
  const params = useSearchParams();
  const t = useT();
  const displayOrderNumber = params.get("displayOrderNumber");
  const provider = params.get("provider") === "tamara" ? "Tamara" : "Stripe";
  const failed = params.get("reason") === "failed";

  return (
    <div className="mx-auto max-w-2xl gutter pb-16 pt-8 lg:pt-14">
      <h1 className="page-title">{failed ? t("checkout.paymentFailedTitle") : t("checkout.cancelNotPaid")}</h1>
      <p className="mt-2 text-lg text-graphite-800">
        {failed ? t("checkout.cancelFailedText", { provider }) : t("checkout.cancelLeftText", { provider })}
      </p>
      {displayOrderNumber && <p className="mt-3">{t("checkout.orderNumber")} <span className="part-number ltr-isolate break-anywhere font-semibold">{displayOrderNumber}</span></p>}
      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
        <Link href="/checkout" className={buttonClasses({ size: "lg" })}>{t("checkout.cancelBackToCheckout")}</Link>
        <Link href="/support?category=PAYMENT" className="text-link inline-flex min-h-touch items-center">{t("checkout.askUs")}</Link>
      </div>
    </div>
  );
}

export default function CheckoutCancelPage() {
  const t = useT();
  return (
    <Suspense
      fallback={
        <p className="gutter py-16">{t("checkout.cancelOpening")}</p>
      }
    >
      <CancelContent />
    </Suspense>
  );
}
