"use client";

import Link from "next/link";
import { cn } from "@repo/ui/cn";
import { useT } from "@/lib/i18n/client";
import { useCashOnDeliveryOptions, isUaeCountry } from "@/lib/payment-options";
import { fitCheckMessage, warrantyText } from "@/lib/protection";
import { tamaraMarket } from "@/lib/tamara";
import { whatsappHref } from "@/lib/whatsapp";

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
  const t = useT();
  const cod = useCashOnDeliveryOptions();
  const warranty = warrantyText(isUsed);
  const payment = [
    t("part.payCard"),
    tamaraMarket(destination) ? t("part.payTamara") : null,
    cod.enabled && isUaeCountry(destination) ? t("part.payCod") : null,
  ].filter(Boolean);

  return (
    <ul aria-label={t("part.beforeYouBuy")} className={cn("space-y-2 text-sm text-graphite-800", className)}>
      <li>
        <strong className="font-semibold text-graphite-950">{t("part.weCheckFit")}</strong>{" "}
        <a
          href={whatsappHref(fitCheckMessage(name, number, t))}
          target="_blank"
          rel="noopener noreferrer"
          data-pb-ad="whatsapp"
          className="text-link"
        >
          {t("part.sendChassisWhatsApp")}
        </a>{" "}
        {t("part.beforeYouOrder")}
      </li>
      <li>
        <strong className="font-semibold text-graphite-950">{t("part.returnsStrong")}</strong>{" "}
        {t("part.returnsSentence")}{" "}
        <Link href="/return-policy" className="text-link">{t("part.returnsPolicy")}</Link>
      </li>
      {warranty && (
        <li><strong className="font-semibold text-graphite-950">{t("part.warrantyStrong")}</strong> {warranty}</li>
      )}
      <li>
        <strong className="font-semibold text-graphite-950">{t("part.payBy")}</strong>{" "}
        {payment.length > 1 ? `${payment.slice(0, -1).join(t("part.joinComma"))}${t("part.joinOr")}${payment[payment.length - 1]}` : payment[0]}.
      </li>
    </ul>
  );
}
