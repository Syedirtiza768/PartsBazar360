/* eslint-disable @typescript-eslint/no-unsafe-argument */
import { BadRequestException } from '@nestjs/common';
import { CheckoutService } from './checkout.service';

describe('CheckoutService cash on delivery', () => {
  const buyer = {
    buyerId: 'buyer-1',
    name: 'Test Buyer',
    email: 'buyer@example.com',
    phone: '+971501234567',
  };
  const uae = { country: 'UAE', line1: '1 Test Street', city: 'Sharjah' };
  function build(
    opts: { price?: number; shipping?: number; codEnabled?: boolean } = {},
  ) {
    const price = opts.price ?? 300;
    const shipping = opts.shipping ?? 20;
    const cart = {
      id: 'cart-1',
      items: [
        {
          id: 'cart-item-1',
          sellerOfferId: 'offer-1',
          quantity: 2,
          intendedVehicleConfigId: null,
          purchaseIntent: 'UNSPECIFIED',
          sellerOffer: {
            id: 'offer-1',
            canonicalPartId: 'part-1',
            sellerId: 'seller-1',
            status: 'ACTIVE',
            price,
            currency: 'AED',
            inventory: [{ quantity: 5 }],
            canonicalPart: { id: 'part-1', title: 'Radiator' },
            seller: { id: 'seller-1', onboardingStatus: 'ACTIVE' },
          },
        },
      ],
    };
    const order = {
      id: 'order-1',
      orderNumber: 'PB1200',
      status: 'PENDING_PAYMENT',
      totalAmount: price * 2 + shipping,
      currency: 'AED',
      customerId: 'customer-1',
      checkoutSessionId: null,
      verifiedPhone: buyer.phone,
      shippingAddress: uae,
      sellerOrders: [
        {
          id: 'so-1',
          sellerId: 'seller-1',
          status: 'AWAITING_PAYMENT',
          shippingTotal: shipping,
          items: [{ sellerOfferId: 'offer-1', quantity: 2, unitPrice: price }],
        },
      ],
    };
    const payment = {
      id: 'payment-1',
      orderId: order.id,
      provider: 'cod',
      status: 'PENDING',
      externalId: null,
      order: { ...order, checkoutSession: { cartId: 'cart-1' } },
    };

    const reserveStock = jest.fn().mockResolvedValue(true);
    const releaseStock = jest.fn().mockResolvedValue(undefined);
    const createOrder = jest.fn().mockResolvedValue(order);
    const createStripeSession = jest.fn();
    const notifyOrderUpdated = jest.fn().mockResolvedValue(undefined);
    const trackEvent = jest.fn().mockResolvedValue(undefined);
    const prisma: any = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: buyer.buyerId,
          name: buyer.name,
          customerId: 'customer-1',
          phone: buyer.phone,
          phoneVerified: true,
        }),
      },
      customer: { update: jest.fn().mockResolvedValue({ id: 'customer-1' }) },
      order: {
        findFirst: jest.fn().mockResolvedValue(null),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      sellerOrder: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      inventory: {
        findMany: jest.fn().mockResolvedValue([{ id: 'inv-1', quantity: 5 }]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      cart: { update: jest.fn().mockResolvedValue({}) },
      checkoutSession: { update: jest.fn().mockResolvedValue({}) },
      paymentIntent: {
        create: jest.fn().mockResolvedValue({ id: 'payment-1' }),
        findUnique: jest.fn().mockResolvedValue(payment),
        findUniqueOrThrow: jest
          .fn()
          .mockResolvedValue({ ...payment, order: undefined }),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      paymentAttempt: {
        create: jest.fn().mockResolvedValue({ id: 'attempt-1' }),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      $transaction: jest.fn(async (operations: any) =>
        typeof operations === 'function'
          ? operations(prisma)
          : Promise.all(operations),
      ),
    };

    const service = new CheckoutService(
      { getCart: jest.fn().mockResolvedValue(cart) } as any,
      { reserveStock, releaseStock } as any,
      { createMultiSellerOrder: createOrder } as any,
      {
        quoteSellerShipping: jest.fn().mockReturnValue({
          available: true,
          availabilityReason: null,
          requiresFreightQuote: false,
          amount: shipping,
        }),
      } as any,
      {
        isConfigured: () => true,
        createCheckoutSession: createStripeSession,
      } as any,
      { isConfigured: () => true } as any,
      prisma,
      { notifyOrderUpdated } as any,
      { authorize: jest.fn(), trackEvent } as any,
      { add: jest.fn().mockResolvedValue({}) } as any,
      undefined,
      {
        getCodSettings: jest.fn().mockResolvedValue({
          enabled: opts.codEnabled ?? true,
          maxOrderAed: 1000,
        }),
      } as any,
    );
    jest.spyOn(service as any, 'requireCheckoutValidation').mockResolvedValue({
      id: 'validation-1',
      snapshot: { fingerprint: 'f' },
    });

    return {
      service,
      prisma,
      createOrder,
      createStripeSession,
      reserveStock,
      notifyOrderUpdated,
    };
  }

  const checkout = (service: CheckoutService, address = uae) =>
    service.processCheckout('cart-1', buyer, address, 'AED', 'cod', {
      idempotencyKey: 'cod-key',
    });

  it('confirms a UAE order without a hosted payment page', async () => {
    const { service, prisma, createStripeSession, notifyOrderUpdated } =
      build();

    const result = await checkout(service);

    expect(createStripeSession).not.toHaveBeenCalled();
    expect(prisma.paymentIntent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ provider: 'cod', status: 'PENDING' }),
      }),
    );
    // Sellers start fulfilment, stock is taken and the cart is closed.
    expect(prisma.sellerOrder.updateMany).toHaveBeenCalledWith({
      where: { parentOrderId: 'order-1', status: 'AWAITING_PAYMENT' },
      data: { status: 'PROCESSING' },
    });
    expect(prisma.inventory.updateMany).toHaveBeenCalledWith({
      where: { id: 'inv-1', quantity: { gte: 2 } },
      data: { quantity: { decrement: 2 } },
    });
    expect(prisma.cart.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'CHECKED_OUT' }),
      }),
    );
    // The order stays unpaid until the courier collects the cash.
    expect(prisma.order.update).not.toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'PAID' } }),
    );
    expect(notifyOrderUpdated).toHaveBeenCalledWith(
      'order-1',
      expect.objectContaining({ type: 'COD_ORDER_CONFIRMED' }),
    );
    expect(result).toMatchObject({
      paymentProvider: 'cod',
      cashOnDelivery: true,
      chargeCurrency: 'AED',
    });
    expect(result.checkoutUrl).toContain('/checkout/success?orderId=order-1');
    expect(result.checkoutUrl).toContain('provider=cod');
  });

  it('queues a browse rebuild for the part whose stock the order took', async () => {
    const { service, prisma } = build();
    prisma.inventory.findMany.mockResolvedValueOnce([
      { id: 'inv-1', quantity: 5, offer: { canonicalPartId: 'part-1' } },
    ]);

    await checkout(service);

    expect((service as any).ingestionQueue.add).toHaveBeenCalledWith(
      'browse-refresh-parts',
      { partIds: ['part-1'] },
      expect.objectContaining({ attempts: 5 }),
    );
  });

  it('confirms the order even when the browse rebuild cannot be queued', async () => {
    const { service, prisma } = build();
    prisma.inventory.findMany.mockResolvedValueOnce([
      { id: 'inv-1', quantity: 5, offer: { canonicalPartId: 'part-1' } },
    ]);
    (service as any).ingestionQueue.add.mockRejectedValueOnce(
      new Error('redis down'),
    );

    const result = await checkout(service);

    expect(result).toMatchObject({
      paymentProvider: 'cod',
      cashOnDelivery: true,
    });
  });

  it('refuses destinations outside the UAE before creating an order', async () => {
    const { service, createOrder, reserveStock } = build();

    await expect(
      checkout(service, { ...uae, country: 'Saudi Arabia' }),
    ).rejects.toThrow(/UAE deliveries only/);
    expect(createOrder).not.toHaveBeenCalled();
    expect(reserveStock).not.toHaveBeenCalled();
  });

  it('refuses orders over the COD cap before reserving stock', async () => {
    const { service, createOrder, reserveStock } = build({ price: 600 });

    await expect(checkout(service)).rejects.toThrow(/up to AED 1,000/);
    expect(reserveStock).not.toHaveBeenCalled();
    expect(createOrder).not.toHaveBeenCalled();
  });

  it('is off unless staff switch it on', async () => {
    const { service, createOrder } = build({ codEnabled: false });

    await expect(checkout(service)).rejects.toBeInstanceOf(BadRequestException);
    expect(createOrder).not.toHaveBeenCalled();
  });

  it('records an expired hosted page as expired, not declined', async () => {
    const { service, prisma } = build();
    prisma.paymentIntent.findUnique.mockResolvedValue({
      id: 'payment-1',
      orderId: 'order-1',
      provider: 'stripe',
      status: 'PENDING',
      externalId: 'cs_1',
      order: {
        status: 'PENDING_PAYMENT',
        checkoutSessionId: null,
        checkoutSession: { cartId: 'cart-1' },
        sellerOrders: [],
      },
    });

    await (service as any).applyPaymentStatus(
      'payment-1',
      'FAILED',
      'cs_1',
      'provider_session_expired',
    );

    expect(prisma.paymentAttempt.updateMany).toHaveBeenCalledWith({
      where: { paymentIntentId: 'payment-1', externalId: 'cs_1' },
      data: { status: 'FAILED', failureCode: 'provider_session_expired' },
    });
  });
});
