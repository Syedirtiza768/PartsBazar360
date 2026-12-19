"use client";

import { setAdvertisingCustomer, trackAdvertising } from "@/lib/advertising";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  getCountries,
  getCountryCallingCode,
  isValidPhoneNumber,
} from "libphonenumber-js";
import { Button, buttonClasses } from "@repo/ui/button";
import { Input, Select, Checkbox } from "@repo/ui/field";
import { EmptyState } from "@repo/ui/empty-state";
import {
  CartIcon,
  StoreIcon,
  TruckIcon,
  ArrowLeftIcon,
  ShieldCheckIcon,
} from "@repo/ui/icons";
import { cn } from "@repo/ui/cn";
import { useCart, type CartItem } from "@/lib/cart-context";
import { useGarage } from "@/lib/garage-context";
import { useAuth } from "@/lib/auth-context";
import { API_BASE_URL } from "@/lib/api";
import { humanize } from "@/lib/format";
import { partTypeFromLegacy, partTypeLabel } from "@repo/catalog-contracts";
import { useCurrency } from "@/lib/currency-context";
import { convertAmount, SETTLEMENT_CURRENCY } from "@/lib/currency";
import { CartLineFitment } from "@/components/CartLineFitment";
import { ReturnsPolicyNote } from "@/components/ReturnsPolicyNote";
import { OtpCodeInput } from "@/components/OtpCodeInput";
import { storeOrder } from "@/lib/order-history";
import {
  checkoutHeaders,
  createCheckoutSession,
  loadCheckoutState,
  loadCheckoutToken,
  persistCheckoutDraft,
  requestCheckoutOtp,
  saveCheckoutAccountStatus,
  saveCheckoutState,
  saveCheckoutToken,
  trackCheckoutEvent,
  validateCheckout,
  verifyCheckoutOtp,
  type CheckoutValidationResult,
  type CheckoutDraft,
} from "@/lib/checkout-session";
import {
  getShippingCountry,
  setShippingCountry,
  SHIPPING_COUNTRIES,
} from "@/lib/shipping-destination";
import { useShippingQuote, type ShippingQuote } from "@/lib/use-shipping-quote";
import { tamaraMarket } from "@/lib/tamara";
import {
  codUnavailableReason,
  isPaymentProvider,
  isUaeCountry as isUaeCountryForCod,
  providerLabel,
  useCashOnDeliveryOptions,
  type PaymentProvider,
} from "@/lib/payment-options";
import {
  ecommerceMoney,
  pushBeginCheckoutOnce,
} from "@/lib/ecommerce-tracking";

type FormState = {
  name: string;
  email: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  region: string;
  country: string;
  postalCode: string;
};

const EMPTY_FORM: FormState = {
  name: "",
  email: "",
  phone: "",
  line1: "",
  line2: "",
  city: "",
  region: "",
  country: "",
  postalCode: "",
};

const REQUIRED: Array<keyof FormState> = [
  "name",
  "phone",
  "line1",
  "city",
  "country",
];

/** Sending a new code invalidates the previous one, so throttle resends. */
const RESEND_COOLDOWN_SECONDS = 45;
const CHECKOUT_OTP_BYPASS = process.env.NEXT_PUBLIC_CHECKOUT_OTP_BYPASS === "1";
const REGION_NAMES = new Intl.DisplayNames(["en"], { type: "region" });
const PHONE_COUNTRY_OPTIONS = getCountries()
  .map((code) => ({
    code,
    dialCode: "+" + getCountryCallingCode(code),
    name: REGION_NAMES.of(code) ?? code,
    flag: code
      .split("")
      .map((letter) => String.fromCodePoint(letter.charCodeAt(0) + 127397))
      .join(""),
  }))
  .sort((left, right) => left.name.localeCompare(right.name));

const LABELS: Record<keyof FormState, string> = {
  name: "Full name",
  email: "Email",
  phone: "Mobile number",
  line1: "Address line 1",
  line2: "Address line 2",
  city: "City",
  region: "State / emirate / province",
  country: "Country",
  postalCode: "Postal code",
};

function phoneCandidate(phone: string, countryCode: string): string {
  const trimmed = phone.trim();
  if (trimmed.startsWith("+")) return trimmed;
  return countryCode + trimmed.replace(/\D/g, "").replace(/^0/, "");
}

function validate(
  form: FormState,
  phoneCountryCode: string,
): Partial<Record<keyof FormState, string>> {
  const errors: Partial<Record<keyof FormState, string>> = {};
  for (const field of REQUIRED) {
    if (!form[field].trim()) errors[field] = `${LABELS[field]} is required.`;
  }
  if (
    !CHECKOUT_OTP_BYPASS &&
    !errors.phone &&
    !isValidPhoneNumber(phoneCandidate(form.phone, phoneCountryCode))
  ) {
    errors.phone = "Enter a valid mobile number for order updates.";
  }
  if (form.email.trim() && !/^\S+@\S+\.\S+$/.test(form.email.trim())) {
    errors.email =
      "Enter a valid email address or leave this optional field blank.";
  }
  return errors;
}

type CouponQuote = {
  code: string;
  discountPercent: number;
  currency: string;
  subtotal: number;
  discountAmount: number;
  discountedSubtotal: number;
};
function toCheckoutDraft(
  form: FormState,
  paymentProvider: PaymentProvider,
  couponCode?: string,
  checkoutValidationFingerprint?: string,
  acknowledgedCartItemIds?: string[],
): CheckoutDraft {
  return {
    ...form,
    paymentProvider,
    ...(couponCode?.trim()
      ? { couponCode: couponCode.trim().toUpperCase() }
      : {}),
    ...(checkoutValidationFingerprint
      ? {
          checkoutValidationFingerprint,
          acknowledgedCartItemIds: [...(acknowledgedCartItemIds ?? [])].sort(),
        }
      : {}),
  };
}

