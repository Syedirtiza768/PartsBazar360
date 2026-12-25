import assert from "node:assert/strict";
import { test } from "node:test";
import { cartLineView, groupByShipment } from "@/lib/cart-line";
import type { CartItem } from "@/lib/cart-context";
import { buyerVisibleOffers } from "@/lib/format";
import { fitmentForConfig, FITMENT_COPY } from "@/lib/fitment";
import { describeOffer, ownNumber, partHeading, partName, publicLabel, readsAsEnglish, referenceNumbers } from "@/lib/part-view";
import { selectPurchaseActionPolicy } from "@/lib/purchase-action-policy";
import type { Part } from "@/lib/types";

const part = (fields: object) => ({ id: "p", title: "Part", oeNumbers: [], offers: [], ...fields }) as unknown as Part;
const offer = (fields: object) => ({ id: "o", price: 1, currency: "AED", condition: "NEW", ...fields }) as unknown as Part["offers"][number];

test("catalogue bookkeeping never reaches a buyer", () => {
  for (const junk of ["General", "Unclassified", "undefined", "null", "  ", null, undefined, "3f2b8c1e-1111-4222-8333-444455556666"])
    assert.equal(publicLabel(junk), null);
  assert.equal(publicLabel(" Brake  Pads "), "Brake Pads");
  assert.equal(describeOffer(part({ partType: "UNCLASSIFIED" }), offer({ condition: null })).summary, "");
});

test("the chosen offer decides the condition, not the part", () => {
  const mixed = part({ title: "BMW radiator", partType: "SALVAGE_OEM", partSource: "OEM", qualityTier: "USED" });
  assert.match(describeOffer(mixed, offer({ condition: "USED_GOOD" })).summary, /^Used, good/);
  assert.match(describeOffer(mixed, offer({ condition: "NEW", partSource: "AFTERMARKET", partType: "AFTERMARKET" })).summary, /^New · Aftermarket$/);
});

test("a listing that says new and used is not described or sold", () => {
  const view = describeOffer(part({ title: "Meyle brake hose OEM Used" }), offer({ condition: "NEW" }));
  assert.ok(view.conflict);
  assert.equal(view.summary, "Condition being checked");
  assert.equal(policy({ offerProblem: "CONFLICT" }).canPurchase, false);
});

test("an aftermarket number is not called an OE number", () => {
  for (const [brand, number] of [["Meyle", "0192030982"], ["Meyle", "1042030482"], ["Delphi", "LP1305"]] as const) {
    const own = ownNumber(part({ brand, manufacturerPartNumber: number, partType: "AFTERMARKET", partSource: "AFTERMARKET" }));
    assert.deepEqual(own, { value: number, label: "Manufacturer part number" });
  }
  assert.equal(ownNumber(part({ brand: "BMW", oeNumbers: ["17118743664"], partType: "SALVAGE_OEM", partSource: "OEM" }))?.label, "OE number");
});

test("the part's own number is not repeated as a reference", () => {
  assert.deepEqual(referenceNumbers(part({ manufacturerPartNumber: "LP-1305", oeNumbers: ["LP1305", "44060-AA, 44060-BB"] })), ["44060-AA", "44060-BB"]);
});

test("names drop what is printed beside them, and long names survive", () => {
  assert.equal(partName(part({ title: "DELPHI LP1305 Aftermarket Brake Pads - New Aftermarket", brand: "DELPHI", manufacturerPartNumber: "LP1305", category: "Brake Pads" })), "Delphi brake pads");
  assert.equal(partName(part({ title: "" })), "Car part");
  assert.match(partHeading(part({ title: "ذراع التحكم الأمامي", manufacturerPartNumber: "A222" })), /ذراع التحكم الأمامي · A222/);
});

