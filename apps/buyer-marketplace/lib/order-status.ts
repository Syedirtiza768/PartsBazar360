import { numberLocale, translator, type Lang, type MessageKey, type T } from "./i18n";
import type { StoredOrder } from "./order-history";

/** What the buyer needs to know about payment, from the order record alone. */
export function paymentLabel(order: Pick<StoredOrder, "status" | "paymentStatus">, t: T = translator("en")): string {
  if (order.status === "CANCELLED") return t("checkout.statusCancelled");
  if (order.status === "REFUNDED" || order.paymentStatus === "REFUNDED") return t("checkout.statusRefunded");
  if (order.paymentStatus === "CASH_ON_DELIVERY") return t("checkout.statusPayCashOnDelivery");
  if (order.status === "PAID" || order.paymentStatus === "SUCCEEDED") return t("checkout.paid");
  if (order.status === "PAYMENT_FAILED" || order.paymentStatus === "FAILED") return t("checkout.statusPaymentFailed");
  return t("checkout.statusPaymentNotConfirmed");
}

const SHIPMENT: Record<string, MessageKey> = {
  AWAITING_PAYMENT: "checkout.statusWaitingPayment",
  PROCESSING: "checkout.statusBeingPrepared",
  SHIPPED: "checkout.statusOnItsWay",
  DELIVERED: "checkout.statusDelivered",
  CANCELLED: "checkout.statusCancelled",
};

export const shipmentLabel = (status?: string | null, t: T = translator("en")): string | null => {
  const key = status ? SHIPMENT[status] : undefined;
  return key ? t(key) : null;
};

/** One line for a list: delivery news when there is any, otherwise payment. */
export function orderLabel(order: StoredOrder, t: T = translator("en")): string {
  const states = order.sellerOrders.map((shipment) => shipment.status);
  if (order.status === "CANCELLED" || order.status === "REFUNDED" || order.status === "PAYMENT_FAILED") return paymentLabel(order, t);
  if (states.length && states.every((state) => state === "DELIVERED")) return t("checkout.statusDelivered");
  if (states.some((state) => state === "SHIPPED" || state === "DELIVERED")) return t(states.length > 1 ? "checkout.statusPartlyOnItsWay" : "checkout.statusOnItsWay");
  return paymentLabel(order, t);
}

/** The day of an order, in Western digits in both languages. */
export const orderDate = (value: string, lang: Lang = "en"): string =>
  new Date(value).toLocaleDateString(lang === "ar" ? numberLocale(lang) : "en-GB", { day: "numeric", month: "long", year: "numeric" });
