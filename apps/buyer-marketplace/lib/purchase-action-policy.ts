import type { FitmentState } from "./fitment";
import { translator, type T } from "./i18n";

export type PurchaseShippingStatus =
  | "CHECKING"
  | "DESTINATION_REQUIRED"
  | "AVAILABLE"
  | "UNAVAILABLE"
  | "FREIGHT_QUOTE"
  | "REVIEW"
  /** The price request failed. Checkout asks again, so this never blocks. */
  | "QUOTE_FAILED";

export type PurchaseActionPolicy = {
  canPurchase: boolean;
  requiresFitmentAcknowledgment: boolean;
  addLabel: string;
  buyLabel: string;
  blockedLabel: string | null;
  blockedHref: string | null;
  buyHref: string | null;
  /** Short helper line shown under the purchase buttons, if any. */
  note: string | null;
};

/** Shipping states that genuinely stop a purchase for the chosen destination. */
type BlockingShippingStatus = Extract<
  PurchaseShippingStatus,
  "UNAVAILABLE" | "FREIGHT_QUOTE" | "REVIEW"
>;

/**
 * Shared display policy for the PDP offer actions and sticky mobile action.
 *
 * "Add to cart" and "Buy now" stay visible unless something definitely blocks
 * the purchase (no delivery to the chosen country, freight or specialist
 * review, or a known fitment conflict). A missing destination or an unconfirmed
 * fitment does not hide them: checkout collects the address, re-quotes shipping
 * and asks the buyer to acknowledge unconfirmed fitment before payment.
 */
export function selectPurchaseActionPolicy(input: {
  /** Sold, a listing that contradicts itself, or a used part nobody can see. */
  offerProblem?: "SOLD_OUT" | "CONFLICT" | "PHOTO_FIRST" | null;
  /** Where "Ask for a photo" goes. */
  photoHref?: string;
  askHref: string;
  fitment: FitmentState | null;
  hasSelectedVehicle: boolean;
  hasExactIdentifier: boolean;
  shipping: PurchaseShippingStatus;
  garageHref: string;
  alternativesHref: string;
  freightQuoteHref: string;
}, t: T = translator("en")): PurchaseActionPolicy {
  if (input.offerProblem === "PHOTO_FIRST") {
    const label = t("part.askForPhoto");
    return {
      canPurchase: false,
      requiresFitmentAcknowledgment: false,
      addLabel: label,
      buyLabel: label,
      blockedLabel: label,
      blockedHref: input.photoHref ?? input.askHref,
      buyHref: null,
      note: t("part.photoFirstNote"),
    };
  }
  if (input.offerProblem) {
    const sold = input.offerProblem === "SOLD_OUT";
    const label = sold ? t("part.findAnother") : t("part.askCheckListing");
    return {
      canPurchase: false,
      requiresFitmentAcknowledgment: false,
      addLabel: label,
      buyLabel: label,
      blockedLabel: label,
      blockedHref: sold ? input.alternativesHref : input.askHref,
      buyHref: null,
      note: null,
    };
  }
  if (
    input.shipping === "UNAVAILABLE" ||
    input.shipping === "FREIGHT_QUOTE" ||
    input.shipping === "REVIEW"
  ) {
    const copy: Record<BlockingShippingStatus, string> = {
      UNAVAILABLE: t("part.noDeliveryToCountry"),
      FREIGHT_QUOTE: t("part.getDeliveryQuote"),
      REVIEW: t("part.getDeliveryQuote"),
    };
    const quoteable = input.shipping !== "UNAVAILABLE";
    return {
      canPurchase: false,
      requiresFitmentAcknowledgment: false,
      addLabel: copy[input.shipping],
      buyLabel: copy[input.shipping],
      blockedLabel: copy[input.shipping],
      blockedHref: quoteable ? input.freightQuoteHref : null,
      buyHref: null,
      note: null,
    };
  }

  const buyable = {
    canPurchase: true,
    addLabel: t("common.addToCart"),
    buyLabel: t("part.buyNow"),
    blockedLabel: null,
    blockedHref: null,
    buyHref: null,
  } as const;

  if (input.fitment === "incompatible") {
    return {
      canPurchase: false,
      requiresFitmentAcknowledgment: false,
      addLabel: t("part.findOneThatFits"),
      buyLabel: t("part.findOneThatFits"),
      blockedLabel: t("part.findOneThatFits"),
      blockedHref: input.alternativesHref,
      buyHref: null,
      note: null,
    };
  }
  if (input.fitment === "verified" || input.fitment === "universal") {
    return { ...buyable, requiresFitmentAcknowledgment: false, note: null };
  }
  if (input.fitment === null && input.hasSelectedVehicle) {
    // Compatibility is still loading; keep the buttons and let the result
    // replace this note (or switch to alternatives on a conflict).
    return {
      ...buyable,
      requiresFitmentAcknowledgment: true,
      note: null,
    };
  }

  return {
    ...buyable,
    requiresFitmentAcknowledgment: true,
    note: input.hasSelectedVehicle || input.hasExactIdentifier
      ? null
      : t("part.noNumberNote"),
  };
}
