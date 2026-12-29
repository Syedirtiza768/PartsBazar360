"use client";

import Link from "next/link";
import { useEffect, useState, type RefObject } from "react";
import { brandPath, isMeaningfulBrand, meaningfulBrand, titleCase } from "@repo/catalog-contracts";
import { Button, buttonClasses } from "@repo/ui/button";
import { cn } from "@repo/ui/cn";
import { useCurrency } from "@/lib/currency-context";
import { WhatsAppGlyph } from "@/components/luxury/WhatsAppGlyph";
import { fitmentCopy } from "@/lib/fitment";
import { leadTimeText, lowestOfferPrice, offerCurrency } from "@/lib/format";
import { useGarage, vehicleShortLabel } from "@/lib/garage-context";
import { useT } from "@/lib/i18n/client";
import { shownPhotos } from "@/lib/listing-image";
import { describeOffer, partName, publicLabel, referenceNumbers } from "@/lib/part-view";
import { pushRecentlyViewed } from "@/lib/recent";
import { countryLabel } from "@/lib/shipping-destination";
import type { Part } from "@/lib/types";
import { whatsappHref } from "@/lib/whatsapp";
import { CopyNumber } from "./CopyNumber";
import { FitmentBadge } from "./FitmentBadge";
import { usePdpPurchaseState } from "./PdpPurchaseContext";
import { AlertButton } from "./AlertButton";
import { BuyerProtection } from "./BuyerProtection";
import { ShippingDestinationPicker } from "./ShippingDestinationPicker";
import { VehiclePickerSheet } from "./VehiclePickerSheet";
import { WatchlistButton } from "./WatchlistButton";

/** What the part is and the number to compare with the old one. */
export function PartIdentity({ part, heading }: { part: Part; heading: string }) {
  const t = useT();
  const { number, view } = usePdpPurchaseState();
  const brand = isMeaningfulBrand(part.brand) ? publicLabel(meaningfulBrand(part.brand)) : null;
  const references = referenceNumbers(part);

  useEffect(() => {
    pushRecentlyViewed({
      id: part.id,
      title: part.title,
      image: part.imageUrls?.[0] ?? null,
      price: lowestOfferPrice(part.offers),
      currency: offerCurrency(part.offers),
    });
  }, [part]);

  return (
    <header>
      <h1 className="break-words text-xl sm:text-2xl lg:text-3xl" dir="auto">{heading}</h1>
      {/* Without a photo the label straight below says the same, larger. */}
      <dl className={cn("mt-1.5 flex flex-wrap items-baseline gap-x-5 gap-y-1 lg:mt-3 lg:block lg:space-y-1.5 [&>div]:flex [&>div]:flex-wrap [&>div]:items-baseline [&>div]:gap-x-3", shownPhotos(part.imageUrls).length === 0 && "max-lg:hidden")}>
        {number && (
          <div>
            <dt className="text-sm text-graphite-600">{number.label}</dt>
            <dd><CopyNumber value={number.value} className="text-lg font-semibold" /></dd>
          </div>
        )}
        {brand && (
          <div>
            <dt className="text-sm text-graphite-600">{view.identity.kind === "original" ? t("part.vehicleMaker") : t("part.brand")}</dt>
            <dd><Link href={brandPath(brand)} className="text-link">{titleCase(brand)}</Link></dd>
          </div>
        )}
        {references.length > 0 && (
          // On a phone these wait in "Other numbers for this part", so the
          // photo and price come first.
          <div className="max-lg:!hidden">
            <dt className="text-sm text-graphite-600">{t("part.alsoListedAs")}</dt>
            <dd className="ltr-isolate break-anywhere text-graphite-800">
              {references.slice(0, 3).join(", ")}
              {references.length > 3 && <> <a href="#numbers" className="text-link whitespace-nowrap">{t("part.andMore", { count: references.length - 3 })}</a></>}
            </dd>
          </div>
        )}
      </dl>
    </header>
  );
}

