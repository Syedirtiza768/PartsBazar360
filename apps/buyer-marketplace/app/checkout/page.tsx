"use client";

import { ltr, withNodes } from "@/lib/i18n/rich";
import { randomId } from "@/lib/uuid";
import { setAdvertisingCustomer, trackAdvertising } from "@/lib/advertising";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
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
import { cartLineView, groupByShipment, shipmentName } from "@/lib/cart-line";
import { useCurrency } from "@/lib/currency-context";
import { leadTimeText } from "@/lib/format";
import type { Lang, MessageKey, T } from "@/lib/i18n";
import { useLang, useT } from "@/lib/i18n/client";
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

/** The fields an order can't go without, and what each says when it is empty. */
const REQUIRED: Array<[keyof FormState, MessageKey]> = [
  ["name", "checkout.enterName"],
  ["phone", "checkout.enterPhone"],
  ["line1", "checkout.enterAddress"],
  ["city", "checkout.enterCity"],
  ["country", "checkout.enterCountry"],
];

/** Sending a new code invalidates the previous one, so throttle resends. */
const RESEND_COOLDOWN_SECONDS = 45;
const CHECKOUT_OTP_BYPASS = process.env.NEXT_PUBLIC_CHECKOUT_OTP_BYPASS === "1";
/** Countries for the dial code, named and sorted in the buyer's language. */
function phoneCountryOptions(lang: Lang) {
  const regionNames = new Intl.DisplayNames([lang], { type: "region" });
  return getCountries()
    .map((code) => ({
      code,
      dialCode: "+" + getCountryCallingCode(code),
      name: regionNames.of(code) ?? code,
      flag: code
        .split("")
        .map((letter) => String.fromCodePoint(letter.charCodeAt(0) + 127397))
        .join(""),
    }))
    .sort((left, right) => (lang === "en" ? left.name.localeCompare(right.name) : left.name.localeCompare(right.name, lang)));
}
const PHONE_COUNTRY_OPTIONS = { en: phoneCountryOptions("en"), ar: phoneCountryOptions("ar") };

/** "Delivery AED 25.00, 2 to 4 business days": the price, and how long it takes when the courier says. */
function deliveryLine(t: T, amount: string, leadTime: string | null): ReactNode {
  return leadTime
    ? withNodes(t("checkout.deliveryAmountLeadTime"), { amount: ltr(amount), leadTime: <bdi>{leadTime}</bdi> })
    : withNodes(t("checkout.deliveryAmount"), { amount: ltr(amount) });
}

function phoneCandidate(phone: string, countryCode: string): string {
  const trimmed = phone.trim();
  if (trimmed.startsWith("+")) return trimmed;
  return countryCode + trimmed.replace(/\D/g, "").replace(/^0/, "");
}

