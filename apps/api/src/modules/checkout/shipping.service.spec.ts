import { gulfPolicyAmount } from './gulf-rate-sheet';
import { ShippingService } from './shipping.service';
import { getPartClassProfile } from './part-class-weights';
import { PAYMENT_TEST_PART_ID } from '@repo/catalog-contracts';

describe('ShippingService', () => {
  const service = new ShippingService();

  /** Dense, small part: volumetric never wins, so rates match the legacy sheet. */
  const dense = (weightKg: number) => ({
    weightKg,
    quantity: 1,
    weightSource: 'SPREADSHEET' as const,
    partClassKey: 'BRAKE_PAD_SET',
    dimensionsCm: { lengthCm: 20, widthCm: 12, heightCm: 6 },
  });

  describe('rate sheet lookup', () => {
    it('uses the exact rate-sheet country and next billable band', () => {
      const quote = service.quoteSellerShipping([dense(0.55)], 'Australia');

      expect(quote).toMatchObject({
        destinationCountry: 'Australia',
        currency: 'AED',
        matchedCountry: true,
        totalWeightGrams: 550,
        billableWeightGrams: 600,
        amount: 106.65,
        weightBasis: 'ACTUAL',
        estimated: false,
        marginPct: 0,
      });
    });

    it('returns unavailable instead of assigning an average rate to unsupported countries', () => {
      const quote = service.quoteSellerShipping([dense(1)], 'Atlantis');

      expect(quote.matchedCountry).toBe(false);
      expect(quote).toMatchObject({
        available: false,
        availabilityReason: 'DESTINATION_UNSUPPORTED',
        serviceType: 'UNAVAILABLE',
        amount: 0,
        leadTime: null,
      });
      expect(quote.billableWeightGrams).toBe(1000);
    });

    it('extends the largest defined rate band instead of quoting freight', () => {
      const quote = service.quoteSellerShipping([dense(2.4)], 'Australia');

      expect(quote.billableWeightGrams).toBe(2400);
      expect(quote).toMatchObject({
        available: true,
        requiresFreightQuote: false,
        availabilityReason: null,
        serviceType: 'REGISTERED (POD)',
        leadTime: '04 to 06 Business Days',
        quotedWeightKg: 2.4,
      });
      // Australia 2000g rate (AED 321.30) + 2 × the 200g step (AED 31.05 each).
      expect(quote.amount).toBeCloseTo(383.4, 2);
    });
  });

  describe('checkout dropdown country aliases', () => {
    /**
     * The buyer-facing country dropdown (SHIPPING_COUNTRIES) uses shorter
     * names than the EMX rate sheet — e.g. "United States" vs "United States
     * of America". Without aliasing, these destinations silently fall back
     * to the generic average rate with no lead time even though the sheet
     * has an exact row for them.
     */
    it.each([
      ['United States', 'United States of America'],
      ['Brunei', 'Brunei Darussalam'],
      ['Cabo Verde', 'Cape Verde'],
      ['Congo (DRC)', 'Congo - D.Rep'],
      ['Congo (Republic)', 'Congo-Rep'],
      ['Czech Republic', 'Czech Rep.'],
      ['North Macedonia', 'Macedonia'],
      ['Russia', 'Russian Federation'],
      ['South Korea', 'Korea Rep.'],
    ])(
      'resolves dropdown name %s to the same rate as sheet name %s',
      (dropdownName, sheetName) => {
        const viaDropdown = service.quoteSellerShipping(
          [dense(1)],
          dropdownName,
        );
        const viaSheet = service.quoteSellerShipping([dense(1)], sheetName);

        expect(viaDropdown.matchedCountry).toBe(true);
        expect(viaDropdown.amount).toBe(viaSheet.amount);
        expect(viaDropdown.leadTime).toBe(viaSheet.leadTime);
        expect(viaDropdown.leadTime).not.toBeNull();
      },
    );
  });

  describe('lead time', () => {
    it('surfaces the sheet lead time on a matched country', () => {
      const quote = service.quoteSellerShipping([dense(1)], 'Australia');
      expect(quote.leadTime).toBe('04 to 06 Business Days');
    });

    it('returns no delivery window for a country with no rate-sheet row', () => {
      const quote = service.quoteSellerShipping([dense(1)], 'Atlantis');
      expect(quote.matchedCountry).toBe(false);
      expect(quote.available).toBe(false);
      expect(quote.availabilityReason).toBe('DESTINATION_UNSUPPORTED');
      expect(quote.leadTime).toBeNull();
    });

    it('gives UAE domestic delivery its own short window', () => {
      const quote = service.quoteSellerShipping([dense(1)], 'UAE');
      expect(quote.leadTime).toBe('01 to 02 Business Days');
    });
  });

  describe('UAE flat tiers', () => {
    it('applies flat rates by size tier', () => {
      expect(service.quoteSellerShipping([dense(1)], 'UAE')).toMatchObject({
        matchedCountry: true,
        serviceType: 'UAE FLAT (small)',
        amount: 20,
      });

      expect(
        service.quoteSellerShipping([dense(5)], 'United Arab Emirates'),
      ).toMatchObject({ serviceType: 'UAE FLAT (medium)', amount: 50 });

      expect(service.quoteSellerShipping([dense(20)], 'AE')).toMatchObject({
        serviceType: 'UAE FLAT (large)',
        amount: 75,
      });

      expect(
        service.quoteSellerShipping([dense(40)], 'Emirates'),
      ).toMatchObject({
        available: true,
        requiresFreightQuote: false,
        serviceType: 'UAE HEAVY',
        leadTime: null,
        amount: 120,
      });
    });
  });

  it('requires a specialist review for explicitly restricted handling', () => {
    const quote = service.quoteSellerShipping(
      [{ ...dense(1), requiresSpecialHandling: true }],
      'UAE',
    );

    expect(quote).toMatchObject({
      available: false,
      availabilityReason: 'SPECIAL_HANDLING_REVIEW',
      serviceType: 'SPECIAL_HANDLING_REVIEW',
      amount: 0,
      leadTime: null,
    });
  });

  describe('payment-verification item', () => {
    it('waives shipping for the hidden payment-verification item only', () => {
      const quote = service.quoteSellerShipping(
        [{ quantity: 1, canonicalPartId: PAYMENT_TEST_PART_ID }],
        'United Arab Emirates',
      );

      expect(quote).toMatchObject({
        serviceType: 'FREE',
        amount: 0,
        totalWeightGrams: 0,
        billableWeightGrams: 0,
        quotedWeightKg: 0,
        requiresFreightQuote: false,
      });
    });

    it('still charges normal shipping for other items in a mixed cart', () => {
      const quote = service.quoteSellerShipping(
        [{ quantity: 1, canonicalPartId: PAYMENT_TEST_PART_ID }, dense(1)],
        'United Arab Emirates',
      );

      expect(quote.amount).toBe(20);
      expect(quote.totalWeightGrams).toBe(1000);
    });
  });

  describe('listing fixed shipping', () => {
    it('charges the fixed per-unit amount instead of the weight quote', () => {
      const quote = service.quoteSellerShipping(
        [{ ...dense(30), quantity: 2, fixedShippingAed: 15 }],
        'United Arab Emirates',
      );
      expect(quote).toMatchObject({
        available: true,
        amount: 30,
        serviceType: 'LISTING SHIPPING',
        requiresFreightQuote: false,
      });
    });

    it('treats a zero amount as free shipping', () => {
      const quote = service.quoteSellerShipping(
        [{ ...dense(1), fixedShippingAed: 0 }],
        'United Arab Emirates',
      );
      expect(quote.available).toBe(true);
      expect(quote.amount).toBe(0);
    });

    it('adds fixed charges to the weight quote of other lines', () => {
      const quote = service.quoteSellerShipping(
        [dense(1), { ...dense(1), fixedShippingAed: 12.5 }],
        'United Arab Emirates',
      );
      expect(quote.amount).toBe(32.5);
      expect(quote.serviceType).toBe('UAE FLAT (small) + LISTING SHIPPING');
    });

    it('still refuses destinations we do not ship to', () => {
      const quote = service.quoteSellerShipping(
        [{ ...dense(1), fixedShippingAed: 10 }],
        'Atlantis',
      );
      expect(quote).toMatchObject({
        available: false,
        availabilityReason: 'DESTINATION_UNSUPPORTED',
        amount: 0,
      });
    });

    it('still routes restricted items to specialist review', () => {
      const quote = service.quoteSellerShipping(
        [{ ...dense(1), fixedShippingAed: 10, requiresSpecialHandling: true }],
        'United Arab Emirates',
      );
      expect(quote.availabilityReason).toBe('SPECIAL_HANDLING_REVIEW');
    });
  });

  describe('volumetric weight', () => {
    it('bills a bumper on volume rather than its actual mass', () => {
      const profile = getPartClassProfile('BUMPER_COVER');
      const quote = service.quoteSellerShipping(
        [
          {
            weightKg: 8,
            quantity: 1,
            weightSource: 'SPREADSHEET',
            partClassKey: 'BUMPER_COVER',
            dimensionsCm: { lengthCm: 165, widthCm: 55, heightCm: 38 },
          },
        ],
        'United Arab Emirates',
      );

      // 165 × 55 × 38 / 6000 ≈ 57kg volumetric vs 8kg actual, so volume wins by
      // a wide margin, and the 33 started kg above 25 are charged at AED 3.
      expect(profile.volumetricDominant).toBe(true);
      expect(quote.weightBasis).toBe('VOLUMETRIC');
      expect(quote.totalWeightGrams).toBe(8000);
      expect(quote.requiresFreightQuote).toBe(false);
      expect(quote.amount).toBe(75 + 33 * 3);
    });

    it('bills a mid-size bulky part on volume without tripping freight', () => {
      const quote = service.quoteSellerShipping(
        [
          {
            weightKg: 2.2,
            quantity: 1,
            weightSource: 'SPREADSHEET',
            partClassKey: 'TAIL_LIGHT',
            dimensionsCm: { lengthCm: 56, widthCm: 42, heightCm: 26 },
          },
        ],
        'Australia',
      );

      // 56 × 42 × 26 / 6000 ≈ 10.2kg volumetric vs 2.2kg actual. The rate sheet
      // is extended past its 2kg band, so the shipment is priced, not quoted.
      expect(quote.weightBasis).toBe('VOLUMETRIC');
      expect(quote.requiresFreightQuote).toBe(false);
      expect(quote.available).toBe(true);
      expect(quote.amount).toBeGreaterThan(0);
      expect(quote.billableWeightGrams).toBeGreaterThan(10_000);
    });

    it('keeps actual weight for dense parts even with dimensions present', () => {
      const quote = service.quoteSellerShipping([dense(1.6)], 'Australia');

      expect(quote.weightBasis).toBe('ACTUAL');
      expect(quote.totalWeightGrams).toBe(1600);
    });
  });

  describe('missing weight', () => {
    it('uses the part-class median instead of a flat 1kg', () => {
      const quote = service.quoteSellerShipping(
        [{ quantity: 1, partClassKey: 'ALTERNATOR' }],
        'United Arab Emirates',
      );

      const profile = getPartClassProfile('ALTERNATOR');
      expect(profile.medianWeightKg).toBe(5.8);
      expect(quote.totalWeightGrams).toBe(5800);
      expect(quote.weightSource).toBe('CLASS_DEFAULT');
      expect(quote.estimated).toBe(true);
      // 5.8kg + margin lands in the medium tier, not the legacy small tier.
      expect(quote.serviceType).toBe('UAE FLAT (medium)');
      expect(quote.amount).toBe(50);
    });

    it('no longer quotes an unknown part at the 1kg small tier', () => {
      const quote = service.quoteSellerShipping(
        [{ quantity: 1 }],
        'United Arab Emirates',
      );

      // Global fallback is 4kg, deliberately above the old 1kg assumption.
      expect(quote.totalWeightGrams).toBe(4000);
      expect(quote.billableWeightGrams).toBeGreaterThan(1000);
      expect(quote.weightSource).toBe('CLASS_DEFAULT');
    });

    it('applies the safety margin only to estimated weights', () => {
      const estimated = service.quoteSellerShipping(
        [{ quantity: 1, partClassKey: 'BRAKE_PAD_SET' }],
        'Australia',
      );
      expect(estimated.marginPct).toBeGreaterThan(0);
      expect(estimated.estimated).toBe(true);

      const measured = service.quoteSellerShipping([dense(1.6)], 'Australia');
      expect(measured.marginPct).toBe(0);
      expect(measured.estimated).toBe(false);
    });
  });

  describe('weight source trust', () => {
    it('reports the weakest source across the cart', () => {
      const quote = service.quoteSellerShipping(
        [
          dense(1),
          {
            quantity: 1,
            weightKg: 2,
            weightSource: 'AI',
            partClassKey: 'SENSOR',
          },
        ],
        'Australia',
      );

      expect(quote.weightSource).toBe('AI');
      expect(quote.estimated).toBe(true);
    });

    it('clamps an implausible AI weight into the class envelope', () => {
      const profile = getPartClassProfile('BRAKE_PAD_SET');
      const quote = service.quoteSellerShipping(
        [
          {
            quantity: 1,
            weightKg: 400,
            weightSource: 'AI',
            partClassKey: 'BRAKE_PAD_SET',
            dimensionsCm: { lengthCm: 22, widthCm: 14, heightCm: 8 },
          },
        ],
        'United Arab Emirates',
      );

      expect(quote.totalWeightGrams).toBe(profile.maxWeightKg * 1000);
    });

    it('corrects a measured weight that is a plausible grams-to-kilograms unit error', () => {
      const quote = service.quoteSellerShipping(
        [
          {
            quantity: 1,
            weightKg: 400,
            weightSource: 'MEASURED',
            partClassKey: 'BRAKE_PAD_SET',
            dimensionsCm: { lengthCm: 22, widthCm: 14, heightCm: 8 },
          },
        ],
        'United Arab Emirates',
      );

      expect(quote.totalWeightGrams).toBe(400);
    });
  });

  describe('freight ceiling', () => {
    it('prices heavy international parcels by extending the rate sheet slope', () => {
      const quote = service.quoteSellerShipping(
        [
          {
            quantity: 1,
            weightKg: 184,
            weightSource: 'MEASURED',
            partClassKey: 'ENGINE_ASSEMBLY',
          },
        ],
        'Australia',
      );

      expect(quote.requiresFreightQuote).toBe(false);
      expect(quote.quotedWeightKg).toBe(184);
      expect(quote.totalWeightGrams).toBe(184_000);
      expect(quote.available).toBe(true);
      expect(quote.availabilityReason).toBeNull();
      expect(quote.leadTime).not.toBeNull();
      expect(quote.amount).toBeGreaterThan(
        service.quoteSellerShipping([dense(2)], 'Australia').amount,
      );
    });

    it('prices heavy UAE parcels per kg above 25', () => {
      const quote = service.quoteSellerShipping(
        [
          {
            quantity: 1,
            weightKg: 184,
            weightSource: 'MEASURED',
            partClassKey: 'ENGINE_ASSEMBLY',
          },
        ],
        'United Arab Emirates',
      );

      expect(quote.available).toBe(true);
      expect(quote.requiresFreightQuote).toBe(false);
      expect(quote.amount).toBe(75 + 159 * 3);
    });

    it.each([
      ['BUMPER_COVER', 138],
      ['TRANSMISSION_ASSEMBLY', 225],
      ['ENGINE_ASSEMBLY', 480],
    ])('charges the agreed UAE price for an estimated %s', (key, amount) => {
      expect(
        service.quoteSellerShipping([{ quantity: 1, partClassKey: key }], 'UAE')
          .amount,
      ).toBe(amount);
    });

    it('charges a started kg in full and nothing extra at 25 kg', () => {
      const amount = (kg: number) =>
        service.quoteSellerShipping([dense(kg)], 'UAE').amount;
      expect([25, 25.2, 26, 26.1].map(amount)).toEqual([75, 78, 78, 81]);
    });

    it('charges the top flat price when only the estimate margin passes 25 kg', () => {
      const quote = service.quoteSellerShipping(
        [{ quantity: 1, partClassKey: 'CYLINDER_HEAD' }],
        'UAE',
      );
      expect(quote.billableWeightGrams).toBeGreaterThan(25_000);
      expect(quote.amount).toBe(75);
    });

    it('leaves normal parcels unflagged', () => {
      expect(
        service.quoteSellerShipping([dense(1.6)], 'Australia')
          .requiresFreightQuote,
      ).toBe(false);
    });

    it('prices a UAE cart that only exceeds 25 kg in aggregate', () => {
      const quote = service.quoteSellerShipping(
        [
          {
            quantity: 4,
            weightKg: 9,
            weightSource: 'MEASURED',
            partClassKey: 'ALLOY_WHEEL',
            dimensionsCm: { lengthCm: 50, widthCm: 50, heightCm: 25 },
          },
        ],
        'United Arab Emirates',
      );

      expect(quote.available).toBe(true);
      expect(quote.amount).toBeGreaterThan(75);
    });
  });

  describe('Gulf policy prices', () => {
    const amount = (kg: number, country: string) =>
      service.quoteSellerShipping([dense(kg)], country).amount;

    it('charges the policy price above 2 kg', () => {
      expect([5, 10, 20].map((kg) => amount(kg, 'Saudi Arabia'))).toEqual([
        235.04, 429.68, 852.02,
      ]);
      expect(amount(10, 'Kuwait')).toBe(429.68);
      expect(amount(10, 'Qatar')).toBe(429.68);
      expect(amount(10, 'Bahrain')).toBe(429.68);
    });

    it('keeps the EMX price up to 2 kg and where it is lower', () => {
      expect(amount(2, 'Saudi Arabia')).toBe(205.2);
      expect(amount(10, 'Oman')).toBe(213.3);
    });

    it('carries the last step on past 70 kg', () => {
      const quote = service.quoteSellerShipping(
        [{ quantity: 1, weightKg: 184, weightSource: 'MEASURED', partClassKey: 'ENGINE_ASSEMBLY' }],
        'Bahrain',
      );
      expect(quote.amount).toBe(7491.9);
      expect(quote.serviceType).toBe('GULF POLICY RATE');
    });

    it('dips once for Saudi Arabia, where the EMX sheet hands over', () => {
      expect(amount(2, 'Saudi Arabia')).toBe(205.2);
      expect(amount(2.5, 'Saudi Arabia')).toBe(179.92);
    });

    it('never costs less for a heavier parcel above 2 kg', () => {
      for (const country of ['Saudi Arabia', 'Kuwait', 'Qatar', 'Oman']) {
        const amounts = Array.from({ length: 80 }, (_, i) =>
          amount(2.5 + i / 2, country),
        );
        expect(amounts).toEqual([...amounts].sort((a, b) => a - b));
      }
      const policy = Array.from({ length: 400 }, (_, i) =>
        gulfPolicyAmount('kuwait', (i + 1) * 500),
      ) as number[];
      expect(policy).toEqual([...policy].sort((a, b) => a - b));
    });

    it('leaves other countries on the EMX sheet', () => {
      expect(
        service.quoteSellerShipping([dense(10)], 'Australia').serviceType,
      ).not.toBe('GULF POLICY RATE');
    });
  });

  describe('quantity', () => {
    it('multiplies billable weight by line quantity', () => {
      const single = service.quoteSellerShipping([dense(1)], 'Australia');
      const double = service.quoteSellerShipping(
        [{ ...dense(1), quantity: 2 }],
        'Australia',
      );

      expect(single.totalWeightGrams).toBe(1000);
      expect(double.totalWeightGrams).toBe(2000);
      expect(double.amount).toBeGreaterThan(single.amount);
    });
  });

  describe('legacy caller compatibility', () => {
    it('still accepts the old `weight` field name', () => {
      const quote = service.quoteSellerShipping(
        [
          {
            weight: 0.55,
            quantity: 1,
            weightSource: 'SPREADSHEET',
            partClassKey: 'BRAKE_PAD_SET',
            dimensionsCm: { lengthCm: 20, widthCm: 12, heightCm: 6 },
          },
        ],
        'Australia',
      );

      expect(quote.totalWeightGrams).toBe(550);
      expect(quote.amount).toBe(106.65);
    });
  });
});
