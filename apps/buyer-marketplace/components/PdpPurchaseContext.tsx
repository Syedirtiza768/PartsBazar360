"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useCart } from "@/lib/cart-context";
import type { FitmentState } from "@/lib/fitment";
import { buyerVisibleOffers } from "@/lib/format";
import { useGarage } from "@/lib/garage-context";
import { useT } from "@/lib/i18n/client";
import { shownPhotos } from "@/lib/listing-image";
import { describeOffer, ownNumber, type OfferView } from "@/lib/part-view";
import { selectPurchaseActionPolicy, type PurchaseActionPolicy, type PurchaseShippingStatus } from "@/lib/purchase-action-policy";
import { useToast } from "@/lib/toast-context";
import type { Offer, Part } from "@/lib/types";
import { useDestination } from "@/lib/use-destination";
import { usePartFitment } from "@/lib/use-part-fitment";
import { usePartShippingQuote, type PartShippingQuote } from "@/lib/use-part-shipping-quote";

interface PdpPurchaseState {
  offers: Offer[];
  /** The one offer every price, label and button on the page is about. */
  offer: Offer | null;
  view: OfferView;
  number: { value: string; label: string } | null;
  chooseOffer: (id: string) => void;
  /** Smallest quantity this offer is sold in. */
  quantity: number;
  fitmentState: FitmentState | null;
  destination: string;
  setDestination: (country: string) => void;
  shippingQuote: PartShippingQuote | null;
  shippingStatus: PurchaseShippingStatus;
  actionPolicy: PurchaseActionPolicy;
  /** Where to ask for a photo, for a used part on sale that shows none. */
  photoHref: string | null;
  busy: "add" | "buy" | null;
  purchase: (kind: "add" | "buy") => Promise<void>;
}

const PdpPurchaseContext = createContext<PdpPurchaseState | null>(null);

export function PdpPurchaseProvider({ part, children }: { part: Part; children: ReactNode }) {
  const t = useT();
  const router = useRouter();
  const { push } = useToast();
  const { addToCart } = useCart();
  const { activeVehicle } = useGarage();
  const { destination, ready: destinationReady, setDestination } = useDestination();
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [busy, setBusy] = useState<"add" | "buy" | null>(null);

  // Offers that can be bought come first; within those, the cheapest.
  const offers = useMemo(
    () => buyerVisibleOffers(part.offers).sort((a, b) => Number(b.inStock !== false) - Number(a.inStock !== false)),
    [part.offers],
  );
  const offer = offers.find((entry) => entry.id === chosenId) ?? offers[0] ?? null;
  const view = useMemo(() => describeOffer(part, offer, t), [part, offer, t]);
  const number = useMemo(() => ownNumber(part, offer, t), [part, offer, t]);
  const quantity = Math.max(1, offer?.moq ?? 1);

  const fitmentState = usePartFitment(part.id, activeVehicle?.configId, activeVehicle);
  const freight = Boolean(part.shipping?.requiresFreightQuote);
  const { quote, loading, error } = usePartShippingQuote({
    partId: part.id,
    country: destination,
    enabled: destinationReady && Boolean(destination) && !freight && Boolean(offer),
  });

  const shippingStatus: PurchaseShippingStatus =
    freight || quote?.requiresFreightQuote ? "FREIGHT_QUOTE"
    : !destinationReady || loading ? "CHECKING"
    : !destination ? "DESTINATION_REQUIRED"
    : quote?.availabilityReason === "SPECIAL_HANDLING_REVIEW" ? "REVIEW"
    : quote?.available && quote.amount != null ? "AVAILABLE"
    : quote ? "UNAVAILABLE"
    : error ? "QUOTE_FAILED"
    : "CHECKING";

  const donorCar = new Set(part.donorCarPhotos);
  const hasPhoto = shownPhotos(part.imageUrls).some((url) => !donorCar.has(url));
  const photoHref = view.isUsed && !hasPhoto && offer?.inStock !== false
    ? `/support?partId=${part.id}&category=GENERAL&subject=${encodeURIComponent(`Please send a photo: ${part.title}`)}`
    : null;
  const actionPolicy = useMemo(() => {
    const subject = (text: string) => encodeURIComponent(`${text}: ${part.title}`);
    return selectPurchaseActionPolicy({
      offerProblem: !offer || offer.inStock === false ? "SOLD_OUT"
        : view.conflict ? "CONFLICT"
        : null,
      askHref: `/support?partId=${part.id}&category=GENERAL&subject=${subject("Please check this listing")}`,
      fitment: activeVehicle ? fitmentState : "unknown",
      hasSelectedVehicle: Boolean(activeVehicle),
      hasExactIdentifier: Boolean(number),
      shipping: shippingStatus,
      garageHref: "/garage",
      alternativesHref: `/search?q=${encodeURIComponent(number?.value ?? part.title)}`,
      freightQuoteHref: `/support?partId=${part.id}&category=FREIGHT_QUOTE&subject=${subject("Delivery quote")}`,
    }, t);
  }, [activeVehicle, fitmentState, number, offer, part.id, part.title, shippingStatus, t, view.conflict]);

  const purchase = useCallback(
    async (kind: "add" | "buy") => {
      if (!offer || busy) return;
      setBusy(kind);
      try {
        await addToCart(offer.id, quantity, activeVehicle?.configId ?? null);
        if (kind === "buy") router.push("/checkout");
        else push({ title: t("part.addedToCart"), tone: "success", action: { label: t("part.viewCart"), onClick: () => router.push("/cart") } });
      } catch (error: unknown) {
        push({
          title: t("part.notAdded"),
          description: error instanceof Error ? error.message : t("part.tryAgainInMoment"),
          tone: "error",
        });
      } finally {
        setBusy(null);
      }
    },
    [activeVehicle, addToCart, busy, offer, push, quantity, router, t],
  );

  const value: PdpPurchaseState = {
    offers, offer, view, number, quantity, chooseOffer: setChosenId,
    fitmentState, destination, setDestination, shippingQuote: quote, shippingStatus,
    actionPolicy, photoHref, busy, purchase,
  };
  return <PdpPurchaseContext.Provider value={value}>{children}</PdpPurchaseContext.Provider>;
}

export function usePdpPurchaseState() {
  const state = useContext(PdpPurchaseContext);
  if (!state) throw new Error("Purchase controls must be inside PdpPurchaseProvider");
  return state;
}
