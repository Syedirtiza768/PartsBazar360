/**
 * Cash on delivery (COD) rules. COD is a payment provider with no hosted
 * page: the order is confirmed at checkout, stock is taken and sellers start
 * fulfilment, and the payment stays PENDING until staff record that the
 * courier collected the cash (or that the buyer refused the parcel).
 *
 * Only UAE deliveries in AED qualify: the stock ships from Sharjah and the
 * UAE couriers we use can collect cash. Larger orders are capped because a
 * refused parcel costs us two-way shipping.
 *
 * Staff switch COD on and off from the admin portal (PaymentSettingsService,
 * stored in AppSetting). It is off until they do.
 */

export type CheckoutPaymentProvider = 'stripe' | 'tamara' | 'cod';

export const CHECKOUT_PAYMENT_PROVIDERS: readonly CheckoutPaymentProvider[] = [
  'stripe',
  'tamara',
  'cod',
];

export const DEFAULT_COD_MAX_ORDER_AED = 5000;

export type CodSettings = {
  enabled: boolean;
  maxOrderAed: number;
};

/**
 * Settings before staff have saved any: COD off. CHECKOUT_COD_MAX_AED only
 * seeds the default order cap shown in admin.
 */
export function defaultCodSettings(
  env: NodeJS.ProcessEnv = process.env,
): CodSettings {
  const max = Number(env.CHECKOUT_COD_MAX_AED);
  return {
    enabled: false,
    maxOrderAed:
      Number.isFinite(max) && max > 0 ? max : DEFAULT_COD_MAX_ORDER_AED,
  };
}

const UAE_NAMES = new Set([
  'ae',
  'are',
  'uae',
  'u.a.e',
  'u.a.e.',
  'united arab emirates',
  'the united arab emirates',
  'emirates',
]);

export function isUaeDestination(country: string | null | undefined): boolean {
  if (!country) return false;
  return UAE_NAMES.has(country.trim().toLowerCase().replace(/\s+/g, ' '));
}

/**
 * Why this checkout cannot use COD, or null when it can. `totalAed` is the
 * buyer's payable total; leave it out to check only country and currency.
 */
export function codIneligibilityReason(input: {
  destinationCountry: string;
  chargeCurrency: string;
  totalAed?: number | null;
  settings: CodSettings;
}): string | null {
  const { settings } = input;
  if (!settings.enabled) {
    return 'Cash on delivery is not available right now. Choose card or Tamara.';
  }
  if (!isUaeDestination(input.destinationCountry)) {
    return 'Cash on delivery is available for UAE deliveries only.';
  }
  if (input.chargeCurrency.toUpperCase() !== 'AED') {
    return 'Cash on delivery orders are charged in AED.';
  }
  if (
    input.totalAed != null &&
    Number.isFinite(input.totalAed) &&
    input.totalAed > settings.maxOrderAed
  ) {
    return `Cash on delivery is available for orders up to AED ${settings.maxOrderAed.toLocaleString('en-US')}. Pay by card or Tamara for larger orders.`;
  }
  return null;
}

/** What the buyer storefront needs to show or hide the COD option. */
export function publicCodOptions(settings: CodSettings) {
  return {
    enabled: settings.enabled,
    maxOrderAed: settings.maxOrderAed,
    currency: 'AED' as const,
    countries: ['AE'],
  };
}
