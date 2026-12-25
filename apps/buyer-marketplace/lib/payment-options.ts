"use client";

import { useEffect, useState } from "react";
import { API_BASE_URL } from "@/lib/api";
import { translator, type T } from "@/lib/i18n";
import { tamaraMarket } from "@/lib/tamara";

export type PaymentProvider = "stripe" | "tamara" | "cod";

export type CashOnDeliveryOptions = {
  enabled: boolean;
  maxOrderAed: number;
  currency: "AED";
  countries: string[];
};

const COD_OFF: CashOnDeliveryOptions = {
  enabled: false,
  maxOrderAed: 0,
  currency: "AED",
  countries: [],
};

export function isPaymentProvider(value: unknown): value is PaymentProvider {
  return value === "stripe" || value === "tamara" || value === "cod";
}

/** Payment status as buyers read it: an unpaid COD order is "cash on delivery", not "pending". */
export function buyerPaymentStatus(
  payment: { status?: string; provider?: string } | null | undefined,
  fallback = "PENDING",
): string {
  if (payment?.provider === "cod" && payment.status === "PENDING") {
    return "CASH_ON_DELIVERY";
  }
  return payment?.status || fallback;
}

/** Same UAE test the API applies; Tamara's market table already knows it. */
export function isUaeCountry(country: string): boolean {
  return tamaraMarket(country)?.countryCode === "AE";
}

/**
 * Why cash on delivery can't be offered, or null when it can. `totalAed` is
 * the payable total in AED, or null while it is still being quoted.
 */
export function codUnavailableReason(
  options: CashOnDeliveryOptions,
  country: string,
  totalAed: number | null,
  t: T = translator("en"),
): string | null {
  if (!options.enabled) return t("checkout.codNotAvailable");
  if (!isUaeCountry(country)) {
    return t("checkout.codUaeOnly");
  }
  if (totalAed != null && totalAed > options.maxOrderAed) {
    return t("checkout.codOrderLimit", { amount: options.maxOrderAed.toLocaleString("en-US") });
  }
  return null;
}

/** Stripe and Tamara are names, and read the same in both languages. */
export function providerLabel(provider: PaymentProvider, t: T = translator("en")): string {
  if (provider === "tamara") return "Tamara";
  if (provider === "cod") return t("checkout.payCod");
  return "Stripe";
}

let cached: Promise<CashOnDeliveryOptions> | null = null;

/** Reads the runtime COD switch from the API once per page load. Fails closed. */
export function useCashOnDeliveryOptions(): CashOnDeliveryOptions {
  const [options, setOptions] = useState<CashOnDeliveryOptions>(COD_OFF);
  useEffect(() => {
    let active = true;
    cached ??= fetch(`${API_BASE_URL}/checkout/payment-options`, {
      cache: "no-store",
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((body) => {
        const cod = body?.cashOnDelivery;
        return cod && typeof cod.enabled === "boolean"
          ? {
              enabled: cod.enabled,
              maxOrderAed: Number(cod.maxOrderAed) || 0,
              currency: "AED" as const,
              countries: Array.isArray(cod.countries) ? cod.countries : [],
            }
          : COD_OFF;
      })
      .catch(() => {
        cached = null;
        return COD_OFF;
      });
    void cached.then((value) => {
      if (active) setOptions(value);
    });
    return () => {
      active = false;
    };
  }, []);
  return options;
}