test("a stray German \"for\" is put into English, and foreign names stay off the front page", () => {
  assert.equal(partName(part({ title: "Für MEYLE 014 322 0001 OIL FILTER" })), "For Meyle 014 322 0001 Oil Filter");
  assert.equal(partName(part({ title: "Für MEYLE 025 232 7117/PD BRAKE PAD SET, DISC BRAKE" })), "For Meyle 025 232 7117/PD Brake Pad Set, Disc Brake");
  for (const title of ["Für MEYLE 014 322 0001 OIL FILTER", "Stabilizer links, front left, for BMW", "Brembo brake disc", "Radiator cover, Neutral switch", ""])
    assert.equal(readsAsEnglish(part({ title })), true, title);
  for (const title of ["Anlasser BOSCH 1986S00690", "Stoßdämpfer BILSTEIN", "FÃ¼hrungsgelenk Mercedes W114", "Sonda Lambda bosch 0258003478", "FAHRWERKSFEDER VORNE MEYLE"])
    assert.equal(readsAsEnglish(part({ title })), false, title);
});

test("cart lines read like the product page, grouped by shipment", () => {
  const item = (id: string, shipmentLabel: string) => ({ id, quantity: 1, sellerOffer: { ...offer({ partSource: "AFTERMARKET", partType: "AFTERMARKET" }), shipmentLabel, canonicalPart: { id, title: "Delphi front brake pads LP1305", brand: "Delphi", manufacturerPartNumber: "LP1305", oeNumbers: [] } } }) as unknown as CartItem;
  assert.deepEqual(cartLineView(item("1", "A")), { name: "Delphi front brake pads", number: "LP1305", summary: "New · Aftermarket" });
  assert.deepEqual(groupByShipment([item("1", "A"), item("2", "B"), item("3", "A")]).map((g) => [g.name, g.items.length]), [["A", 2], ["B", 1]]);
});

test("prices are shown as the API sends them", () => {
  const offers = [offer({ id: "a", price: 130 }), offer({ id: "b", price: 118 })];
  assert.deepEqual(buyerVisibleOffers(offers).map((o) => o.price).sort(), [118, 130]);
});

test("fit is claimed only for confirmed evidence", () => {
  const row = (fields: object) => part({ fitments: [{ vehicleConfigId: "v1", ...fields }] });
  assert.equal(fitmentForConfig(row({ verified: true, confidence: 1 }), "v1"), "verified");
  assert.equal(fitmentForConfig(row({ confidence: 0.9 }), "v1"), "likely");
  assert.equal(fitmentForConfig(row({ confidence: 0.9 }), "v2"), "check");
  assert.equal(fitmentForConfig(part({}), "v1"), "unknown");
  assert.equal(fitmentForConfig(part({ compatibilityTable: [{ make: "BMW", model: "X5", year: 2018 }] }), null, { makeName: "BMW", modelName: "X5", startYear: 2018 }), "check");
  for (const [state, copy] of Object.entries(FITMENT_COPY)) assert.equal(/^Fits your/.test(copy.withVehicle("BMW X5")), state === "verified");
});

function policy(fields: Partial<Parameters<typeof selectPurchaseActionPolicy>[0]> = {}) {
  return selectPurchaseActionPolicy({ askHref: "/ask", fitment: "verified", hasSelectedVehicle: true, hasExactIdentifier: true, shipping: "AVAILABLE", garageHref: "/garage", alternativesHref: "/other", freightQuoteHref: "/quote", ...fields });
}

test("what a buyer can press, by evidence", () => {
  assert.equal(policy().canPurchase, true);
  assert.equal(policy().requiresFitmentAcknowledgment, false);
  assert.equal(policy({ fitment: "check" }).requiresFitmentAcknowledgment, true);
  assert.equal(policy({ fitment: "unknown", hasSelectedVehicle: false }).canPurchase, true);
  assert.deepEqual([policy({ fitment: "incompatible" }).canPurchase, policy({ fitment: "incompatible" }).blockedHref], [false, "/other"]);
  assert.deepEqual([policy({ offerProblem: "SOLD_OUT" }).canPurchase, policy({ offerProblem: "SOLD_OUT" }).blockedHref], [false, "/other"]);
  assert.equal(policy({ shipping: "FREIGHT_QUOTE" }).blockedHref, "/quote");
  assert.equal(policy({ shipping: "UNAVAILABLE" }).canPurchase, false);
  assert.equal(policy({ shipping: "QUOTE_FAILED" }).canPurchase, true);
});
