import type { FitmentState } from "./fitment";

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
  /** The chosen offer is sold, or its listing contradicts itself. */
  offerProblem?: "SOLD_OUT" | "CONFLICT" | null;
  askHref: string;
  fitment: FitmentState | null;
  hasSelectedVehicle: boolean;
  hasExactIdentifier: boolean;
  shipping: PurchaseShippingStatus;
  garageHref: string;
  alternativesHref: string;
  freightQuoteHref: string;
}): PurchaseActionPolicy {
  if (input.offerProblem) {
    const sold = input.offerProblem === "SOLD_OUT";
    return {
      canPurchase: false,
      requiresFitmentAcknowledgment: false,
      addLabel: sold ? "Find another one" : "Ask us to check this listing",
      buyLabel: sold ? "Find another one" : "Ask us to check this listing",
      blockedLabel: sold ? "Find another one" : "Ask us to check this listing",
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
      UNAVAILABLE: "No delivery to this country",
      FREIGHT_QUOTE: "Get a delivery quote",
      REVIEW: "Get a delivery quote",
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
    addLabel: "Add to cart",
    buyLabel: "Buy now",
    blockedLabel: null,
    blockedHref: null,
    buyHref: null,
  } as const;

  if (input.fitment === "incompatible") {
    return {
      canPurchase: false,
      requiresFitmentAcknowledgment: false,
      addLabel: "Find one that fits",
      buyLabel: "Find one that fits",
      blockedLabel: "Find one that fits",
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
      : "This listing has no part number. Ask us to check it before you order.",
  };
}
