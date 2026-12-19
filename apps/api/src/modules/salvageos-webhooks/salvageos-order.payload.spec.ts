import {
  buildSalvageOsOrderPayload,
  toIso2,
  type SellerOrderForSalvageOs,
} from './salvageos-order.payload';

const PAID_AT = new Date('2026-12-18T10:00:00Z');

function sellerOrder(
  overrides: Partial<SellerOrderForSalvageOs> = {},
  address: Record<string, unknown> = {},
): SellerOrderForSalvageOs {
  return {
    id: 'so-1',
    subTotal: 120.5,
    discountTotal: 10,
    shippingTotal: 15,
    parentOrder: {
      orderNumber: '1110',
      currency: 'AED',
      updatedAt: new Date('2026-12-18T11:00:00Z'),
      paymentIntent: { status: 'SUCCEEDED', updatedAt: PAID_AT },
      shippingAddress: {
        name: 'Jane Buyer',
        phone: '+971500000000',
        email: 'jane@example.com',
        line1: '1 Main St',
        line2: 'Apt 4',
        city: 'Dubai',
        region: 'Dubai',
        country: 'United Arab Emirates',
        postalCode: '00000',
        ...address,
      },
    },
    items: [
      {
        id: 'item-1',
        quantity: 1,
        unitPrice: 120.5,
        lineSnapshot: { title: 'Front bumper' },
        sellerOffer: {
          id: 'offer-1',
          sellerSku: ' A1 ',
          canonicalPart: { title: 'Catalog title' },
        },
      },
    ],
    ...overrides,
  };
}

describe('buildSalvageOsOrderPayload', () => {
  it('maps a seller order to the SalvageOS create-order body', () => {
    const result = buildSalvageOsOrderPayload(sellerOrder());
    expect(result).toEqual({
      ok: true,
      payload: {
        orderId: 'so-1',
        orderNumber: '1110',
        paidAt: PAID_AT.toISOString(),
        currency: 'AED',
        shipTo: {
          fullName: 'Jane Buyer',
          phone: '+971500000000',
          addressLine1: '1 Main St',
          addressLine2: 'Apt 4',
          city: 'Dubai',
          stateOrProvince: 'Dubai',
          postalCode: '00000',
          countryCode: 'AE',
        },
        items: [
          {
            lineItemId: 'item-1',
            sku: 'A1',
            quantity: 1,
            unitPrice: 120.5,
            title: 'Front bumper',
          },
        ],
        totals: { items: 120.5, shipping: 15, tax: 0, total: 125.5 },
      },
    });
  });

  it('does not send the buyer email', () => {
    const result = buildSalvageOsOrderPayload(sellerOrder());
    expect(JSON.stringify(result)).not.toContain('jane@example.com');
  });

  it('reports every missing field at once', () => {
    const result = buildSalvageOsOrderPayload(
      sellerOrder(
        {
          items: [
            {
              id: 'item-1',
              quantity: 1,
              unitPrice: 5,
              lineSnapshot: null,
              sellerOffer: {
                id: 'offer-9',
                sellerSku: null,
                canonicalPart: null,
              },
            },
          ],
        },
        { postalCode: '', country: 'Atlantis', line1: '' },
      ),
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual([
      'Address line 1 is missing',
      'Postal code is missing (SalvageOS requires one)',
      'Country "Atlantis" has no 2-letter code',
      'Offer offer-9 has no SalvageOS SKU',
    ]);
  });

  it('falls back to the order update time when the payment is not marked succeeded', () => {
    const order = sellerOrder();
    order.parentOrder.paymentIntent = null;
    const result = buildSalvageOsOrderPayload(order);
    expect(result.ok && result.payload.paidAt).toBe('2026-12-18T11:00:00.000Z');
  });
});

describe('toIso2', () => {
  it.each([
    ['United Arab Emirates', 'AE'],
    ['saudi arabia', 'SA'],
    ['Oman', 'OM'],
    ['UAE', 'AE'],
    ['ae', 'AE'],
    ['United States', 'US'],
    ['Narnia', ''],
  ])('%s -> %s', (name, code) => {
    expect(toIso2(name)).toBe(code);
  });
});
