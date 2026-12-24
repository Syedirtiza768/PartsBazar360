import type { StoredOrder } from "./order-history";

/** What the buyer needs to know about payment, from the order record alone. */
export function paymentLabel(order: Pick<StoredOrder, "status" | "paymentStatus">): string {
  if (order.status === "CANCELLED") return "Cancelled";
  if (order.status === "REFUNDED" || order.paymentStatus === "REFUNDED") return "Refunded";
  if (order.paymentStatus === "CASH_ON_DELIVERY") return "Pay in cash on delivery";
  if (order.status === "PAID" || order.paymentStatus === "SUCCEEDED") return "Paid";
  if (order.status === "PAYMENT_FAILED" || order.paymentStatus === "FAILED") return "Payment didn't go through";
  return "Payment not confirmed";
}

const SHIPMENT: Record<string, string> = {
  AWAITING_PAYMENT: "Waiting for payment",
  PROCESSING: "Being prepared",
  SHIPPED: "On its way",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

export const shipmentLabel = (status?: string | null): string | null => (status ? SHIPMENT[status] ?? null : null);

/** One line for a list: delivery news when there is any, otherwise payment. */
export function orderLabel(order: StoredOrder): string {
  const states = order.sellerOrders.map((shipment) => shipment.status);
  if (order.status === "CANCELLED" || order.status === "REFUNDED" || order.status === "PAYMENT_FAILED") return paymentLabel(order);
  if (states.length && states.every((state) => state === "DELIVERED")) return "Delivered";
  if (states.some((state) => state === "SHIPPED" || state === "DELIVERED")) return states.length > 1 ? "Partly on its way" : "On its way";
  return paymentLabel(order);
}

export const orderDate = (value: string): string =>
  new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