function validate(
  form: FormState,
  phoneCountryCode: string,
  t: T,
): Partial<Record<keyof FormState, string>> {
  const errors: Partial<Record<keyof FormState, string>> = {};
  for (const [field, message] of REQUIRED) {
    if (!form[field].trim()) errors[field] = t(message);
  }
  if (
    !CHECKOUT_OTP_BYPASS &&
    !errors.phone &&
    !isValidPhoneNumber(phoneCandidate(form.phone, phoneCountryCode))
  ) {
    errors.phone = t("checkout.checkNumber");
  }
  if (form.email.trim() && !/^\S+@\S+\.\S+$/.test(form.email.trim())) {
    errors.email = t("checkout.checkEmail");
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
  const t = useT();
  const count = items.reduce((sum, item) => sum + item.quantity, 0);
  const total = quote?.available && quote.totalAmount != null ? Math.max(0, quote.totalAmount - (coupon?.discountAmount ?? 0)) : null;
  const body = (
    <>
      <ul className="space-y-3">
        {items.map((item) => {
          const view = cartLineView(item, t);
          return (
            <li key={item.id} className="flex justify-between gap-4">
              <span className="min-w-0">
                <span className="block break-words" dir="auto">{item.quantity > 1 ? `${item.quantity} × ` : ""}{view.name}</span>
                {view.number && <span className="part-number ltr-isolate break-anywhere block text-sm text-graphite-600">{view.number}</span>}
              </span>
              <span className="price shrink-0">{ltr(format(item.sellerOffer.price * item.quantity, item.sellerOffer.currency))}</span>
            </li>
          );
        })}
      </ul>
      <dl className="mt-4 space-y-2 border-t border-slate-200 pt-4">
        <div className="flex justify-between gap-4"><dt>{t(count === 1 ? "checkout.partsCountOne" : "checkout.partsCountMany", { n: count })}</dt><dd className="price">{ltr(format(subtotal, currency))}</dd></div>
        {coupon && (
          <div className="flex justify-between gap-4 text-emerald-800"><dt>{t("checkout.summaryCode", { code: coupon.code })}</dt><dd className="price">{ltr(<>−{format(coupon.discountAmount, coupon.currency)}</>)}</dd></div>
        )}
        <div className="flex justify-between gap-4">
          <dt>{t("common.delivery")}</dt>
          <dd className="price">{quoting ? t("checkout.gettingPrice") : quote?.available && quote.shippingTotal != null ? ltr(format(quote.shippingTotal, quote.currency)) : quote ? t("checkout.byQuote") : t("checkout.chooseCountry")}</dd>
        </div>
        {total !== null && (
          <div className="flex items-baseline justify-between gap-4 border-t border-slate-200 pt-3 text-lg font-semibold"><dt>{t("common.total")}</dt><dd className="price text-xl">{ltr(format(total, quote!.currency))}</dd></div>
        )}
      </dl>
      <ReturnsPolicyNote className="mt-4" />
    </>
  );
  if (open) return <div className={SECTION}><h2 className="mb-4 text-lg font-semibold">{t("checkout.yourOrder")}</h2>{body}</div>;
  return (
    <details className="panel group">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2 px-4 [&::-webkit-details-marker]:hidden">
        <span className="font-semibold">{t(count === 1 ? "checkout.yourOrderCountOne" : "checkout.yourOrderCountMany", { n: count })}</span>
        <ChevronDownIcon className="h-4 w-4 transition-transform group-open:rotate-180" />
        <span className="price ms-auto text-lg">{ltr(total !== null ? format(total, quote!.currency) : format(subtotal, currency))}</span>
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
  const t = useT();
  const lang = useLang();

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
    t,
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
      t,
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
              : t("checkout.couldNotStart"),
          );
        }
      })
      .finally(() => {
        if (!cancelled) setCheckoutReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [cart.id, checkoutReady, user, t]);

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
      void persistCheckoutDraft(checkoutSessionId, state.draft, t).catch(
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
    t,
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
      setCouponError(t("checkout.couponEnterFirst"));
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
          data.message || t("checkout.couponInvalid"),
        );
      }
      setCouponQuote(data as CouponQuote);
    } catch (error) {
      setCouponQuote(null);
      setCouponError(
        error instanceof Error
          ? error.message
          : t("checkout.couponInvalid"),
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
          t,
        );
        if (!bypassResult.checkoutToken) {
          throw new Error(t("checkout.identityFailed"));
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
        t,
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
          : t("checkout.validationFailed"),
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
    const nextErrors = validate(form, phoneCountryCode, t);
    if (otpRequired && !phoneVerified)
      nextErrors.phone = t("checkout.confirmNumberFirst");
    if (paymentProvider === "tamara" && !tamaraMarket(form.country)) {
      nextErrors.country = t("checkout.tamaraCountriesOnly");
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
      setServerError(t("checkout.didNotStart"));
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
          ? t("checkout.confirmMobileFirst")
          : t("checkout.enterMobileFirst"),
      );
      return;
    }
    if (!checkoutValidation) {
      setServerError(t("checkout.reviewAgain"));
      return;
    }
    if (
      checkoutValidation.blockingLineIds.length > 0 ||
      missingAcknowledgmentIds.length > 0
    ) {
      setServerError(t("checkout.partNeedsAttention"));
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
          t,
        );
        if (!bypassResult.checkoutToken) {
          throw new Error(t("checkout.identityFailed"));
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
        throw new Error(data.message || t("checkout.failed"));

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
          ? t("checkout.orderNotConfirmed")
          : t("checkout.providerUrlMissing", { provider: providerLabel(paymentProvider, t) }),
      );
    } catch (err: unknown) {
      setCheckoutValidation(null);
      setAcknowledgedLineIds(new Set());
      setServerError(
        err instanceof Error
          ? err.message
          : t("checkout.failed"),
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
        phone: t("checkout.enterValidMobile"),
      }));
      return;
    }
    setOtpSending(true);
    setOtpError(null);
    try {
      void trackCheckoutEvent("phone_entered", checkoutSessionId);
      const result = await requestCheckoutOtp(checkoutSessionId, candidate, t);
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
      setOtpError(err instanceof Error ? err.message : t("checkout.codeSendFailed"));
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
      const result = await requestCheckoutOtp(checkoutSessionId, form.phone, t);
      setMaskedPhone(result.maskedPhone);
      setOtpCode("");
      setOtpCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : t("checkout.codeResendFailed"));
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
      const result = await verifyCheckoutOtp(checkoutSessionId, otpCode, t);
      saveCheckoutToken(checkoutSessionId, result.checkoutToken);
      setPhoneVerified(true);
      setMaskedPhone(result.maskedPhone);
      setAccountExists(result.accountExists);
      saveCheckoutAccountStatus(checkoutSessionId, result.accountExists);
      void trackCheckoutEvent("contact_completed", checkoutSessionId);
      setShowOtpPanel(false);
      setErrors((previous) => ({ ...previous, phone: undefined }));
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : t("checkout.codeInvalid"));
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
        <h1 className="page-title">{t("checkout.checkout")}</h1>
        <div className="mt-6">
          {cartStatus === "loading" ? (
            <div role="status" aria-label={t("checkout.orderOpening")}><Skeleton className="h-48 w-full rounded-xl" /></div>
          ) : cartStatus === "error" ? (
            <EmptyState heading="h2" variant="page" icon={<CartIcon />} title={t("checkout.orderDidNotOpen")} description={t("checkout.partsStillSaved")}>
              <Button onClick={() => void refreshCart()}>{t("common.tryAgain")}</Button>
            </EmptyState>
          ) : (
            <EmptyState heading="h2" variant="page" icon={<CartIcon />} title={t("checkout.cartEmpty")} description={t("checkout.addPartThenReturn")}>
              <Link href="/search" className={buttonClasses()}>{t("checkout.browseParts")}</Link>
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
    { value: "stripe", title: t("checkout.payCard"), note: t("checkout.payCardNote"), off: false },
    ...(codOffered ? [{ value: "cod" as const, title: t("checkout.payCod"), note: codReason ?? t("checkout.payCodNote"), off: Boolean(codReason) }] : []),
    {
      value: "tamara",
      title: "Tamara",
      note: selectedTamaraMarket ? t("checkout.payTamaraNote", { currency: selectedTamaraMarket.currency }) : t("checkout.payTamaraCountries"),
      off: !selectedTamaraMarket,
    },
  ];
  // The UAE has no postal codes, and its city field covers the emirate.
  const noPostcodes = isUaeCountry(form.country);
  const blockedLines = checkoutValidation?.blockingLineIds.length ?? 0;
  const alert = (text: string) => <p role="alert" className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 font-medium text-red-800">{text}</p>;

  return (
    <div className="mx-auto max-w-wide gutter pb-10 pt-4 lg:pb-16 lg:pt-10">
      <h1 className="page-title">{step === 1 ? t("checkout.checkout") : t("checkout.checkYourOrder")}</h1>
      <p className="mt-1 text-graphite-700">
        {step === 1 ? t("checkout.step1") : t("checkout.step2")}
      </p>

      <div className="mt-4 lg:hidden"><OrderSummary {...summary} /></div>

      <div className="mt-4 grid grid-cols-1 items-start gap-6 lg:mt-6 lg:grid-cols-[minmax(0,1fr)_23rem] lg:gap-10">
        {step === 1 ? (
          <form onSubmit={goToReview} noValidate className="space-y-4">
            <section aria-labelledby="phone-heading" className={SECTION}>
              <h2 id="phone-heading" className="text-lg font-semibold">{t("checkout.mobileNumber")}</h2>
              <p className="mt-1 text-graphite-700">
                {otpRequired ? t("checkout.phoneIntroOtp") : t("checkout.phoneIntro")}
              </p>
              {otpRequired && phoneVerified ? (
                <p className="mt-3 flex flex-wrap items-center gap-x-4">
                  <span className="inline-flex items-center gap-2 font-medium text-emerald-800"><CheckIcon className="h-5 w-5" /><span>{withNodes(t("checkout.phoneConfirmed"), { phone: ltr(maskedPhone) })}</span></span>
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
                    {t("checkout.change")}
                  </button>
                </p>
              ) : showOtpPanel && otpRequired ? (
                <div className="mt-3">
                  <p>{withNodes(t("checkout.enterDigitsSentTo"), { phone: <span className="ltr-isolate font-semibold">{maskedPhone}</span> })}</p>
                  <div className="mt-3">
                    <OtpCodeInput value={otpCode} onChange={setOtpCode} disabled={otpVerifying} error={otpError} />
                  </div>
                  <p role="status" className="text-graphite-700">{otpVerifying ? t("checkout.checkingCode") : ""}</p>
                  <p className="mt-1 flex flex-wrap gap-x-6">
                    <button type="button" onClick={handleResendOtp} disabled={otpResending || otpCooldown > 0} className="text-link min-h-touch disabled:text-graphite-600 disabled:no-underline">
                      {otpResending ? t("checkout.sending") : otpCooldown > 0 ? t("checkout.newCodeIn", { seconds: otpCooldown }) : t("checkout.sendNewCode")}
                    </button>
                    <button type="button" onClick={() => { setShowOtpPanel(false); setOtpCode(""); setOtpError(null); }} className="text-link min-h-touch">
                      {t("checkout.changeNumber")}
                    </button>
                  </p>
                </div>
              ) : (
                <>
                  <div className="mt-3 grid items-start gap-3 sm:grid-cols-[14rem_minmax(0,1fr)]">
                    <Select label={t("checkout.countryCode")} value={phoneCountry} onChange={(event) => setPhoneCountry(event.target.value as CountryCode)}>
                      {PHONE_COUNTRY_OPTIONS[lang].map(({ code, dialCode, name }) => <option key={code} value={code}>{t("checkout.phoneCountryOption", { name, dialCode })}</option>)}
                    </Select>
                    <Input
                      label={t("checkout.mobileNumber")}
                      autoComplete="tel-national"
                      type="tel"
                      inputMode="tel"
                      dir="ltr"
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
                      {t("checkout.textMeCode")}
                    </Button>
                  )}
                </>
              )}
            </section>

            {phoneVerified && (
              <>
                <section aria-labelledby="address-heading" className={SECTION}>
                  <h2 id="address-heading" className="text-lg font-semibold">{t("checkout.deliveryAddress")}</h2>
                  <div className="mt-3 grid gap-4 sm:grid-cols-2">
                    <Input label={t("checkout.fullName")} autoComplete="name" required value={form.name} onChange={setField("name")} error={errors.name} />
                    <Input label={t("checkout.emailOptional")} type="email" inputMode="email" autoComplete="email" hint={t("checkout.emailHint")} value={form.email} onChange={setField("email")} error={errors.email} />
                    <Select label={t("checkout.country")} required value={form.country} onChange={setField("country")} error={errors.country} autoComplete="country-name">
                      <option value="" disabled>{t("checkout.chooseCountryOption")}</option>
                      <CountryOptions />
                    </Select>
                    <Input label={noPostcodes ? t("checkout.cityOrEmirate") : t("checkout.city")} autoComplete="address-level2" required value={form.city} onChange={setField("city")} error={errors.city} />
                    <div className="sm:col-span-2">
                      <Input label={t("checkout.address")} autoComplete="address-line1" required value={form.line1} onChange={setField("line1")} error={errors.line1} hint={t("checkout.addressHint")} />
                    </div>
                    <div className="sm:col-span-2">
                      <Input label={t("checkout.addressLine2")} autoComplete="address-line2" value={form.line2} onChange={setField("line2")} />
                    </div>
                    {(!noPostcodes || form.region) && <Input label={t("checkout.regionOptional")} autoComplete="address-level1" value={form.region} onChange={setField("region")} />}
                    {(!noPostcodes || form.postalCode) && <Input label={t("checkout.postalCodeOptional")} autoComplete="postal-code" value={form.postalCode} onChange={setField("postalCode")} />}
                  </div>
                </section>

                <fieldset className={SECTION}>
                  <legend className="float-start w-full text-lg font-semibold text-graphite-950">{t("checkout.howYouPay")}</legend>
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
            {phoneVerified && <Button type="submit" size="lg" fullWidth loading={validationLoading} className="sm:w-auto sm:min-w-64">{t("checkout.checkMyOrder")}</Button>}
            <p><Link href="/cart" className="text-link inline-flex min-h-touch items-center">{t("checkout.backToCart")}</Link></p>
          </form>
        ) : (
          <div className="space-y-4">
            <section aria-labelledby="to-heading" className={cn(SECTION, "flex items-start justify-between gap-4")}>
              <div className="min-w-0">
                <h2 id="to-heading" className="text-lg font-semibold">{t("checkout.deliveryAndPayment")}</h2>
                <address className="mt-2 break-words not-italic text-graphite-800">
                  {form.name}<br />
                  {[form.line1, form.line2].filter(Boolean).join(", ")}<br />
                  {[form.city, form.region, form.postalCode].filter(Boolean).join(", ")}, {form.country}<br />
                  <span className="ltr-isolate">{form.phone}</span>
                </address>
                <p className="mt-2 text-graphite-800">
                  {paymentProvider === "cod" ? t("checkout.payCod") : paymentProvider === "tamara" ? "Tamara" : t("checkout.payCard")}
                </p>
              </div>
              <button type="button" onClick={() => setStep(1)} className="text-link min-h-touch shrink-0">{t("checkout.change")}</button>
            </section>

            {shipments.map((group) => {
              const delivery = shippingQuote?.sellerQuotes.find((entry) => entry.shipmentLabel === group.name);
              return (
                <section key={group.name} aria-label={shipmentName(group.name, t)} className="panel">
                  <header className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-slate-200 px-4 py-3 sm:px-6">
                    <h2 className="text-base font-semibold">{shipments.length > 1 ? shipmentName(group.name, t) : t("checkout.yourParts")}</h2>
                    {delivery && (
                      <p className="text-sm text-graphite-700">
                        {delivery.available && !delivery.requiresFreightQuote
                          ? deliveryLine(t, format(delivery.amount, shippingQuote?.currency), leadTimeText(delivery.leadTime, t))
                          : t("checkout.deliveryByQuote")}
                      </p>
                    )}
                  </header>
                  <ul className="divide-y divide-slate-200">
                    {group.items.map((item) => {
                      const view = cartLineView(item, t);
                      const decision = checkoutValidation?.lines.find((line) => line.cartItemId === item.id);
                      return (
                        <li key={item.id} className="px-4 py-4 sm:px-6">
                          <div className="flex items-start justify-between gap-4">
                            <div className="min-w-0">
                              <h3 className="break-words font-semibold leading-snug" dir="auto">{item.quantity > 1 ? `${item.quantity} × ` : ""}{view.name}</h3>
                              {view.number && <p className="part-number ltr-isolate break-anywhere mt-0.5 text-sm">{view.number}</p>}
                              {view.summary && <p className="mt-0.5 text-sm text-graphite-700">{view.summary}</p>}
                            </div>
                            <span className="price shrink-0">{ltr(format(item.sellerOffer.price * item.quantity, item.sellerOffer.currency))}</span>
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
                                label={view.number ? withNodes(t("checkout.numberMatches"), { number: ltr(view.number) }) : t("checkout.rightPartChecked")}
                              />
                              {askToConfirm && !acknowledgedLineIds.has(item.id) && <p role="alert" className="mt-1 text-sm font-medium text-red-700">{t("checkout.tickToGoOn")}</p>}
                            </div>
                          )}
                          {decision?.blockingReason && (
                            <p role="alert" className="mt-2 font-medium text-red-700">
                              {decision.blockingReason === "FITMENT_CONFLICT"
                                ? t("checkout.blockFitmentConflict")
                                : decision.blockingReason === "INSUFFICIENT_STOCK" && item.quantity > 1
                                  ? t("checkout.blockFewerInStock")
                                  : decision.blockingReason === "ITEM_UNAVAILABLE" || decision.blockingReason === "INSUFFICIENT_STOCK"
                                    ? t("checkout.blockJustSold")
                                    : decision.shippingStatus === "REQUIRES_QUOTE" || decision.shippingStatus === "NEEDS_REVIEW"
                                      ? t("checkout.blockNeedsQuote")
                                      : t("checkout.blockNoDeliveryTo", { country: form.country })}
                              <Link href="/cart" className="text-link mt-1 flex min-h-touch w-fit items-center">{t("checkout.changeYourCart")}</Link>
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
                <span>{couponQuote ? withNodes(t("checkout.couponTakesOff", { code: couponQuote.code }), { amount: ltr(format(couponQuote.discountAmount, couponQuote.currency)) }) : t("checkout.haveDiscountCode")}</span>
                <ChevronDownIcon className="h-4 w-4 transition-transform group-open:rotate-180" />
              </summary>
              <div className="flex flex-col gap-3 px-4 pb-4 sm:flex-row sm:items-end sm:px-6">
                <Input
                  label={t("checkout.discountCode")}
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
                  {t("checkout.useCode")}
                </Button>
              </div>
            </details>

            {serverError && alert(serverError)}
            {validationError && alert(validationError)}
            {shippingError && !shippingQuote && alert(t("checkout.deliveryPriceNotLoading"))}
            {(freightSellers.length > 0 || unsupportedShipments.length > 0) && !shippingLoading && (
              <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-amber-950">
                {t("checkout.priceDeliveryBeforePay")} <Link href={quoteHref} className="font-semibold underline underline-offset-4">{t("checkout.getDeliveryQuote")}</Link>
              </p>
            )}

            {/* On a phone the order button stays at the bottom of the screen. */}
            <div className="max-lg:-gutter max-lg:sticky max-lg:bottom-0 max-lg:z-sticky max-lg:border-t max-lg:border-slate-300 max-lg:bg-canvas-raised max-lg:gutter max-lg:pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] max-lg:pt-2">
              {validationError ? (
                <Button size="lg" fullWidth className="sm:w-auto sm:min-w-64" loading={validationLoading} onClick={() => void runValidation()}>{t("checkout.checkAgain")}</Button>
              ) : (
                <Button size="lg" fullWidth className="sm:w-auto sm:min-w-64" onClick={handlePlaceOrderClick} loading={submitting || validationLoading} disabled={checkoutBlocked}>
                  {blockedLines > 0
                    ? t("checkout.fixPartFirst")
                    : shippingBlocked
                      ? shippingLoading ? t("checkout.gettingDeliveryPrice") : t("checkout.deliveryQuoteNeeded")
                      : <span>{withNodes(t(paymentProvider === "cod" ? "checkout.orderNowPayCash" : "checkout.payAmount"), { amount: ltr(payable) })}</span>}
                </Button>
              )}
            </div>
            <p className="text-sm text-graphite-700">
              {paymentProvider === "cod"
                ? t("checkout.weCallBeforeDelivery")
                : t("checkout.providerOpensNext", { provider: providerLabel(paymentProvider, t), currency: checkoutCurrency })}
            </p>
          </div>
        )}

        <aside aria-label={t("checkout.yourOrder")} className="hidden lg:sticky lg:top-36 lg:block"><OrderSummary {...summary} open /></aside>
      </div>
    </div>
  );
}
