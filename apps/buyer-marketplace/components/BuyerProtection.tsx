"use client";

import Link from "next/link";
import { cn } from "@repo/ui/cn";
import { useCashOnDeliveryOptions, isUaeCountry } from "@/lib/payment-options";
import { fitCheckMessage, warrantyText } from "@/lib/protection";
import { tamaraMarket } from "@/lib/tamara";
import { whatsappHref } from "@/lib/whatsapp";
import { RETURNS_SENTENCE } from "./ReturnsPolicyNote";

/**
 * What a buyer can rely on, beside the buttons: a person checks the fit,
 * the returns policy, any warranty the business has set, and how to pay.
 * Every line states something true today; a line with nothing to say is left
 * out.
 */
export function BuyerProtection({ name, number, isUsed, destination, className }: {
  name: string;
  number?: string | null;
  isUsed: boolean;
  destination: string;
  className?: string;
}) {
  const cod = useCashOnDeliveryOptions();
  const warranty = warrantyText(isUsed);
  const payment = [
    "card",
    tamaraMarket(destination) ? "Tamara instalments" : null,
    cod.enabled && isUaeCountry(destination) ? "cash on delivery" : null,
  ].filter(Boolean);

  return (
    <ul aria-label="Before you buy" className={cn("space-y-2 text-sm text-graphite-800", className)}>
      <li>
        <strong className="font-semibold text-graphite-950">We check the fit for you.</strong>{" "}
        <a
          href={whatsappHref(fitCheckMessage(name, number))}
          target="_blank"
          rel="noopener noreferrer"
          data-pb-ad="whatsapp"
          className="text-link"
        >
          Send your chassis number on WhatsApp
        </a>{" "}
        before you order.
      </li>
      <li>
        <strong className="font-semibold text-graphite-950">Returns.</strong>{" "}
        {RETURNS_SENTENCE}{" "}
        <Link href="/return-policy" className="text-link">Returns policy</Link>
      </li>
      {warranty && (
        <li><strong className="font-semibold text-graphite-950">Warranty.</strong> {warranty}</li>
      )}
      <li>
        <strong className="font-semibold text-graphite-950">Pay by</strong>{" "}
        {payment.length > 1 ? `${payment.slice(0, -1).join(", ")} or ${payment[payment.length - 1]}` : payment[0]}.
      </li>
    </ul>
  );
}
