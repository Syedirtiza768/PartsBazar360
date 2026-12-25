import type { CartItem } from "./cart-context";
import { translator, type T } from "./i18n";
import { describeOffer, ownNumber, partName } from "./part-view";

/** Name, number and condition of a cart line, in the same words as its product page. */
export function cartLineView(item: CartItem, t: T = translator("en")) {
  const { sellerOffer: offer } = item;
  const part = { ...offer.canonicalPart, title: offer.canonicalPart?.title ?? t("checkout.partFallback"), oeNumbers: offer.canonicalPart?.oeNumbers ?? [] };
  return {
    name: partName(part, t),
    number: ownNumber(part, offer, t)?.value ?? null,
    summary: describeOffer(part, offer, t).summary,
  };
}

/** Lines that travel together. The API names shipments; it does not name sellers. */
export function groupByShipment(items: CartItem[]): Array<{ name: string; items: CartItem[] }> {
  const groups = new Map<string, CartItem[]>();
  for (const item of items) {
    const name = item.sellerOffer.shipmentLabel || "Shipment";
    groups.set(name, [...(groups.get(name) ?? []), item]);
  }
  return [...groups].map(([name, lines]) => ({ name, items: lines }));
}

/**
 * A shipment's name as the buyer reads it. The API sends "Shipment 1"; the
 * name itself stays as sent, because the delivery quote is matched on it.
 */
export function shipmentName(name: string, t: T = translator("en")): string {
  const number = /^Shipment (\d+)$/.exec(name)?.[1];
  if (number) return t("checkout.shipmentNumbered", { n: number });
  return name === "Shipment" ? t("checkout.shipment") : name;
}
