import type { CartItem } from "./cart-context";
import { describeOffer, ownNumber, partName } from "./part-view";

/** Name, number and condition of a cart line, in the same words as its product page. */
export function cartLineView(item: CartItem) {
  const { sellerOffer: offer } = item;
  const part = { ...offer.canonicalPart, title: offer.canonicalPart?.title ?? "Part", oeNumbers: offer.canonicalPart?.oeNumbers ?? [] };
  return {
    name: partName(part),
    number: ownNumber(part, offer)?.value ?? null,
    summary: describeOffer(part, offer).summary,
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