function Steps({ current }: { current: 1 | 2 }) {
  const steps = ["Details", "Review"];
  return (
    <ol className="flex items-center gap-2" aria-label="Checkout progress">
      {steps.map((label, i) => {
        const n = (i + 1) as 1 | 2;
        const done = n < current;
        const active = n === current;
        return (
          <li key={label} className="flex items-center gap-2">
            {i > 0 && (
              <span
                className="h-px w-6 bg-slate-300 sm:w-10"
                aria-hidden="true"
              />
            )}
            <span
              aria-current={active ? "step" : undefined}
              className={cn(
                "flex items-center gap-2 text-sm font-medium",
                active
                  ? "text-brand-700"
                  : done
                    ? "text-emerald-700"
                    : "text-graphite-600",
              )}
            >
              <span
                className={cn(
                  "flex h-6 w-6 items-center justify-center rounded-full border text-xs font-bold",
                  active
                    ? "border-brand-600 bg-brand-600 text-white"
                    : done
                      ? "border-emerald-500 bg-emerald-500 text-white"
                      : "border-slate-400 bg-white text-graphite-600",
                )}
              >
                {done ? "✓" : n}
              </span>
              <span className="hidden sm:inline">{label}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Only worth showing when every shipment quotes the same window — mixing
 * "02 to 04" and "08 to 14" into one line would misrepresent the faster one.
 */
function commonLeadTime(quote: ShippingQuote | null): string | null {
  const times = (quote?.sellerQuotes ?? [])
    .map((q) => q.leadTime)
    .filter((t): t is string => Boolean(t));
  if (times.length === 0) return null;
  return times.every((t) => t === times[0]) ? times[0]! : null;
}

function SummaryCard({
  items,
  subtotal,
  currency,
  shippingQuote,
  shippingLoading,
  shippingError,
  paymentProvider,
  chargeCurrency,
  couponQuote,
}: {
  items: CartItem[];
  subtotal: number;
  currency: string | null;
  shippingQuote: ShippingQuote | null;
  shippingLoading: boolean;
  shippingError?: string | null;
  paymentProvider: PaymentProvider;
  chargeCurrency: string;
  couponQuote: CouponQuote | null;
}) {
  const { format, settlementCurrency } = useCurrency();
  const leadTime = commonLeadTime(shippingQuote);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-card sm:p-5">
      <h2 className="text-base font-bold text-slate-900">Order summary</h2>
      <p className="mt-1 text-xs text-graphite-600">
        {paymentProvider === "cod" ? (
          <>Pay in cash ({chargeCurrency}) when your parts are delivered.</>
        ) : (
          <>
            Charged in {chargeCurrency} via {providerLabel(paymentProvider)}.
            Merchant settlement is {settlementCurrency}.
          </>
        )}
      </p>
      <ul className="mt-3 space-y-2.5">
        {items.map((item) => (
          <li key={item.id} className="flex justify-between gap-3 text-sm">
            <span className="line-clamp-2 min-w-0 text-graphite-700">
              {item.quantity}× {item.sellerOffer.canonicalPart?.title || "Part"}
            </span>
            <span className="price shrink-0 text-sm">
              {format(
                item.sellerOffer.price * item.quantity,
                item.sellerOffer.currency,
              )}
            </span>
          </li>
        ))}
      </ul>
      <dl className="mt-4 space-y-2 border-t border-slate-100 pt-3 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-graphite-600">Subtotal</dt>
          <dd className="price text-sm">{format(subtotal, currency)}</dd>
        </div>
        {couponQuote && (
          <div className="flex justify-between gap-3 text-emerald-700">
            <dt>Coupon ({couponQuote.code})</dt>
            <dd className="price text-sm">
              -{format(couponQuote.discountAmount, couponQuote.currency)}
            </dd>
          </div>
        )}
        <div className="flex justify-between gap-3">
          <dt className="text-graphite-600">Shipping</dt>
          <dd className="text-right text-graphite-600">
            {shippingLoading
              ? "Calculating…"
              : shippingQuote
                ? shippingQuote.available && shippingQuote.shippingTotal != null
                  ? format(
                      shippingQuote.shippingTotal,
                      shippingQuote.currency || SETTLEMENT_CURRENCY,
                    )
                  : "Delivery unavailable"
                : "Enter country to estimate"}
          </dd>
        </div>
        {leadTime && (
          <div className="flex justify-between gap-3">
            <dt className="text-graphite-600">Est. delivery</dt>
            <dd className="text-right text-graphite-600">{leadTime}</dd>
          </div>
        )}
        {shippingQuote?.available && shippingQuote.totalAmount != null && (
          <div className="flex justify-between gap-3 border-t border-slate-100 pt-2">
            <dt className="font-semibold text-slate-900">Estimated total</dt>
            <dd className="price text-sm">
              {format(
                Math.max(
                  0,
                  shippingQuote.totalAmount -
                    (couponQuote?.discountAmount ?? 0),
                ),
                shippingQuote.currency ||
                  couponQuote?.currency ||
                  SETTLEMENT_CURRENCY,
              )}
            </dd>
          </div>
        )}
      </dl>
      {shippingError && !shippingQuote && (
        <p className="mt-2 text-xs text-amber-700" role="status">
          {shippingError}
        </p>
      )}
      <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-graphite-600">
        <TruckIcon className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
        Shipping is calculated in AED, then converted into your selected charge
        currency.
      </p>
      <ReturnsPolicyNote className="mt-2" />
    </div>
  );
}

export default function CheckoutPage() {
  return <CheckoutContent />;
}

function CheckoutContent() {
  const { cart, subtotal } = useCart();
  const { vehicles } = useGarage();
  const { user, authHeaders } = useAuth();
  const {
    format,
    currency: displayCurrency,
    settlementCurrency,
    ready: currencyReady,
  } = useCurrency();

  const [step, setStep] = useState<1 | 2>(1);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<
    Partial<Record<keyof FormState, string>>
  >({});
  const [checkoutValidation, setCheckoutValidation] =
    useState<CheckoutValidationResult | null>(null);
  const [acknowledgedLineIds, setAcknowledgedLineIds] = useState<Set<string>>(
    new Set(),
  );
  const [validationLoading, setValidationLoading] = useState(false);
  const [paymentProvider, setPaymentProvider] =
    useState<PaymentProvider>("stripe");
  const codOptions = useCashOnDeliveryOptions();
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [couponCode, setCouponCode] = useState("");
  const [couponQuote, setCouponQuote] = useState<CouponQuote | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [couponLoading, setCouponLoading] = useState(false);

  // Phone verification is shown just before "Place order" when the temporary
  // checkout bypass is disabled.
  const [showOtpPanel, setShowOtpPanel] = useState(false);
  const [checkoutSessionId, setCheckoutSessionId] = useState<string | null>(
    null,
  );
  const [idempotencyKey, setIdempotencyKey] = useState<string | null>(null);
  const [checkoutReady, setCheckoutReady] = useState(false);
  const [otpRequired, setOtpRequired] = useState(!CHECKOUT_OTP_BYPASS);
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [maskedPhone, setMaskedPhone] = useState<string | null>(null);
  const [accountExists, setAccountExists] = useState(false);
  const [phoneCountryCode, setPhoneCountryCode] = useState("+971");
  const [otpCode, setOtpCode] = useState("");
  const [otpSending, setOtpSending] = useState(false);
  const [otpResending, setOtpResending] = useState(false);
  const [otpVerifying, setOtpVerifying] = useState(false);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [otpCooldown, setOtpCooldown] = useState(0);
  // Verifying updates auth state asynchronously; placeOrder must run only
  // once that's landed so it sends the fresh token, not a stale closure.

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const timer = setTimeout(() => setOtpCooldown((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [otpCooldown]);

  const items = cart.items;
  const currency =
    items.find((i) => i.sellerOffer.currency)?.sellerOffer.currency ?? null;
  const selectedTamaraMarket = tamaraMarket(form.country);
  const checkoutCurrency =
    paymentProvider === "cod"
      ? "AED"
      : paymentProvider === "tamara" && selectedTamaraMarket
        ? selectedTamaraMarket.currency
        : displayCurrency;
  const checkoutCurrencyRef = useRef(checkoutCurrency);
  useEffect(() => {
    checkoutCurrencyRef.current = checkoutCurrency;
  }, [checkoutCurrency]);

  const {
    quote: shippingQuote,
    loading: shippingLoading,
    error: shippingError,
  } = useShippingQuote({
    cartId: cart.id,
    country: form.country,
    currency: checkoutCurrency,
    enabled: true,
    authHeaders,
  });

  const payableTotal =
    shippingQuote?.available && shippingQuote.totalAmount != null
      ? Math.max(
          0,
          shippingQuote.totalAmount - (couponQuote?.discountAmount ?? 0),
        )
      : (couponQuote?.discountedSubtotal ?? subtotal);
  const payableCurrency =
    shippingQuote?.currency || couponQuote?.currency || currency;
  // The cap is in AED; while another currency is shown the API checks it.
  const codReason = codUnavailableReason(
    codOptions,
    form.country,
    payableCurrency === "AED" ? payableTotal : null,
  );
  const codOffered = codOptions.enabled && isUaeCountryForCod(form.country);
  // Moving the delivery outside the UAE takes COD off the table.
  useEffect(() => {
    if (paymentProvider === "cod" && !codOffered) {
      setPaymentProvider("stripe");
      setCheckoutValidation(null);
    }
  }, [codOffered, paymentProvider]);
  // Shipments over the courier ceiling are rejected by processCheckout, so the
  // Pay button must be disabled rather than failing after the buyer commits.
  const freightSellers = (shippingQuote?.sellerQuotes ?? []).filter(
    (quote) => quote.requiresFreightQuote,
  );
  const unsupportedShipments = (shippingQuote?.sellerQuotes ?? []).filter(
    (quote) => !quote.available && !quote.requiresFreightQuote,
  );
  const shippingBlocked =
    shippingLoading || !shippingQuote?.available || freightSellers.length > 0;
  const missingAcknowledgmentIds =
    checkoutValidation?.requiredAcknowledgmentCartItemIds.filter(
      (itemId) => !acknowledgedLineIds.has(itemId),
    ) ?? [];
  const checkoutBlocked =
    shippingBlocked ||
    validationLoading ||
    !checkoutValidation ||
    checkoutValidation.blockingLineIds.length > 0 ||
    missingAcknowledgmentIds.length > 0;

  useEffect(() => {
    if (
      !currencyReady ||
      !checkoutReady ||
      !checkoutSessionId ||
      items.length === 0
    ) {
      return;
    }

    const ecommerceItems = items.flatMap((item) => {
      const product = item.sellerOffer.canonicalPart;
      if (!product?.id || !product.title) return [];
      return [
        {
          item_id: product.id,
          item_name: product.title,
          price: ecommerceMoney(
            convertAmount(
              Number(item.sellerOffer.price),
              item.sellerOffer.currency,
              checkoutCurrency,
            ),
          ),
          quantity: item.quantity,
        },
      ];
    });
    if (ecommerceItems.length === 0) return;

    pushBeginCheckoutOnce(checkoutSessionId, {
      currency: checkoutCurrency,
      value: ecommerceMoney(
        ecommerceItems.reduce(
          (sum, item) => sum + item.price * item.quantity,
          0,
        ),
      ),
      items: ecommerceItems,
    });
  }, [
    checkoutCurrency,
    checkoutReady,
    checkoutSessionId,
    currencyReady,
    items,
  ]);

  useEffect(() => {
    if (!cart.id || checkoutReady) return;
    let cancelled = false;
    const saved = loadCheckoutState(cart.id);
    if (saved) {
      // The cart selector is the latest explicit destination choice. A saved
      // checkout draft may belong to an earlier cart visit, so it must not
      // silently override the current shipping country.
      const savedCountry = getShippingCountry();
      const draft = savedCountry
        ? { ...saved.draft, country: savedCountry }
        : saved.draft;
      setForm(draft);
      setPaymentProvider(
        isPaymentProvider(draft.paymentProvider)
          ? draft.paymentProvider
          : "stripe",
      );
      setCouponCode(draft.couponCode ?? "");
      setCheckoutSessionId(saved.checkoutSessionId);
      setIdempotencyKey(saved.idempotencyKey);
      setMaskedPhone(saved.maskedPhone ?? null);
      setAccountExists(Boolean(saved.accountExists));
      const savedOtpRequired = CHECKOUT_OTP_BYPASS
        ? false
        : (saved.otpRequired ?? true);
      setOtpRequired(savedOtpRequired);
      setPhoneVerified(
        !savedOtpRequired ||
          (saved.phoneVerified &&
            Boolean(loadCheckoutToken(saved.checkoutSessionId))),
      );
      setCheckoutReady(true);
      return;
    }

    const initial = {
      ...EMPTY_FORM,
      name: user?.name || "",
      email: user?.email || "",
      country: getShippingCountry(),
    };
    setForm(initial);
    void createCheckoutSession(
      cart.id,
      toCheckoutDraft(initial, "stripe", ""),
      checkoutCurrencyRef.current,
    )
      .then(({ checkoutSessionId: sessionId, otpRequired: requiresOtp, advertising }) => {
        if (advertising) trackAdvertising(advertising, { once: true });
        if (cancelled) return;
        const key = crypto.randomUUID();
        const nextOtpRequired = requiresOtp ?? !CHECKOUT_OTP_BYPASS;
        setCheckoutSessionId(sessionId);
        setIdempotencyKey(key);
        setOtpRequired(nextOtpRequired);
        setPhoneVerified(!nextOtpRequired);
        saveCheckoutState(cart.id!, {
          checkoutSessionId: sessionId,
          idempotencyKey: key,
          phoneVerified: !nextOtpRequired,
          otpRequired: nextOtpRequired,
          draft: toCheckoutDraft(initial, "stripe", ""),
        });
      })
      .catch((error) => {
        if (!cancelled) {
          setServerError(
            error instanceof Error
              ? error.message
              : "Checkout could not start.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setCheckoutReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [cart.id, checkoutReady, user]);

  useEffect(() => {
    if (!cart.id || !checkoutSessionId || !idempotencyKey) return;
    const state = {
      checkoutSessionId,
      idempotencyKey,
      phoneVerified,
      otpRequired,
      maskedPhone: maskedPhone ?? undefined,
      accountExists,
      draft: toCheckoutDraft(
        form,
        paymentProvider,
        couponCode,
        checkoutValidation?.fingerprint,
        [...acknowledgedLineIds],
      ),
    };
    saveCheckoutState(cart.id, state);
    const timer = window.setTimeout(() => {
      void persistCheckoutDraft(checkoutSessionId, state.draft).catch(
        () => undefined,
      );
    }, 450);
    return () => window.clearTimeout(timer);
  }, [
    accountExists,
    acknowledgedLineIds,
    cart.id,
    checkoutValidation?.fingerprint,
    checkoutSessionId,
    form,
    idempotencyKey,
    maskedPhone,
    otpRequired,
    paymentProvider,
    phoneVerified,
  ]);

  useEffect(() => {
    if (form.country.trim()) setShippingCountry(form.country);
  }, [form.country]);

  const sellerGroups = useMemo(() => {
    const groups = new Map<string, { name: string; items: CartItem[] }>();
    for (const item of items) {
      const key = item.sellerOffer.shipmentLabel || "Shipment";
      const name = key;
      const group = groups.get(key) ?? { name, items: [] };
      group.items.push(item);
      groups.set(key, group);
    }
    return [...groups.values()];
  }, [items]);

  const setField =
    (field: keyof FormState) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      const value = e.target.value;
      if (field === "country") setShippingCountry(value);
      setForm((prev) => ({ ...prev, [field]: value }));
      setCheckoutValidation(null);
      setAcknowledgedLineIds(new Set());
      if (field === "phone" && phoneVerified && otpRequired) {
        setPhoneVerified(false);
        setMaskedPhone(null);
        setShowOtpPanel(false);
        if (checkoutSessionId) saveCheckoutToken(checkoutSessionId, "");
      }
      if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
    };

  const applyCoupon = async () => {
    const normalizedCode = couponCode.trim().toUpperCase();
    if (!normalizedCode) {
      setCouponQuote(null);
      setCouponError("Enter a coupon code first.");
      return;
    }
    setCouponCode(normalizedCode);
    setCheckoutValidation(null);
    setAcknowledgedLineIds(new Set());
    setCouponLoading(true);
    setCouponError(null);
    try {
      const response = await fetch(
        API_BASE_URL + "/checkout/" + cart.id + "/coupon",
        {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders() },
          body: JSON.stringify({
            code: normalizedCode,
            currency: checkoutCurrency,
          }),
        },
      );
      const data = await response.json();
      if (!response.ok) {
        throw new Error(
          data.message || "This coupon code is invalid or expired.",
        );
      }
      setCouponQuote(data as CouponQuote);
    } catch (error) {
      setCouponQuote(null);
      setCouponError(
        error instanceof Error
          ? error.message
          : "This coupon code is invalid or expired.",
      );
    } finally {
      setCouponLoading(false);
    }
  };

  useEffect(() => {
    if (
      !couponQuote ||
      !couponCode.trim() ||
      couponQuote.currency === checkoutCurrency
    ) {
      return;
    }
    void applyCoupon();
    // Re-quote only when the selected charge currency changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkoutCurrency]);
  const goToReview = async (e: FormEvent) => {
    e.preventDefault();
    const nextErrors = validate(form, phoneCountryCode);
    if (otpRequired && !phoneVerified)
      nextErrors.phone = "Verify this mobile number to continue.";
    if (paymentProvider === "tamara" && !tamaraMarket(form.country)) {
      nextErrors.country =
        "Tamara is available for UAE and Saudi Arabia deliveries.";
    }
    if (paymentProvider === "cod" && codReason) {
      nextErrors.country = codReason;
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      window.requestAnimationFrame(() => {
        const firstInvalid = document.querySelector<HTMLElement>(
          '[aria-invalid="true"]',
        );
        firstInvalid?.focus();
        firstInvalid?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
      return;
    }

    if (!cart.id || !checkoutSessionId) {
      setServerError("Checkout session is unavailable. Refresh and try again.");
      return;
    }

    const savedReview = loadCheckoutState(cart.id)?.draft;
    setValidationLoading(true);
    setServerError(null);
    setCheckoutValidation(null);
    setAcknowledgedLineIds(new Set());
    try {
      if (!otpRequired && !loadCheckoutToken(checkoutSessionId)) {
        const bypassResult = await requestCheckoutOtp(
          checkoutSessionId,
          phoneCandidate(form.phone, phoneCountryCode),
        );
        if (!bypassResult.checkoutToken) {
          throw new Error("Checkout identity could not be created.");
        }
        saveCheckoutToken(checkoutSessionId, bypassResult.checkoutToken);
      }

      const validation = await validateCheckout(
        cart.id,
        checkoutSessionId,
        authHeaders(),
        {
          shippingAddress: {
            line1: form.line1,
            line2: form.line2 || undefined,
            city: form.city,
            region: form.region || undefined,
            country: form.country,
            postalCode: form.postalCode || undefined,
          },
          chargeCurrency: checkoutCurrency,
          paymentProvider,
          couponCode: couponQuote?.code,
        },
      );
      setCheckoutValidation(validation);
      const savedAcknowledgments =
        savedReview?.checkoutValidationFingerprint === validation.fingerprint
          ? new Set(savedReview.acknowledgedCartItemIds ?? [])
          : new Set<string>();
      setAcknowledgedLineIds(
        new Set(
          validation.requiredAcknowledgmentCartItemIds.filter((itemId) =>
            savedAcknowledgments.has(itemId),
          ),
        ),
      );
      setStep(2);
      void trackCheckoutEvent("delivery_completed", checkoutSessionId);
      window.scrollTo({ top: 0 });
    } catch (error) {
      setCheckoutValidation(null);
      setAcknowledgedLineIds(new Set());
      setServerError(
        error instanceof Error
          ? error.message
          : "Could not validate this order. Review the details and try again.",
      );
    } finally {
      setValidationLoading(false);
    }
  };

  const placeOrder = async () => {
    if (
      !cart.id ||
      !checkoutSessionId ||
      !idempotencyKey ||
      (otpRequired && !phoneVerified)
    ) {
      setServerError(
        otpRequired
          ? "Verify your phone before placing the order."
          : "Enter your phone number before placing the order.",
      );
      return;
    }
    if (!checkoutValidation) {
      setServerError("Review this order again before placing it.");
      return;
    }
    if (
      checkoutValidation.blockingLineIds.length > 0 ||
      missingAcknowledgmentIds.length > 0
    ) {
      setServerError(
        "Resolve the item checks below before continuing to payment.",
      );
      return;
    }
    setSubmitting(true);
    setServerError(null);
    try {
      const submittedPhone = phoneCandidate(form.phone, phoneCountryCode);
      setAdvertisingCustomer({
        name: form.name,
        email: form.email,
        phone: submittedPhone,
        city: form.city,
        postalCode: form.postalCode,
        country: form.country,
      });
      if (!otpRequired) {
        const bypassResult = await requestCheckoutOtp(
          checkoutSessionId,
          submittedPhone,
        );
        if (!bypassResult.checkoutToken) {
          throw new Error("Checkout identity could not be created.");
        }
        saveCheckoutToken(checkoutSessionId, bypassResult.checkoutToken);
      }
      const res = await fetch(`${API_BASE_URL}/checkout/${cart.id}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders(),
          ...checkoutHeaders({
            checkoutSessionId,
            idempotencyKey,
            phoneVerified,
            maskedPhone: maskedPhone ?? undefined,
            accountExists,
            draft: toCheckoutDraft(
              form,
              paymentProvider,
              couponCode,
              checkoutValidation.fingerprint,
              [...acknowledgedLineIds],
            ),
          }),
        },
        body: JSON.stringify({
          name: form.name,
          email: form.email || undefined,
          phone: submittedPhone,
          paymentProvider,
          chargeCurrency: checkoutCurrency,
          couponCode: couponQuote?.code || undefined,
          validationId: checkoutValidation.validationId,
          acknowledgedCartItemIds: [...acknowledgedLineIds].sort(),
          shippingAddress: {
            line1: form.line1,
            line2: form.line2 || undefined,
            city: form.city,
            region: form.region || undefined,
            country: form.country,
            postalCode: form.postalCode,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok)
        throw new Error(data.message || "Checkout failed. Please try again.");

      storeOrder({
        id: data.order.id,
        orderNumber: data.order.orderNumber,
        checkoutSessionId,
        createdAt: data.order.createdAt || new Date().toISOString(),
        status: data.order.status || "PENDING_PAYMENT",
        paymentStatus: data.paymentIntent?.status || "PENDING",
        totalAmount: data.order.totalAmount,
        currency: data.order.currency,
        sellerOrders: data.order.sellerOrders,
        items,
        shippingAddress: {
          name: form.name,
          email: form.email || form.phone,
          line1: form.line1,
          line2: form.line2 || undefined,
          city: form.city,
          country: form.country,
          postalCode: form.postalCode || undefined,
        },
        vehicle:
          new Set(
            items
              .map((item) => item.intendedVehicleConfigId)
              .filter((configId): configId is string => Boolean(configId)),
          ).size === 1
            ? (vehicles.find(
                (vehicle) =>
                  vehicle.configId ===
                  items.find((item) => item.intendedVehicleConfigId)
                    ?.intendedVehicleConfigId,
              ) ?? null)
            : null,
      });
      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }
      throw new Error(
        paymentProvider === "cod"
          ? "Your order could not be confirmed. Please try again."
          : `${providerLabel(paymentProvider)} Checkout URL is missing.`,
      );
    } catch (err: unknown) {
      setCheckoutValidation(null);
      setAcknowledgedLineIds(new Set());
      setServerError(
        err instanceof Error
          ? err.message
          : "Checkout failed. Please try again.",
      );
      setSubmitting(false);
    }
  };

  // Runs after a successful verification re-renders with the fresh token,
  // so placeOrder's authHeaders() picks up the just-issued session.
  const startPhoneVerification = async () => {
    if (!checkoutSessionId) return;
    const candidate = phoneCandidate(form.phone, phoneCountryCode);
    if (!CHECKOUT_OTP_BYPASS && !isValidPhoneNumber(candidate)) {
      setErrors((previous) => ({
        ...previous,
        phone: "Enter a valid mobile number.",
      }));
      return;
    }
    setOtpSending(true);
    setOtpError(null);
    try {
      void trackCheckoutEvent("phone_entered", checkoutSessionId);
      const result = await requestCheckoutOtp(checkoutSessionId, candidate);
      setForm((previous) => ({ ...previous, phone: candidate }));
      setMaskedPhone(result.maskedPhone);
      if (result.verified && result.checkoutToken) {
        saveCheckoutToken(checkoutSessionId, result.checkoutToken);
        setPhoneVerified(true);
        setAccountExists(Boolean(result.accountExists));
        saveCheckoutAccountStatus(
          checkoutSessionId,
          Boolean(result.accountExists),
        );
        void trackCheckoutEvent("contact_completed", checkoutSessionId);
        setShowOtpPanel(false);
        setErrors((previous) => ({ ...previous, phone: undefined }));
        return;
      }
      setShowOtpPanel(true);
      setOtpCode("");
      setOtpCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : "Failed to send code");
    } finally {
      setOtpSending(false);
    }
  };

  const handleResendOtp = async () => {
    if (otpResending || otpCooldown > 0) return;
    setOtpResending(true);
    setOtpError(null);
    try {
      if (!checkoutSessionId) return;
      const result = await requestCheckoutOtp(checkoutSessionId, form.phone);
      setMaskedPhone(result.maskedPhone);
      setOtpCode("");
      setOtpCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : "Failed to resend");
    } finally {
      setOtpResending(false);
    }
  };

  const handlePlaceOrderClick = () => {
    void placeOrder();
  };

  const handleVerifyPhone = async () => {
    if (!checkoutSessionId || otpCode.length !== 6 || otpVerifying) return;
    setOtpVerifying(true);
    setOtpError(null);
    try {
      const result = await verifyCheckoutOtp(checkoutSessionId, otpCode);
      saveCheckoutToken(checkoutSessionId, result.checkoutToken);
      setPhoneVerified(true);
      setMaskedPhone(result.maskedPhone);
      setAccountExists(result.accountExists);
      saveCheckoutAccountStatus(checkoutSessionId, result.accountExists);
      void trackCheckoutEvent("contact_completed", checkoutSessionId);
      setShowOtpPanel(false);
      setErrors((previous) => ({ ...previous, phone: undefined }));
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : "Invalid code");
    } finally {
      setOtpVerifying(false);
    }
  };

  useEffect(() => {
    if (showOtpPanel && otpCode.length === 6) void handleVerifyPhone();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [otpCode, showOtpPanel]);

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-2xl gutter py-16">
        <EmptyState
          variant="page"
          icon={<CartIcon />}
          title="Nothing to check out"
          description="Your cart is empty. Add parts first, then come back here."
        >
          <Link href="/search" className={buttonClasses()}>
            Browse parts
          </Link>
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-content gutter py-8 sm:py-10">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Checkout
        </h1>
        <Steps current={step} />
      </div>

      <details className="mt-4 rounded-xl border border-slate-200 bg-white lg:hidden">
        <summary className="flex min-h-touch cursor-pointer items-center justify-between px-4 py-3 text-sm font-bold text-slate-900">
          <span>
            Order summary ·{" "}
            {items.reduce((sum, item) => sum + item.quantity, 0)} items
          </span>
          <span>{format(payableTotal, payableCurrency)}</span>
        </summary>
        <div className="border-t border-slate-100">
          <SummaryCard
            items={items}
            subtotal={subtotal}
            currency={currency}
            shippingQuote={shippingQuote}
            shippingLoading={shippingLoading}
            shippingError={shippingError}
            paymentProvider={paymentProvider}
            chargeCurrency={checkoutCurrency}
            couponQuote={couponQuote}
          />
        </div>
      </details>

      <div className="mt-6 grid grid-cols-1 items-start gap-8 lg:grid-cols-[1fr_340px]">
        {step === 1 ? (
          <form onSubmit={goToReview} noValidate className="space-y-6">
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-card sm:p-6">
              <h2 className="text-base font-semibold text-slate-900">
                Mobile number
              </h2>
              <p className="mt-1 text-sm text-graphite-600">
                {!otpRequired
                  ? "Enter your mobile number to continue."
                  : "Continue securely — no account or password required."}
              </p>
              <div className="mt-4 grid grid-cols-[minmax(128px,0.65fr)_minmax(0,1fr)] items-start gap-2 sm:grid-cols-[180px_1fr]">
                <Select
                  label="Country code"
                  value={phoneCountryCode}
                  disabled={phoneVerified && otpRequired}
                  onChange={(event) => setPhoneCountryCode(event.target.value)}
                >
                  {PHONE_COUNTRY_OPTIONS.map(
                    ({ code, dialCode, flag, name }) => (
                      <option key={code} value={dialCode}>
                        {flag} {name} ({dialCode})
                      </option>
                    ),
                  )}
                </Select>
                <Input
                  label="Mobile number"
                  autoComplete="tel"
                  type="tel"
                  inputMode="tel"
                  required
                  disabled={phoneVerified && otpRequired}
                  hint="Choose a country code or enter a full international number; formatting is recorded as entered"
                  value={form.phone}
                  onChange={setField("phone")}
                  error={errors.phone}
                />
              </div>
              {otpRequired && phoneVerified ? (
                <div className="mt-3 flex items-center justify-between gap-3 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">
                  <span className="font-semibold">Verified {maskedPhone}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setPhoneVerified(false);
                      setShowOtpPanel(false);
                      setOtpCode("");
                      if (checkoutSessionId)
                        saveCheckoutToken(checkoutSessionId, "");
                    }}
                    className="font-semibold underline underline-offset-2"
                  >
                    Change
                  </button>
                </div>
              ) : otpRequired && showOtpPanel ? (
                <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-sm text-graphite-700">
                    We sent a 6-digit code to{" "}
                    <span className="font-semibold text-slate-900">
                      {maskedPhone}
                    </span>
                    .
                  </p>
                  <div className="mt-4">
                    <OtpCodeInput
                      value={otpCode}
                      onChange={setOtpCode}
                      disabled={otpVerifying}
                      error={otpError}
                    />
                  </div>
                  <div className="mt-4 flex items-center justify-between text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setShowOtpPanel(false);
                        setOtpCode("");
                        setOtpError(null);
                      }}
                      className="font-semibold text-brand-700"
                    >
                      Change number
                    </button>
                    <button
                      type="button"
                      onClick={handleResendOtp}
                      disabled={otpResending || otpCooldown > 0}
                      className="font-semibold text-brand-700 disabled:text-graphite-400"
                    >
                      {otpResending
                        ? "Sending…"
                        : otpCooldown > 0
                          ? `Resend in 00:${String(otpCooldown).padStart(2, "0")}`
                          : "Resend code"}
                    </button>
                  </div>
                  {otpVerifying && (
                    <p
                      className="mt-3 text-xs font-medium text-brand-700"
                      role="status"
                    >
                      Verifying…
                    </p>
                  )}
                </div>
              ) : otpRequired ? (
                <Button
                  type="button"
                  size="lg"
                  fullWidth
                  className="mt-4 sm:w-auto"
                  loading={otpSending}
                  disabled={!checkoutReady || !checkoutSessionId}
                  onClick={() => void startPhoneVerification()}
                >
                  Continue securely
                </Button>
              ) : null}
            </section>

            {phoneVerified && (
              <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-card sm:p-6">
                <h2 className="text-base font-semibold text-slate-900">
                  Delivery contact
                </h2>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <Input
                    label="Full name"
                    autoComplete="name"
                    required
                    value={form.name}
                    onChange={setField("name")}
                    error={errors.name}
                  />
                  <Input
                    label="Email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    hint="Optional — for receipts and delivery updates"
                    value={form.email}
                    onChange={setField("email")}
                    error={errors.email}
                  />
                </div>
              </section>
            )}

            {phoneVerified && (
              <>
                <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-card sm:p-6">
                  <h2 className="text-base font-semibold text-slate-900">
                    Shipping address
                  </h2>
                  <div className="mt-4 grid grid-cols-1 gap-4">
                    <Input
                      label="Address line 1"
                      autoComplete="address-line1"
                      required
                      value={form.line1}
                      onChange={setField("line1")}
                      error={errors.line1}
                    />
                    <Input
                      label="Address line 2"
                      autoComplete="address-line2"
                      hint="Apartment, suite, unit — optional"
                      value={form.line2}
                      onChange={setField("line2")}
                    />
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <Input
                        label="City"
                        autoComplete="address-level2"
                        required
                        value={form.city}
                        onChange={setField("city")}
                        error={errors.city}
                      />
                      <Input
                        label="State / emirate / province"
                        autoComplete="address-level1"
                        value={form.region}
                        onChange={setField("region")}
                      />
                      <Input
                        label="Postal code"
                        autoComplete="postal-code"
                        value={form.postalCode}
                        onChange={setField("postalCode")}
                      />
                      <Select
                        label="Country"
                        required
                        value={form.country}
                        onChange={setField("country")}
                        hint="Choose the country where this delivery address is located. Shipping is recalculated when it changes."
                        error={errors.country}
                      >
                        <option value="" disabled>
                          Select country
                        </option>
                        {SHIPPING_COUNTRIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>
                </section>

                <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-card sm:p-6">
                  <h2 className="text-base font-semibold text-slate-900">
                    Payment
                  </h2>
                  <div
                    className={cn(
                      "mt-3 grid gap-3",
                      codOffered ? "sm:grid-cols-3" : "sm:grid-cols-2",
                    )}
                  >
                    {(
                      [
                        ...(codOffered
                          ? ([
                              [
                                "cod",
                                "Cash on delivery",
                                codReason ??
                                  "Pay the courier in cash when your parts arrive. UAE only.",
                              ],
                            ] as const)
                          : []),
                        ["stripe", "Card", "Pay securely with Stripe"],
                        ["tamara", "Tamara", "Split your payment with Tamara"],
                      ] as const
                    ).map(([value, title, description]) => (
                      <label
                        key={value}
                        className={cn(
                          "flex min-h-touch cursor-pointer items-start gap-3 rounded-xl border p-3",
                          paymentProvider === value
                            ? "border-brand-600 bg-brand-50"
                            : "border-slate-200 bg-white",
                          value === "cod" && codReason && "opacity-60",
                        )}
                      >
                        <input
                          type="radio"
                          name="paymentProvider"
                          value={value}
                          disabled={value === "cod" && Boolean(codReason)}
                          checked={paymentProvider === value}
                          onChange={() => {
                            setPaymentProvider(value);
                            setCheckoutValidation(null);
                            setAcknowledgedLineIds(new Set());
                          }}
                          className="mt-1"
                        />
                        <span>
                          <span className="block text-sm font-semibold text-slate-900">
                            {title}
                          </span>
                          <span className="mt-0.5 block text-xs text-graphite-600">
                            {description}
                          </span>
                        </span>
                      </label>
                    ))}
                  </div>
                  {paymentProvider === "tamara" && (
                    <p className="mt-2 text-xs text-graphite-600">
                      Available for UAE orders in AED and Saudi Arabia orders in
                      SAR.
                    </p>
                  )}
                </section>

                {/*
              Reverse-stacked on phones: the forward action sits above the
              back link so the thumb lands on "Review order", and both keep a
              full 44px target instead of sharing one cramped row.
            */}
                <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <Link
                    href="/cart"
                    className="inline-flex min-h-touch items-center justify-center gap-1.5 text-sm font-medium text-graphite-600 transition-colors hover:text-graphite-800 sm:justify-start"
                  >
                    <ArrowLeftIcon className="h-4 w-4" />
                    Back to cart
                  </Link>
                  <Button
                    type="submit"
                    size="lg"
                    fullWidth
                    className="sm:w-auto"
                  >
                    Review order
                  </Button>
                </div>
              </>
            )}
          </form>
        ) : (
          <div className="space-y-6">
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-card sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Shipping to
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {form.name}
                    <br />
                    {form.line1}
                    {form.line2 ? <>, {form.line2}</> : null}
                    <br />
                    {[form.city, form.postalCode]
                      .filter(Boolean)
                      .join(" ")}, {form.country}
                    <br />
                    <span className="text-graphite-600">{form.phone}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="shrink-0 text-sm font-semibold text-brand-600 transition-colors hover:text-brand-700"
                >
                  Edit
                </button>
              </div>
            </section>

            {sellerGroups.map((group) => (
              <section
                key={group.name}
                className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card"
                aria-label={`Shipment from ${group.name}`}
              >
                <header className="flex items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-4 py-3 sm:px-5">
                  <p className="flex min-w-0 items-center gap-2 text-sm font-semibold text-slate-900">
                    <StoreIcon className="h-4 w-4 shrink-0 text-slate-400" />
                    <span className="truncate">{group.name}</span>
                  </p>
                  <p className="flex shrink-0 items-center gap-1.5 text-xs text-graphite-600">
                    <TruckIcon className="h-3.5 w-3.5" />
                    Separate shipment
                  </p>
                </header>
                <ul className="divide-y divide-slate-100">
                  {group.items.map((item) => {
                    const decision = checkoutValidation?.lines.find(
                      (line) => line.cartItemId === item.id,
                    );
                    const acknowledged = acknowledgedLineIds.has(item.id);
                    return (
                      <li
                        key={item.id}
                        className="flex items-start justify-between gap-3 px-4 py-3.5 sm:gap-4 sm:px-5"
                      >
                        <div className="min-w-0 space-y-2">
                          <div>
                            <p className="line-clamp-2 text-sm font-medium text-slate-800">
                              {item.quantity}×{" "}
                              {item.sellerOffer.canonicalPart?.title || "Part"}
                            </p>
                            <p className="mt-0.5 text-xs text-graphite-600">
                              {(() => {
                                const c = humanize(
                                  item.sellerOffer.condition || "",
                                );
                                const pt = partTypeFromLegacy(
                                  item.sellerOffer.partSource ||
                                    item.sellerOffer.canonicalPart?.partSource,
                                  item.sellerOffer.partType ||
                                    item.sellerOffer.canonicalPart?.partType,
                                );
                                return (
                                  [
                                    partTypeLabel(pt),
                                    pt !== "GENUINE_OEM" ? c : null,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ") || null
                                );
                              })()}
                            </p>
                          </div>
                          <CartLineFitment
                            cartId={cart.id ?? undefined}
                            itemId={item.id}
                            partId={item.sellerOffer.canonicalPart?.id}
                            intendedVehicleConfigId={
                              item.intendedVehicleConfigId
                            }
                            fitmentStatus={decision?.fitmentStatus}
                            onChanged={() => {
                              setCheckoutValidation(null);
                              setAcknowledgedLineIds(new Set());
                            }}
                          />
                          {decision?.requiresAcknowledgment && (
                            <Checkbox
                              checked={acknowledged}
                              onChange={(event) =>
                                setAcknowledgedLineIds((current) => {
                                  const next = new Set(current);
                                  if (event.target.checked) next.add(item.id);
                                  else next.delete(item.id);
                                  return next;
                                })
                              }
                              label={
                                decision.fitmentStatus === "NO_VEHICLE"
                                  ? "I checked the part number or intended use and want to continue without a vehicle match."
                                  : "I understand fitment is not confirmed for this vehicle and still want this item."
                              }
                              description="This acknowledgment applies only to this cart item."
                            />
                          )}
                          {decision?.blockingReason && (
                            <p
                              className="text-xs font-medium text-red-700"
                              role="alert"
                            >
                              {decision.blockingReason === "FITMENT_CONFLICT"
                                ? "This item conflicts with its selected vehicle. Change the vehicle or remove the item."
                                : decision.blockingReason ===
                                    "INSUFFICIENT_STOCK"
                                  ? "There is not enough stock for this quantity. Update or remove this item."
                                  : decision.blockingReason ===
                                      "ITEM_UNAVAILABLE"
                                    ? "This offer is no longer available. Remove it to continue."
                                    : decision.shippingStatus ===
                                        "REQUIRES_QUOTE"
                                      ? "This shipment needs a freight quote before payment."
                                      : decision.shippingStatus ===
                                          "NEEDS_REVIEW"
                                        ? "This item needs a shipping specialist review before payment."
                                        : "Delivery is not available for this item and destination."}
                            </p>
                          )}
                        </div>
                        <span className="price shrink-0 text-sm">
                          {format(
                            item.sellerOffer.price * item.quantity,
                            item.sellerOffer.currency,
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-card sm:p-6">
              <h2 className="text-base font-semibold text-slate-900">
                Coupon code
              </h2>
              <p className="mt-1 text-sm text-graphite-600">
                Enter your coupon code to apply its discount before payment.
              </p>
              <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-start">
                <Input
                  label="Coupon code"
                  autoComplete="off"
                  value={couponCode}
                  onChange={(event) => {
                    setCouponCode(event.target.value);
                    setCouponQuote(null);
                    setCouponError(null);
                    setCheckoutValidation(null);
                    setAcknowledgedLineIds(new Set());
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      void applyCoupon();
                    }
                  }}
                  error={couponError || undefined}
                />
                <Button
                  type="button"
                  variant="secondary"
                  className="shrink-0 sm:mt-1"
                  loading={couponLoading}
                  disabled={!couponCode.trim()}
                  onClick={() => void applyCoupon()}
                >
                  Apply coupon
                </Button>
              </div>
              {couponQuote && (
                <p
                  className="mt-3 text-sm font-semibold text-emerald-700"
                  role="status"
                >
                  {couponQuote.code} applied — {couponQuote.discountPercent}%
                  off your item subtotal.
                </p>
              )}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-card">
              <h2 className="text-sm font-semibold text-slate-900">
                Fitment review
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                Vehicle selection is stored per item, so a mixed cart keeps each
                part&apos;s own intended vehicle. The active garage vehicle is
                never applied to every line automatically.
              </p>
              {checkoutValidation?.blockingLineIds.length ? (
                <p
                  className="mt-2 text-sm font-medium text-red-700"
                  role="alert"
                >
                  Resolve the item and delivery blocks shown above before
                  paying.
                </p>
              ) : missingAcknowledgmentIds.length > 0 ? (
                <p className="mt-2 text-sm text-amber-800" role="status">
                  Acknowledge the {missingAcknowledgmentIds.length} item
                  {missingAcknowledgmentIds.length === 1 ? "" : "s"} whose
                  fitment is not confirmed to continue.
                </p>
              ) : checkoutValidation ? (
                <p
                  className="mt-2 text-sm font-medium text-emerald-700"
                  role="status"
                >
                  Every item has a confirmed fitment or an item-specific
                  acknowledgment.
                </p>
              ) : (
                <p className="mt-2 text-sm text-amber-800" role="status">
                  Review this order again to refresh its server-side decisions.
                </p>
              )}
            </section>

            {serverError && (
              <div
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
                role="alert"
              >
                {serverError}
              </div>
            )}

            {shippingError && step === 2 && (
              <div
                className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
                role="status"
              >
                {shippingError}
              </div>
            )}

            {shippingQuote && step === 2 && (
              <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-card sm:p-6">
                <h2 className="text-base font-semibold text-slate-900">
                  Shipping estimate
                </h2>
                <p className="mt-1 text-sm text-graphite-600">
                  Estimated for {shippingQuote.destinationCountry}, split per
                  seller shipment.
                </p>
                <ul className="mt-4 space-y-2 text-sm">
                  {shippingQuote.sellerQuotes.map((quote) => (
                    <li
                      key={quote.shipmentNumber}
                      className="flex items-start justify-between gap-3"
                    >
                      <span className="min-w-0 text-graphite-700">
                        <span className="block">{quote.shipmentLabel}</span>
                        {quote.leadTime && !quote.requiresFreightQuote && (
                          <span className="mt-0.5 flex items-center gap-1 text-xs text-graphite-500">
                            <TruckIcon className="h-3 w-3 shrink-0" />
                            Est. delivery: {quote.leadTime}
                          </span>
                        )}
                      </span>
                      <span className="price shrink-0">
                        {quote.requiresFreightQuote
                          ? "Freight quote required"
                          : quote.available
                            ? format(quote.amount, shippingQuote.currency)
                            : "Unavailable"}
                      </span>
                    </li>
                  ))}
                </ul>
                {freightSellers.length > 0 && (
                  /* Checkout rejects these server-side, so warn here rather than
                     letting the buyer discover it on the Pay button. */
                  <div
                    className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
                    role="status"
                  >
                    <p className="font-semibold">
                      This order needs a freight quote
                    </p>
                    <p className="mt-1">
                      {freightSellers.length === 1
                        ? `${freightSellers[0]!.shipmentLabel} exceeds courier limits`
                        : `${freightSellers.length} shipments exceed courier limits`}
                      , so we price them manually instead of charging an
                      automatic rate.{" "}
                      <Link
                        href={`/support?category=FREIGHT_QUOTE&subject=${encodeURIComponent("Freight quote request")}`}
                        className="font-semibold underline underline-offset-2"
                      >
                        Request a freight quote
                      </Link>{" "}
                      and we&apos;ll come back with a price.
                    </p>
                  </div>
                )}
                {unsupportedShipments.length > 0 && (
                  <div
                    className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
                    role="status"
                  >
                    <p className="font-semibold">Delivery needs confirmation</p>
                    <p className="mt-1">
                      {unsupportedShipments.some(
                        (shipment) =>
                          shipment.availabilityReason ===
                          "SPECIAL_HANDLING_REVIEW",
                      )
                        ? "One or more items need a specialist shipping review. Request a shipping quote before ordering."
                        : "We don't have a priced delivery service for this destination. Request a shipping quote before ordering."}
                    </p>
                    <Link
                      href={`/support?category=FREIGHT_QUOTE&subject=${encodeURIComponent("Shipping quote request")}`}
                      className="mt-2 inline-flex font-semibold underline underline-offset-2"
                    >
                      Request a shipping quote
                    </Link>
                  </div>
                )}
              </section>
            )}

            <>
              <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex min-h-touch items-center justify-center gap-1.5 text-sm font-medium text-graphite-600 transition-colors hover:text-graphite-800 sm:justify-start"
                >
                  <ArrowLeftIcon className="h-4 w-4" />
                  Back to details
                </button>
                <Button
                  size="lg"
                  onClick={handlePlaceOrderClick}
                  loading={submitting || validationLoading}
                  disabled={checkoutBlocked}
                  fullWidth
                  className="sm:w-auto"
                >
                  {/* The full label runs to three lines in a 288px button, so
                        phones get the amount and desktops get the full sentence. */}
                  <span className="sm:hidden">
                    {shippingBlocked
                      ? "Delivery quote required"
                      : !checkoutValidation ||
                          checkoutValidation.blockingLineIds.length > 0
                        ? "Resolve item checks"
                        : missingAcknowledgmentIds.length > 0
                          ? "Acknowledge fitment"
                          : paymentProvider === "cod"
                            ? `Place order (cash on delivery)`
                            : `Pay ${format(payableTotal, payableCurrency)}`}
                  </span>
                  <span className="hidden sm:inline">
                    {shippingBlocked
                      ? "Confirm delivery before paying"
                      : !checkoutValidation ||
                          checkoutValidation.blockingLineIds.length > 0
                        ? "Resolve item checks before paying"
                        : missingAcknowledgmentIds.length > 0
                          ? "Acknowledge each fitment warning to continue"
                          : paymentProvider === "cod"
                            ? `Place order — pay ${format(payableTotal, payableCurrency)} on delivery`
                            : `Pay with ${providerLabel(paymentProvider)} — ${format(payableTotal, payableCurrency)}`}
                  </span>
                </Button>
              </div>

              <p className="flex items-start gap-2 text-xs leading-relaxed text-graphite-600">
                <ShieldCheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                {paymentProvider === "cod" ? (
                  <>
                    Your order is confirmed straight away. Pay the courier in
                    cash ({checkoutCurrency}) when it is delivered; we will
                    call or message you before delivery.
                  </>
                ) : (
                  <>
                    You&apos;ll be redirected to {providerLabel(paymentProvider)}{" "}
                    and charged in {checkoutCurrency}. Payment details stay with
                    the provider; PartsBazar360 settles in {settlementCurrency}.
                  </>
                )}
              </p>
            </>
          </div>
        )}

        <aside
          className="hidden lg:sticky lg:top-28 lg:block"
          aria-label="Order summary"
        >
          <SummaryCard
            items={items}
            subtotal={subtotal}
            currency={currency}
            shippingQuote={shippingQuote}
            shippingLoading={shippingLoading}
            shippingError={shippingError}
            paymentProvider={paymentProvider}
            chargeCurrency={checkoutCurrency}
            couponQuote={couponQuote}
          />
        </aside>
      </div>
    </div>
  );
}
