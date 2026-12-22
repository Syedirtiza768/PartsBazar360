/**
 * Builds the `POST /partsbazar/orders` body from one seller order, for
 * SalvageOS or for Omni Core, which serves the same API.
 * Pure, so it can be tested without a database.
 */

/**
 * Which system receives orders. `omnicore` also gets cash-on-delivery orders,
 * and orders with missing fields: Omni Core ends the sold part's eBay
 * listings, so every sale has to reach it.
 */
export type OrderTarget = 'salvageos' | 'omnicore';

export type SalvageOsOrderPayload = {
  orderId: string;
  orderNumber?: string;
  paidAt: string;
  currency: string;
  /** Omni Core only. */
  sellerId?: string;
  /** Omni Core only. */
  paymentMethod?: 'card' | 'cod';
  shipTo: {
    fullName?: string;
    phone?: string;
    addressLine1?: string;
    addressLine2?: string;
    city?: string;
    stateOrProvince?: string;
    postalCode?: string;
    countryCode?: string;
  };
  items: Array<{
    lineItemId: string;
    sku?: string;
    quantity: number;
    unitPrice: number;
    title?: string;
  }>;
  totals: { items: number; shipping: number; tax: number; total: number };
};

export type SellerOrderForSalvageOs = {
  id: string;
  sellerId?: string;
  subTotal: number;
  discountTotal: number;
  shippingTotal: number;
  parentOrder: {
    orderNumber: string | null;
    currency: string;
    updatedAt: Date;
    shippingAddress: unknown;
    paymentIntent: {
      status: string;
      updatedAt: Date;
      provider?: string | null;
    } | null;
  };
  items: Array<{
    id: string;
    quantity: number;
    unitPrice: number;
    lineSnapshot: unknown;
    sellerOffer: {
      id: string;
      sellerSku: string | null;
      canonicalPart: { title: string } | null;
    };
  }>;
};

export type PayloadResult =
  | { ok: true; payload: SalvageOsOrderPayload }
  | { ok: false; errors: string[] };

export function buildSalvageOsOrderPayload(
  sellerOrder: SellerOrderForSalvageOs,
  target: OrderTarget = 'salvageos',
): PayloadResult {
  const toOmniCore = target === 'omnicore';
  const errors: string[] = [];
  const order = sellerOrder.parentOrder;
  const address = asRecord(order.shippingAddress);

  const fullName = text(address.name);
  const addressLine1 = text(address.line1);
  const city = text(address.city);
  const postalCode = text(address.postalCode);
  const countryName = text(address.country);
  const countryCode = countryName ? toIso2(countryName) : '';

  if (!toOmniCore) {
    if (!fullName) errors.push('Shipping name is missing');
    if (!addressLine1) errors.push('Address line 1 is missing');
    if (!city) errors.push('City is missing');
    if (!postalCode) {
      errors.push('Postal code is missing (SalvageOS requires one)');
    }
    if (!countryCode) {
      errors.push(`Country "${countryName}" has no 2-letter code`);
    }
  }

  const items: SalvageOsOrderPayload['items'] = [];
  for (const item of sellerOrder.items) {
    const sku = item.sellerOffer.sellerSku?.trim();
    if (!sku && !toOmniCore) {
      errors.push(`Offer ${item.sellerOffer.id} has no SalvageOS SKU`);
      continue;
    }
    const snapshotTitle = text(asRecord(item.lineSnapshot).title);
    items.push({
      lineItemId: item.id,
      sku: sku || undefined,
      quantity: item.quantity,
      unitPrice: money(item.unitPrice),
      title:
        snapshotTitle || item.sellerOffer.canonicalPart?.title || undefined,
    });
  }
  if (sellerOrder.items.length === 0) errors.push('Seller order has no items');
  if (!toOmniCore && sellerOrder.items.length > 100) {
    errors.push('SalvageOS accepts at most 100 lines per order');
  }

  if (errors.length > 0) return { ok: false, errors };

  const paidAt =
    order.paymentIntent?.status === 'SUCCEEDED'
      ? order.paymentIntent.updatedAt
      : order.updatedAt;
  const itemsTotal = money(sellerOrder.subTotal);
  const shipping = money(sellerOrder.shippingTotal);

  return {
    ok: true,
    payload: {
      orderId: sellerOrder.id,
      orderNumber: order.orderNumber ?? undefined,
      paidAt: paidAt.toISOString(),
      currency: order.currency,
      ...(toOmniCore && {
        sellerId: sellerOrder.sellerId,
        paymentMethod:
          order.paymentIntent?.provider === 'cod'
            ? ('cod' as const)
            : ('card' as const),
      }),
      shipTo: {
        fullName: fullName || undefined,
        phone: text(address.phone) || undefined,
        addressLine1: addressLine1 || undefined,
        addressLine2: text(address.line2) || undefined,
        city: city || undefined,
        stateOrProvince: text(address.region) || undefined,
        postalCode: postalCode || undefined,
        countryCode: countryCode || undefined,
      },
      items,
      totals: {
        items: itemsTotal,
        shipping,
        tax: 0,
        total: money(itemsTotal - money(sellerOrder.discountTotal) + shipping),
      },
    },
  };
}

const ALIASES: Record<string, string> = {
  uae: 'AE',
  'u.a.e.': 'AE',
  ksa: 'SA',
  uk: 'GB',
  usa: 'US',
};
let nameToCode: Map<string, string> | undefined;

/** Country name (as stored at checkout) or code → ISO 3166 alpha-2, or ''. */
export function toIso2(country: string): string {
  const value = country.trim();
  if (/^[A-Za-z]{2}$/.test(value)) return value.toUpperCase();
  const key = value.toLowerCase();
  if (ALIASES[key]) return ALIASES[key];
  if (!nameToCode) {
    nameToCode = new Map();
    const names = new Intl.DisplayNames(['en'], { type: 'region' });
    for (let a = 65; a <= 90; a++) {
      for (let b = 65; b <= 90; b++) {
        const code = String.fromCharCode(a, b);
        try {
          const name = names.of(code);
          if (name && name !== code) nameToCode.set(name.toLowerCase(), code);
        } catch {
          // Not a region code.
        }
      }
    }
  }
  return nameToCode.get(key) ?? '';
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function money(value: number): number {
  return Math.round(Number(value) * 100) / 100;
}
