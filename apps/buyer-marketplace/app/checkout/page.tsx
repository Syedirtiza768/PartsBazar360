"use client";

import { randomId } from "@/lib/uuid";
import { setAdvertisingCustomer, trackAdvertising } from "@/lib/advertising";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  getCountries,
  getCountryCallingCode,
  isValidPhoneNumber,
  type CountryCode,
} from "libphonenumber-js";
import { CountryOptions } from "@/components/CountryOptions";
import { Button, buttonClasses } from "@repo/ui/button";
import { Input, Select, Checkbox } from "@repo/ui/field";
import { EmptyState } from "@repo/ui/empty-state";
import { CartIcon, CheckIcon, ChevronDownIcon } from "@repo/ui/icons";
import { Skeleton } from "@repo/ui/skeleton";
import { cn } from "@repo/ui/cn";
import { useCart, type CartItem } from "@/lib/cart-context";
import { useGarage } from "@/lib/garage-context";
import { useAuth } from "@/lib/auth-context";
import { API_BASE_URL } from "@/lib/api";
import { cartLineView, groupByShipment } from "@/lib/cart-line";
import { useCurrency } from "@/lib/currency-context";
import { leadTimeText } from "@/lib/format";
import { convertAmount } from "@/lib/currency";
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
} from "@/lib/shipping-destination";
import { useShippingQuote, type ShippingQuote } from "@/lib/use-shipping-quote";
import { tamaraMarket } from "@/lib/tamara";
import {
  codUnavailableReason,
  isPaymentProvider,
  isUaeCountry,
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
  line1: "Address",
  line2: "Address line 2",
  city: "City",
  region: "State or emirate",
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
    if (!form[field].trim()) errors[field] = `Enter your ${LABELS[field].toLowerCase()}.`;
  }
  if (
    !CHECKOUT_OTP_BYPASS &&
    !errors.phone &&
    !isValidPhoneNumber(phoneCandidate(form.phone, phoneCountryCode))
  ) {
    errors.phone = "Check the number. We send a code to it.";
  }
  if (form.email.trim() && !/^\S+@\S+\.\S+$/.test(form.email.trim())) {
    errors.email =
      "Check the email address, or leave it empty.";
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

const SECTION = "panel p-4 sm:p-6";

function OrderSummary({ items, subtotal, currency, quote, quoting, coupon, open }: {
  items: CartItem[];
  subtotal: number;
  currency: string | null;
  quote: ShippingQuote | null;
  quoting: boolean;
  coupon: CouponQuote | null;
  /** Folded into one line on a phone. */
  open?: boolean;
}) {
  const { format } = useCurrency();
  const count = items.reduce((sum, item) => sum + item.quantity, 0);
  const total = quote?.available && quote.totalAmount != null ? Math.max(0, quote.totalAmount - (coupon?.discountAmount ?? 0)) : null;
  const body = (
    <>
      <ul className="space-y-3">
        {items.map((item) => {
          const view = cartLineView(item);
          return (
            <li key={item.id} className="flex justify-between gap-4">
              <span className="min-w-0">
                <span className="block break-words" dir="auto">{item.quantity > 1 ? `${item.quantity} × ` : ""}{view.name}</span>
                {view.number && <span className="part-number ltr-isolate break-anywhere block text-sm text-graphite-600">{view.number}</span>}
              </span>
              <span className="price shrink-0">{format(item.sellerOffer.price * item.quantity, item.sellerOffer.currency)}</span>
            </li>
          );
        })}
      </ul>
      <dl className="mt-4 space-y-2 border-t border-slate-200 pt-4">
        <div className="flex justify-between gap-4"><dt>{count} {count === 1 ? "part" : "parts"}</dt><dd className="price">{format(subtotal, currency)}</dd></div>
        {coupon && (
          <div className="flex justify-between gap-4 text-emerald-800"><dt>Code {coupon.code}</dt><dd className="price">−{format(coupon.discountAmount, coupon.currency)}</dd></div>
        )}
        <div className="flex justify-between gap-4">
          <dt>Delivery</dt>
          <dd className="price">{quoting ? "Getting the price…" : quote?.available && quote.shippingTotal != null ? format(quote.shippingTotal, quote.currency) : quote ? "By quote" : "Choose a country"}</dd>
        </div>
        {total !== null && (
          <div className="flex items-baseline justify-between gap-4 border-t border-slate-200 pt-3 text-lg font-semibold"><dt>Total</dt><dd className="price text-xl">{format(total, quote!.currency)}</dd></div>
        )}
      </dl>
      <ReturnsPolicyNote className="mt-4" />
    </>
  );
  if (open) return <div className={SECTION}><h2 className="mb-4 text-lg font-semibold">Your order</h2>{body}</div>;
  return (
    <details className="panel group">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2 px-4 [&::-webkit-details-marker]:hidden">
        <span className="font-semibold">Your order, {count} {count === 1 ? "part" : "parts"}</span>
        <ChevronDownIcon className="h-4 w-4 transition-transform group-open:rotate-180" />
        <span className="price ms-auto text-lg">{total !== null ? format(total, quote!.currency) : format(subtotal, currency)}</span>
      </summary>
      <div className="border-t border-slate-200 p-4">{body}</div>
    </details>
  );
}

export default function CheckoutPage() {
  return <CheckoutContent />;
}

function CheckoutContent() {
  const { cart, subtotal, status: cartStatus, refresh: refreshCart } = useCart();
  const { vehicles } = useGarage();
  const { user, authHeaders } = useAuth();
  const {
    format,
    currency: displayCurrency,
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
  const [askToConfirm, setAskToConfirm] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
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
  const [phoneCountry, setPhoneCountry] = useState<CountryCode>("AE");
  // Several countries share a dial code, so the choice is kept as a country.
  const phoneCountryCode = `+${getCountryCallingCode(phoneCountry)}`;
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
  const codOffered = codOptions.enabled && isUaeCountry(form.country);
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
    checkoutValidation.blockingLineIds.length > 0;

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
        const key = randomId();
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
    couponCode,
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

  const shipments = groupByShipment(items);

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
  /** Asks the server to check stock, fit, delivery and price for this order. */
  const runValidation = async (): Promise<boolean> => {
    if (!cart.id || !checkoutSessionId) return false;
    const savedReview = loadCheckoutState(cart.id)?.draft;
    setValidationLoading(true);
    setValidationError(null);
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
      return true;
    } catch (error) {
      setCheckoutValidation(null);
      setAcknowledgedLineIds(new Set());
      setValidationError(
        error instanceof Error
          ? error.message
          : "We couldn't check this order. Try again.",
      );
      return false;
    } finally {
      setValidationLoading(false);
    }
  };


  // A new vehicle, code or a failed attempt makes the last check out of date.
  // Check again without sending the buyer back to the first step.
  useEffect(() => {
    if (step !== 2 || checkoutValidation || validationLoading || validationError || submitting || couponLoading) return;
    void runValidation();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, checkoutValidation, validationLoading, validationError, submitting, couponLoading]);

  const goToReview = async (e: FormEvent) => {
    e.preventDefault();
    const nextErrors = validate(form, phoneCountryCode);
    if (otpRequired && !phoneVerified)
      nextErrors.phone = "Confirm this number first.";
    if (paymentProvider === "tamara" && !tamaraMarket(form.country)) {
      nextErrors.country =
        "Tamara works for deliveries in the UAE and Saudi Arabia only.";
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
      setServerError("Checkout didn't start. Reload the page and try again.");
      return;
    }

    setServerError(null);
    if (!(await runValidation())) return;
    setStep(2);
    void trackCheckoutEvent("delivery_completed", checkoutSessionId);
    window.scrollTo({ top: 0 });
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
          ? "Confirm your mobile number first."
          : "Enter your mobile number first.",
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
        "One of your parts needs your attention first.",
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
    if (missingAcknowledgmentIds.length > 0) {
      setAskToConfirm(true);
      document.querySelector<HTMLInputElement>(`[data-confirm="${missingAcknowledgmentIds[0]}"] input`)?.focus();
      return;
    }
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
      <div className="mx-auto max-w-wide gutter pb-10 pt-4 lg:pb-16 lg:pt-10">
        <h1 className="page-title">Checkout</h1>
        <div className="mt-6">
          {cartStatus === "loading" ? (
            <div role="status" aria-label="Opening your order"><Skeleton className="h-48 w-full rounded-xl" /></div>
          ) : cartStatus === "error" ? (
            <EmptyState heading="h2" variant="page" icon={<CartIcon />} title="Your order didn't open" description="Your parts are still saved. Try again in a moment.">
              <Button onClick={() => void refreshCart()}>Try again</Button>
            </EmptyState>
          ) : (
            <EmptyState heading="h2" variant="page" icon={<CartIcon />} title="Your cart is empty" description="Add a part, then come back here.">
              <Link href="/search" className={buttonClasses()}>Browse parts</Link>
            </EmptyState>
          )}
        </div>
      </div>
    );
  }

  const summary = { items, subtotal, currency, quote: shippingQuote, quoting: shippingLoading, coupon: couponQuote };
  const payable = format(payableTotal, payableCurrency);
  const quoteHref = `/support?category=FREIGHT_QUOTE&subject=${encodeURIComponent("Delivery quote for my order")}`;
  const payOptions: Array<{ value: PaymentProvider; title: string; note: string; off: boolean }> = [
    { value: "stripe", title: "Card", note: "You pay on Stripe's page. We don't see your card number.", off: false },
    ...(codOffered ? [{ value: "cod" as const, title: "Cash on delivery", note: codReason ?? "Pay the courier in cash.", off: Boolean(codReason) }] : []),
    {
      value: "tamara",
      title: "Tamara",
      note: selectedTamaraMarket ? `Pay in parts, in ${selectedTamaraMarket.currency}.` : "For deliveries in the UAE and Saudi Arabia.",
      off: !selectedTamaraMarket,
    },
  ];
  // The UAE has no postal codes, and its city field covers the emirate.
  const noPostcodes = isUaeCountry(form.country);
  const blockedLines = checkoutValidation?.blockingLineIds.length ?? 0;
  const alert = (text: string) => <p role="alert" className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 font-medium text-red-800">{text}</p>;

  return (
    <div className="mx-auto max-w-wide gutter pb-10 pt-4 lg:pb-16 lg:pt-10">
      <h1 className="page-title">{step === 1 ? "Checkout" : "Check your order"}</h1>
      <p className="mt-1 text-graphite-700">
        {step === 1 ? "Step 1 of 2. You don't need an account." : "Step 2 of 2."}
      </p>

      <div className="mt-4 lg:hidden"><OrderSummary {...summary} /></div>

      <div className="mt-4 grid grid-cols-1 items-start gap-6 lg:mt-6 lg:grid-cols-[minmax(0,1fr)_23rem] lg:gap-10">
        {step === 1 ? (
          <form onSubmit={goToReview} noValidate className="space-y-4">
            <section aria-labelledby="phone-heading" className={SECTION}>
              <h2 id="phone-heading" className="text-lg font-semibold">Mobile number</h2>
              <p className="mt-1 text-graphite-700">
                {otpRequired ? "We text you a code to confirm it. The courier uses this number too." : "The courier uses this number."}
              </p>
              {otpRequired && phoneVerified ? (
                <p className="mt-3 flex flex-wrap items-center gap-x-4">
                  <span className="inline-flex items-center gap-2 font-medium text-emerald-800"><CheckIcon className="h-5 w-5" />{maskedPhone} confirmed</span>
                  <button
                    type="button"
                    onClick={() => {
                      setPhoneVerified(false);
                      setShowOtpPanel(false);
                      setOtpCode("");
                      if (checkoutSessionId) saveCheckoutToken(checkoutSessionId, "");
                    }}
                    className="text-link min-h-touch"
                  >
                    Change
                  </button>
                </p>
              ) : showOtpPanel && otpRequired ? (
                <div className="mt-3">
                  <p>Enter the 6 digits we sent to <span className="ltr-isolate font-semibold">{maskedPhone}</span>.</p>
                  <div className="mt-3">
                    <OtpCodeInput value={otpCode} onChange={setOtpCode} disabled={otpVerifying} error={otpError} />
                  </div>
                  <p role="status" className="text-graphite-700">{otpVerifying ? "Checking the code…" : ""}</p>
                  <p className="mt-1 flex flex-wrap gap-x-6">
                    <button type="button" onClick={handleResendOtp} disabled={otpResending || otpCooldown > 0} className="text-link min-h-touch disabled:text-graphite-600 disabled:no-underline">
                      {otpResending ? "Sending…" : otpCooldown > 0 ? `New code in ${otpCooldown} seconds` : "Send a new code"}
                    </button>
                    <button type="button" onClick={() => { setShowOtpPanel(false); setOtpCode(""); setOtpError(null); }} className="text-link min-h-touch">
                      Change number
                    </button>
                  </p>
                </div>
              ) : (
                <>
                  <div className="mt-3 grid items-start gap-3 sm:grid-cols-[14rem_minmax(0,1fr)]">
                    <Select label="Country code" value={phoneCountry} onChange={(event) => setPhoneCountry(event.target.value as CountryCode)}>
                      {PHONE_COUNTRY_OPTIONS.map(({ code, dialCode, name }) => <option key={code} value={code}>{name} ({dialCode})</option>)}
                    </Select>
                    <Input
                      label="Mobile number"
                      autoComplete="tel-national"
                      type="tel"
                      inputMode="tel"
                      required
                      value={form.phone}
                      onChange={setField("phone")}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" && otpRequired) {
                          event.preventDefault();
                          void startPhoneVerification();
                        }
                      }}
                      error={errors.phone}
                    />
                  </div>
                  {otpError && <p role="alert" className="mt-2 font-medium text-red-700">{otpError}</p>}
                  {otpRequired && (
                    <Button type="button" size="lg" className="mt-4 w-full sm:w-auto" loading={otpSending} disabled={!checkoutReady || !checkoutSessionId} onClick={() => void startPhoneVerification()}>
                      Text me a code
                    </Button>
                  )}
                </>
              )}
            </section>

            {phoneVerified && (
              <>
                <section aria-labelledby="address-heading" className={SECTION}>
                  <h2 id="address-heading" className="text-lg font-semibold">Delivery address</h2>
                  <div className="mt-3 grid gap-4 sm:grid-cols-2">
                    <Input label="Full name" autoComplete="name" required value={form.name} onChange={setField("name")} error={errors.name} />
                    <Input label="Email (optional)" type="email" inputMode="email" autoComplete="email" hint="For your receipt" value={form.email} onChange={setField("email")} error={errors.email} />
                    <Select label="Country" required value={form.country} onChange={setField("country")} error={errors.country} autoComplete="country-name">
                      <option value="" disabled>Choose country</option>
                      <CountryOptions />
                    </Select>
                    <Input label={noPostcodes ? "City or emirate" : "City"} autoComplete="address-level2" required value={form.city} onChange={setField("city")} error={errors.city} />
                    <div className="sm:col-span-2">
                      <Input label="Address" autoComplete="address-line1" required value={form.line1} onChange={setField("line1")} error={errors.line1} hint="Street and building" />
                    </div>
                    <div className="sm:col-span-2">
                      <Input label="Flat, office or landmark (optional)" autoComplete="address-line2" value={form.line2} onChange={setField("line2")} />
                    </div>
                    {(!noPostcodes || form.region) && <Input label="State or province (optional)" autoComplete="address-level1" value={form.region} onChange={setField("region")} />}
                    {(!noPostcodes || form.postalCode) && <Input label="Postal code (optional)" autoComplete="postal-code" value={form.postalCode} onChange={setField("postalCode")} />}
                  </div>
                </section>

                <fieldset className={SECTION}>
                  <legend className="float-start w-full text-lg font-semibold text-graphite-950">How you pay</legend>
                  <div className="clear-both divide-y divide-slate-200 pt-1">
                    {payOptions.map((option) => (
                      <label key={option.value} className={cn("flex min-h-16 items-center gap-3 py-3", option.off ? "text-graphite-600" : "cursor-pointer")}>
                        <input
                          type="radio"
                          name="paymentProvider"
                          value={option.value}
                          disabled={option.off}
                          checked={paymentProvider === option.value}
                          onChange={() => {
                            setPaymentProvider(option.value);
                            setCheckoutValidation(null);
                            setAcknowledgedLineIds(new Set());
                          }}
                          className="h-5 w-5 shrink-0 accent-[#075c60]"
                        />
                        <span>
                          <span className={cn("block font-semibold", !option.off && "text-graphite-950")}>{option.title}</span>
                          <span className="block text-sm text-graphite-700">{option.note}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              </>
            )}

            {serverError && alert(serverError)}
            {validationError && alert(validationError)}
            {phoneVerified && <Button type="submit" size="lg" fullWidth loading={validationLoading} className="sm:w-auto sm:min-w-64">Check my order</Button>}
            <p><Link href="/cart" className="text-link inline-flex min-h-touch items-center">Back to cart</Link></p>
          </form>
        ) : (
          <div className="space-y-4">
            <section aria-labelledby="to-heading" className={cn(SECTION, "flex items-start justify-between gap-4")}>
              <div className="min-w-0">
                <h2 id="to-heading" className="text-lg font-semibold">Delivery and payment</h2>
                <address className="mt-2 break-words not-italic text-graphite-800">
                  {form.name}<br />
                  {[form.line1, form.line2].filter(Boolean).join(", ")}<br />
                  {[form.city, form.region, form.postalCode].filter(Boolean).join(", ")}, {form.country}<br />
                  <span className="ltr-isolate">{form.phone}</span>
                </address>
                <p className="mt-2 text-graphite-800">
                  {paymentProvider === "cod" ? "Cash on delivery" : paymentProvider === "tamara" ? "Tamara" : "Card"}
                </p>
              </div>
              <button type="button" onClick={() => setStep(1)} className="text-link min-h-touch shrink-0">Change</button>
            </section>

            {shipments.map((group) => {
              const delivery = shippingQuote?.sellerQuotes.find((entry) => entry.shipmentLabel === group.name);
              return (
                <section key={group.name} aria-label={group.name} className="panel">
                  <header className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-slate-200 px-4 py-3 sm:px-6">
                    <h2 className="text-base font-semibold">{shipments.length > 1 ? group.name : "Your parts"}</h2>
                    {delivery && (
                      <p className="text-sm text-graphite-700">
                        {delivery.available && !delivery.requiresFreightQuote
                          ? [`Delivery ${format(delivery.amount, shippingQuote?.currency)}`, leadTimeText(delivery.leadTime)].filter(Boolean).join(", ")
                          : "Delivery by quote"}
                      </p>
                    )}
                  </header>
                  <ul className="divide-y divide-slate-200">
                    {group.items.map((item) => {
                      const view = cartLineView(item);
                      const decision = checkoutValidation?.lines.find((line) => line.cartItemId === item.id);
                      return (
                        <li key={item.id} className="px-4 py-4 sm:px-6">
                          <div className="flex items-start justify-between gap-4">
                            <div className="min-w-0">
                              <h3 className="break-words font-semibold leading-snug" dir="auto">{item.quantity > 1 ? `${item.quantity} × ` : ""}{view.name}</h3>
                              {view.number && <p className="part-number ltr-isolate break-anywhere mt-0.5 text-sm">{view.number}</p>}
                              {view.summary && <p className="mt-0.5 text-sm text-graphite-700">{view.summary}</p>}
                            </div>
                            <span className="price shrink-0">{format(item.sellerOffer.price * item.quantity, item.sellerOffer.currency)}</span>
                          </div>
                          <div className="mt-2">
                            <CartLineFitment
                              cartId={cart.id ?? undefined}
                              itemId={item.id}
                              partId={item.sellerOffer.canonicalPart?.id}
                              intendedVehicleConfigId={item.intendedVehicleConfigId}
                              fitmentStatus={decision?.fitmentStatus}
                              onChanged={() => {
                                setCheckoutValidation(null);
                                setAcknowledgedLineIds(new Set());
                              }}
                            />
                          </div>
                          {decision?.requiresAcknowledgment && (
                            <div data-confirm={item.id} className={cn("mt-2 rounded-lg border bg-canvas p-3", askToConfirm && !acknowledgedLineIds.has(item.id) ? "border-red-600" : "border-transparent")}>
                              <Checkbox
                                checked={acknowledgedLineIds.has(item.id)}
                                onChange={(event) =>
                                  setAcknowledgedLineIds((current) => {
                                    const next = new Set(current);
                                    if (event.target.checked) next.add(item.id);
                                    else next.delete(item.id);
                                    return next;
                                  })
                                }
                                label={view.number ? `${view.number} matches the number on my part` : "I checked that this is the right part"}
                              />
                              {askToConfirm && !acknowledgedLineIds.has(item.id) && <p role="alert" className="mt-1 text-sm font-medium text-red-700">Tick this box to go on.</p>}
                            </div>
                          )}
                          {decision?.blockingReason && (
                            <p role="alert" className="mt-2 font-medium text-red-700">
                              {decision.blockingReason === "FITMENT_CONFLICT"
                                ? "This part doesn't fit the vehicle you chose. Change the vehicle, or remove the part from your cart."
                                : decision.blockingReason === "INSUFFICIENT_STOCK" && item.quantity > 1
                                  ? "There are fewer in stock than you asked for. Change the quantity in your cart."
                                  : decision.blockingReason === "ITEM_UNAVAILABLE" || decision.blockingReason === "INSUFFICIENT_STOCK"
                                    ? "This part has just sold. Remove it from your cart to go on."
                                    : decision.shippingStatus === "REQUIRES_QUOTE" || decision.shippingStatus === "NEEDS_REVIEW"
                                      ? "This part needs a delivery quote before you order."
                                      : `We don't deliver this part to ${form.country}.`}
                              <Link href="/cart" className="text-link mt-1 flex min-h-touch w-fit items-center">Change your cart</Link>
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}

            <details className="panel group" open={Boolean(couponQuote || couponError) || undefined}>
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between px-4 font-semibold sm:px-6 [&::-webkit-details-marker]:hidden">
                {couponQuote ? `Code ${couponQuote.code} takes off ${format(couponQuote.discountAmount, couponQuote.currency)}` : "I have a discount code"}
                <ChevronDownIcon className="h-4 w-4 transition-transform group-open:rotate-180" />
              </summary>
              <div className="flex flex-col gap-3 px-4 pb-4 sm:flex-row sm:items-end sm:px-6">
                <Input
                  label="Discount code"
                  autoComplete="off"
                  value={couponCode}
                  onChange={(event) => {
                    setCouponCode(event.target.value);
                    setCouponError(null);
                    // Only a code that was in use changes the order.
                    if (couponQuote) {
                      setCouponQuote(null);
                      setCheckoutValidation(null);
                      setAcknowledgedLineIds(new Set());
                    }
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      void applyCoupon();
                    }
                  }}
                  error={couponError || undefined}
                />
                <Button type="button" variant="outline" className="shrink-0" loading={couponLoading} disabled={!couponCode.trim()} onClick={() => void applyCoupon()}>
                  Use code
                </Button>
              </div>
            </details>

            {serverError && alert(serverError)}
            {validationError && alert(validationError)}
            {shippingError && !shippingQuote && alert("The delivery price isn't loading. Try again in a moment.")}
            {(freightSellers.length > 0 || unsupportedShipments.length > 0) && !shippingLoading && (
              <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-amber-950">
                We need to price this delivery ourselves before you pay. <Link href={quoteHref} className="font-semibold underline underline-offset-4">Get a delivery quote</Link>
              </p>
            )}

            {/* On a phone the order button stays at the bottom of the screen. */}
            <div className="max-lg:-gutter max-lg:sticky max-lg:bottom-0 max-lg:z-sticky max-lg:border-t max-lg:border-slate-300 max-lg:bg-canvas-raised max-lg:gutter max-lg:pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] max-lg:pt-2">
              {validationError ? (
                <Button size="lg" fullWidth className="sm:w-auto sm:min-w-64" loading={validationLoading} onClick={() => void runValidation()}>Check again</Button>
              ) : (
                <Button size="lg" fullWidth className="sm:w-auto sm:min-w-64" onClick={handlePlaceOrderClick} loading={submitting || validationLoading} disabled={checkoutBlocked}>
                  {blockedLines > 0
                    ? "Fix the part above first"
                    : shippingBlocked
                      ? shippingLoading ? "Getting the delivery price…" : "Delivery quote needed"
                      : paymentProvider === "cod"
                          ? `Order now, pay ${payable} in cash`
                          : `Pay ${payable}`}
                </Button>
              )}
            </div>
            <p className="text-sm text-graphite-700">
              {paymentProvider === "cod"
                ? "We call or message you before delivery."
                : `${providerLabel(paymentProvider)} opens next, and you pay in ${checkoutCurrency}.`}
            </p>
          </div>
        )}

        <aside aria-label="Your order" className="hidden lg:sticky lg:top-36 lg:block"><OrderSummary {...summary} open /></aside>
      </div>
    </div>
  );
}
