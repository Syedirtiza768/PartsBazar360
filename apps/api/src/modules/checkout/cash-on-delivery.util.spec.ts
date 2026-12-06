import {
  codIneligibilityReason,
  codSettings,
  DEFAULT_COD_MAX_ORDER_AED,
  isUaeDestination,
  publicCodOptions,
} from './cash-on-delivery.util';

const on = { enabled: true, maxOrderAed: 3000 };

describe('cash on delivery rules', () => {
  it('reads settings from env with a safe default cap', () => {
    expect(codSettings({} as NodeJS.ProcessEnv)).toEqual({
      enabled: false,
      maxOrderAed: DEFAULT_COD_MAX_ORDER_AED,
    });
    expect(
      codSettings({
        CHECKOUT_COD_ENABLED: '1',
        CHECKOUT_COD_MAX_AED: '2500',
      } as NodeJS.ProcessEnv),
    ).toEqual({ enabled: true, maxOrderAed: 2500 });
    expect(
      codSettings({
        CHECKOUT_COD_ENABLED: '1',
        CHECKOUT_COD_MAX_AED: 'abc',
      } as NodeJS.ProcessEnv).maxOrderAed,
    ).toBe(DEFAULT_COD_MAX_ORDER_AED);
  });

  it('recognises the UAE however the country is written', () => {
    for (const name of ['UAE', 'ae', ' United  Arab Emirates ', 'U.A.E.']) {
      expect(isUaeDestination(name)).toBe(true);
    }
    for (const name of ['Saudi Arabia', 'Oman', '', null]) {
      expect(isUaeDestination(name)).toBe(false);
    }
  });

  it('allows UAE orders in AED up to the cap', () => {
    expect(
      codIneligibilityReason({
        destinationCountry: 'UAE',
        chargeCurrency: 'AED',
        totalAed: 3000,
        settings: on,
      }),
    ).toBeNull();
  });

  it('explains each refusal', () => {
    expect(
      codIneligibilityReason({
        destinationCountry: 'UAE',
        chargeCurrency: 'AED',
        settings: { ...on, enabled: false },
      }),
    ).toMatch(/not available/);
    expect(
      codIneligibilityReason({
        destinationCountry: 'Saudi Arabia',
        chargeCurrency: 'AED',
        settings: on,
      }),
    ).toMatch(/UAE deliveries only/);
    expect(
      codIneligibilityReason({
        destinationCountry: 'UAE',
        chargeCurrency: 'USD',
        settings: on,
      }),
    ).toMatch(/AED/);
    expect(
      codIneligibilityReason({
        destinationCountry: 'UAE',
        chargeCurrency: 'AED',
        totalAed: 3000.01,
        settings: on,
      }),
    ).toMatch(/up to AED 3,000/);
  });

  it('publishes only what the storefront needs', () => {
    expect(publicCodOptions(on)).toEqual({
      enabled: true,
      maxOrderAed: 3000,
      currency: 'AED',
      countries: ['AE'],
    });
  });
});