function VehicleCheck({ part }: { part: Part }) {
  const t = useT();
  const { fitmentState, number } = usePdpPurchaseState();
  const { activeVehicle, ready } = useGarage();
  const ask = `/support?partId=${part.id}&category=FITMENT&subject=${encodeURIComponent(`Does this fit? ${part.title}`)}`;

  if (!ready) return <div className="h-[4.5rem]" aria-hidden="true" />;
  if (!activeVehicle) {
    return (
      <div>
        <p className="font-semibold text-graphite-950">
          {number ? t("part.matchNumberOnPart") : t("part.checkItFits")}
        </p>
        <VehiclePickerSheet className="text-link inline-flex min-h-touch items-center">{t("part.chooseVehicleToCheck")}</VehiclePickerSheet>
      </div>
    );
  }
  const vehicle = vehicleShortLabel(activeVehicle);
  const needsHelp = fitmentState === "check" || fitmentState === "unknown" || fitmentState === "likely";
  return (
    <div className="min-h-[4.5rem]">
      {fitmentState === null ? (
        <p role="status" className="text-graphite-700">{t("part.checkingFitFor", { vehicle })}</p>
      ) : (
        <div role="status">
          <FitmentBadge state={fitmentState} vehicleName={vehicle} className="text-base font-semibold" />
          <p className="mt-1 text-sm text-graphite-700">{fitmentCopy(fitmentState, t).explainer}</p>
        </div>
      )}
      <p className="flex flex-wrap gap-x-5">
        {needsHelp && <Link href={ask} className="text-link inline-flex min-h-touch items-center text-sm">{t("part.askUsToCheck")}</Link>}
        <VehiclePickerSheet className="text-link inline-flex min-h-touch items-center text-sm">{t("part.changeVehicle")}</VehiclePickerSheet>
      </p>
    </div>
  );
}

