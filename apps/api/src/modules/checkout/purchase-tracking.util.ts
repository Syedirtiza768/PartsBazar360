import { roundMoney } from './currency.util';
import type { Conversion } from '../advertising/advertising-payload';

type PurchaseTrackingOrder = {
  id: string;
  orderNumber?: string | null;
  status: string;
  totalAmount: number;
  discountAmount?: number | null;
  currency: string;
  paymentIntent?: {
    status?: string | null;
    provider?: string | null;
  } | null;
  sellerOrders: Array<{
    shippingTotal: number;
    items: Array<{
      sellerOfferId: string;
      quantity: number;
      unitPrice: number;
      sellerOffer?: {
        sellerTitle?: string | null;
        canonicalPart?: {
          id?: string | null;
          title?: string | null;
        } | null;
      } | null;
    }>;
  }>;
};

export type PurchaseTrackingPayload = {
  transaction_id: string;
  value: number;
  currency: string;
  tax: number;
  shipping: number;
  items: Array<{
    item_id: string;
    item_name: string;
    price: number;
    quantity: number;
  }>;
};

/**
 * Build the browser-safe purchase payload from the immutable order snapshot.
 * Returning null is intentional until both our order and payment records have
 * independently reached their successful states. A cash on delivery order
 * counts once it is confirmed: the buyer has committed, and the payment can
 * only be collected later by the courier.
 */
export function isPurchaseConfirmed(order: {
  status: string;
  paymentIntent?: { status?: string | null; provider?: string | null } | null;
}): boolean {
  if (order.status === 'PAID' && order.paymentIntent?.status === 'SUCCEEDED') {
    return true;
  }
  return (
    order.paymentIntent?.provider === 'cod' &&
    (order.status === 'PENDING_PAYMENT' || order.status === 'PAID') &&
    (order.paymentIntent.status === 'PENDING' ||
      order.paymentIntent.status === 'SUCCEEDED')
  );
}

/**
 * Browser-safe purchase payload for a confirmed order (see isPurchaseConfirmed).
 */
export function buildPurchaseTrackingPayload(
  order: PurchaseTrackingOrder,
): PurchaseTrackingPayload | null {
  if (!isPurchaseConfirmed(order)) {
    return null;
  }

  const items = order.sellerOrders.flatMap((sellerOrder) =>
    sellerOrder.items.map((item) => {
      const itemId =
        item.sellerOffer?.canonicalPart?.id?.trim() || 'marketplace-part';
      const itemName =
        item.sellerOffer?.canonicalPart?.title?.trim() || 'Marketplace part';

      return {
        item_id: itemId,
        item_name: itemName,
        price: roundMoney(Number(item.unitPrice)),
        quantity: Number(item.quantity),
      };
    }),
  );

  if (items.length === 0) return null;

  const itemSubtotal = roundMoney(
    items.reduce((sum, item) => sum + item.price * item.quantity, 0),
  );
  const shipping = roundMoney(
    order.sellerOrders.reduce(
      (sum, sellerOrder) => sum + Number(sellerOrder.shippingTotal || 0),
      0,
    ),
  );
  const discount = roundMoney(Math.max(0, Number(order.discountAmount || 0)));
  const value = roundMoney(Number(order.totalAmount));
  // Tax is not a separate column today. Derive it from the charged total so
  // the payload stays correct if tax is introduced into order totals later.
  const inferredTax = roundMoney(value - (itemSubtotal - discount + shipping));
  const tax = inferredTax > 0 ? inferredTax : 0;

  return {
    transaction_id: order.orderNumber?.trim() || order.id,
    value,
    currency: order.currency.trim().toUpperCase(),
    tax,
    shipping,
    items,
  };
}

export function buildPurchaseConversion(
  order: PurchaseTrackingOrder,
): Conversion | undefined {
  const payload = buildPurchaseTrackingPayload(order);
  if (!payload) return;
  const items = order.sellerOrders.flatMap((sellerOrder) =>
    sellerOrder.items.map((item) => ({
      partId: item.sellerOffer?.canonicalPart?.id?.trim() || undefined,
      offerId: item.sellerOfferId,
      name: item.sellerOffer?.canonicalPart?.title?.trim() || undefined,
      quantity: item.quantity,
      price: roundMoney(Number(item.unitPrice)),
    })),
  );
  return {
    name: 'Purchase',
    id: 'order_' + order.id,
    value: payload.value,
    currency: payload.currency,
    items,
  };
}