function OfferChoice({ part }: { part: Part }) {
  const t = useT();
  const { offers, offer, chooseOffer } = usePdpPurchaseState();
  const { format } = useCurrency();
  if (offers.length < 2) return null;
  return (
    <fieldset>
      <legend className="font-semibold text-graphite-950">{t("part.offersForPart", { count: offers.length })}</legend>
      <div className="mt-2 divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-300">
        {offers.map((entry) => {
          const chosen = entry.id === offer?.id;
          const entryView = describeOffer(part, entry, t);
          const facts = [
            entry.sellerName && t("part.soldBy", { seller: entry.sellerName }),
            entry.leadTimeDays ? t(entry.leadTimeDays === 1 ? "part.shipsInOne" : "part.shipsInMany", { count: entry.leadTimeDays }) : null,
            (entry.moq ?? 1) > 1 ? t("part.minimum", { count: entry.moq ?? 1 }) : null,
            entry.inStock === false ? t("part.soldOut") : null,
          ].filter(Boolean);
          return (
            <label key={entry.id} className={cn("flex min-h-14 cursor-pointer items-center gap-3 px-3 py-2.5", chosen ? "bg-brand-50" : "bg-white hover:bg-slate-50")}>
              <input type="radio" name="offer" value={entry.id} checked={chosen} onChange={() => chooseOffer(entry.id)} className="h-5 w-5 shrink-0 accent-[#075c60]" />
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-graphite-950">{entryView.summary || t("part.conditionNotStated")}</span>
                {facts.length > 0 && <span className="block text-sm text-graphite-600">{facts.join(" · ")}</span>}
              </span>
              <span className="price">{format(entry.price, entry.currency)}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function Delivery() {
  const t = useT();
  const { destination, setDestination, shippingQuote, shippingStatus, offer, quantity } = usePdpPurchaseState();
  const { format, convert, currency } = useCurrency();
  if (shippingStatus === "FREIGHT_QUOTE" || shippingStatus === "REVIEW") {
    return <p className="text-graphite-800"><strong className="font-semibold">{t("part.deliveryByQuoteStrong")}</strong> {t("part.deliveryByQuoteBody")}</p>;
  }
  const amount = shippingQuote?.amount ?? null;
  const leadTime = shippingQuote?.leadTime ? leadTimeText(shippingQuote.leadTime, t) : null;
  return (
    <div>
      <ShippingDestinationPicker destination={destination} onDestinationChange={setDestination} />
      <div role="status" className="mt-1.5 min-h-[3rem]">
        {shippingStatus === "AVAILABLE" && amount !== null && offer ? (
          <>
            <p className="text-graphite-800">
              {amount === 0 ? t("part.freeDelivery") : <>{t(shippingQuote?.estimated ? "part.deliveryPriceAboutBefore" : "part.deliveryPriceBefore")}<span className="price ltr-isolate">{format(amount, shippingQuote?.currency)}</span></>}
              {leadTime ? t("part.deliveryLeadTime", { leadTime }) : ""}
            </p>
            <p className="text-graphite-800">
              {t("part.deliveredTotal")}{" "}
              <span className="price ltr-isolate">{format(convert(offer.price, offer.currency) * quantity + convert(amount, shippingQuote?.currency), currency)}</span>
            </p>
          </>
        ) : shippingStatus === "UNAVAILABLE" ? (
          <p className="font-medium text-red-700">{t("part.noDeliveryTo", { destination: countryLabel(destination, t) })}</p>
        ) : shippingStatus === "QUOTE_FAILED" ? (
          <p className="text-graphite-700">{t("part.deliveryPriceNotLoading")}</p>
        ) : shippingStatus === "DESTINATION_REQUIRED" ? (
          <p className="text-graphite-700">{t("part.chooseCountryForPrice")}</p>
        ) : (
          <p className="text-graphite-700">{t("part.gettingDeliveryPrice")}</p>
        )}
      </div>
    </div>
  );
}

/** Price, fit, delivery and the action, all about the chosen offer. */
export function BuyBox({ part, actionRef }: { part: Part; actionRef: RefObject<HTMLDivElement | null> }) {
  const t = useT();
  const { offer, view, number, destination, quantity, actionPolicy, photoHref, busy, purchase } = usePdpPurchaseState();
  const { format, convert, currency } = useCurrency();
  const soldOut = !offer || offer.inStock === false;
  const ask = `/support?partId=${part.id}&category=GENERAL&source=ask-part&subject=${encodeURIComponent(`Question about ${part.title}`)}`;

  return (
    <div className="panel divide-y divide-slate-200 [&>*]:p-4 sm:[&>*]:px-5">
      <div aria-live="polite">
        {soldOut ? (
          <>
            <p className="text-2xl font-semibold text-graphite-950">{t("part.soldOut")}</p>
            <p className="mt-1 text-graphite-700">{t("part.noUnitToSell")}</p>
            <AlertButton query={number?.value ?? partName(part)} className="mt-3 block" />
          </>
        ) : (
          <>
            <p className="price text-3xl">{format(offer.price, offer.currency)}</p>
            <p className="mt-1 text-graphite-800">{[view.summary || t("part.conditionNotStated"), t("part.inStock")].join(" · ")}</p>
            {view.meaning && <p className="mt-0.5 text-sm text-graphite-700">{view.meaning}</p>}
            {quantity > 1 && (
              <p className="mt-1 text-sm text-graphite-700">
                {t("part.soldAtATime", { count: quantity })}{" "}
                <span className="ltr-isolate">{format(convert(offer.price, offer.currency) * quantity, currency)}</span>
              </p>
            )}
            {view.conflict && (
              <p className="mt-2 font-medium text-amber-800">{view.conflict} {t("part.weCheckBeforeSell")}</p>
            )}
          </>
        )}
      </div>
      {!soldOut && <div className="empty:hidden has-[fieldset]:block"><OfferChoice part={part} /></div>}
      <div><VehicleCheck part={part} /></div>
      {!soldOut && !view.conflict && <div><Delivery /></div>}
      <div ref={actionRef}>
        {actionPolicy.canPurchase ? (
          <div className="grid gap-2.5">
            <Button size="lg" fullWidth onClick={() => purchase("add")} loading={busy === "add"} disabled={busy !== null}>{t("common.addToCart")}</Button>
            <Button size="lg" variant="outline" fullWidth onClick={() => purchase("buy")} loading={busy === "buy"} disabled={busy !== null}>{t("part.buyNow")}</Button>
          </div>
        ) : actionPolicy.blockedHref ? (
          <Link href={actionPolicy.blockedHref} className={cn(buttonClasses({ size: "lg" }), "w-full")}>{actionPolicy.blockedLabel}</Link>
        ) : (
          <Button size="lg" fullWidth disabled>{actionPolicy.blockedLabel}</Button>
        )}
        {photoHref && (
          <>
            <Link href={photoHref} className={cn(buttonClasses({ size: "lg", variant: "outline" }), "mt-2.5 w-full")}>{t("part.askForPhoto")}</Link>
            <p className="mt-2.5 text-sm text-graphite-700">{t("part.usedNoPhotoNote")}</p>
          </>
        )}
        {actionPolicy.note && <p className="mt-2.5 text-sm text-graphite-700">{actionPolicy.note}</p>}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-4">
          <Link href={ask} className="text-link inline-flex min-h-touch items-center">{t("part.askAboutPart")}</Link>
          <WatchlistButton part={part} />
        </div>
        <BuyerProtection
          name={partName(part, t)}
          number={number?.value}
          isUsed={view.isUsed}
          destination={destination}
          className="mt-2 border-t border-slate-200 pt-3"
        />
      </div>
    </div>
  );
}

/**
 * Price and action, always in reach. On a phone it is there from the first
 * screen and steps aside only while the full buttons are on screen; on a
 * desktop it appears once those have scrolled away.
 */
export function StickyBuyBar({ name, actionRef }: { name: string; actionRef: RefObject<HTMLDivElement | null> }) {
  const t = useT();
  const { offer, view, number, actionPolicy, busy, purchase } = usePdpPurchaseState();
  const { format } = useCurrency();
  // Where the full buttons are. "below" is also what the server renders.
  const [buttons, setButtons] = useState<"below" | "here" | "above">("below");

  useEffect(() => {
    const node = actionRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) setButtons(entry.isIntersecting ? "here" : entry.boundingClientRect.top < 0 ? "above" : "below");
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [actionRef]);

  if (!offer) return null;
  const question = t("part.whatsappQuestion", { part: [name, number?.value].filter(Boolean).join(", ") });
  return (
    <section
      aria-label={t("part.buyThisPart")}
      className={cn(
        "fixed inset-x-0 bottom-0 z-sticky border-t border-slate-300 bg-canvas-raised pb-safe transition-transform duration-200 print:hidden",
        buttons === "here" && "invisible translate-y-full",
        buttons === "below" && "lg:invisible lg:translate-y-full",
      )}
    >
      <div className="mx-auto flex max-w-wide items-center gap-2.5 gutter py-2">
        <div className="min-w-0 flex-1">
          <p className="hidden truncate text-sm text-graphite-700 sm:block" dir="auto">{name}</p>
          <p className="sm:flex sm:flex-wrap sm:items-baseline sm:gap-x-2">
            <span className="price block text-lg leading-tight">{offer.inStock === false ? t("part.soldOut") : format(offer.price, offer.currency)}</span>
            <span className="block truncate text-sm text-graphite-700"><span className="sm:hidden">{view.summary?.split(" · ")[0]}</span><span className="hidden sm:inline">{view.summary}</span></span>
          </p>
        </div>
        <a
          href={whatsappHref(question)}
          target="_blank"
          rel="noopener noreferrer"
          data-pb-ad="whatsapp"
          aria-label={t("part.askOnWhatsApp")}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-slate-400 bg-white text-[#128c4b] max-[339px]:hidden lg:hidden"
        >
          <WhatsAppGlyph className="h-6 w-6" />
        </a>
        {actionPolicy.canPurchase ? (
          <Button size="lg" className="shrink-0 max-sm:px-5" onClick={() => purchase("add")} loading={busy === "add"} disabled={busy !== null}>{t("common.addToCart")}</Button>
        ) : actionPolicy.blockedHref ? (
          <Link href={actionPolicy.blockedHref} className={cn(buttonClasses({ size: "lg" }), "max-sm:px-4")}>{actionPolicy.blockedLabel}</Link>
        ) : (
          <Button size="lg" className="max-sm:px-4" disabled>{actionPolicy.blockedLabel}</Button>
        )}
      </div>
    </section>
  );
}
