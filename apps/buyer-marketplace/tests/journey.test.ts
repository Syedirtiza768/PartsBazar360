import assert from "node:assert/strict";
import { test } from "node:test";
import { noResultsEvent } from "@/lib/journey-tracking";
import { luxuryWhatsAppHref } from "@/lib/luxury-campaign";
import { safeNextPath } from "@/lib/next-path";
import type { StoredOrder } from "@/lib/order-history";
import { orderLabel, paymentLabel, shipmentLabel } from "@/lib/order-status";
import { parsePartsList, partsListMessage, MAX_ROWS } from "@/lib/parts-list";
import { looksLikeVin } from "@/lib/private-handoff";

test("a pasted parts list keeps every line and never reads a number as a quantity", () => {
  assert.deepEqual(parsePartsList("17118743664 x2\n- LP1305, 4\n3 x oil filter\nBrake pads front\tqty: 2\n\n5Q0 615 301 7\nunknown clip thing"), [
    { text: "17118743664", quantity: 2 },
    { text: "LP1305", quantity: 4 },
    { text: "oil filter", quantity: 3 },
    { text: "Brake pads front", quantity: 2 },
    { text: "5Q0 615 301 7", quantity: 1 },
    { text: "unknown clip thing", quantity: 1 },
  ]);
  assert.equal(parsePartsList(Array(80).fill("a").join("\n")).length, MAX_ROWS);
});

test("unmatched rows are sent, and say so", () => {
  const message = partsListMessage({ rows: [{ text: "LP1305", quantity: 2, found: "Delphi brake pads" }, { text: "mystery", quantity: 1 }], vehicle: "Land Cruiser 2018", country: "UAE" });
  assert.match(message, /1\. LP1305 \| quantity 2 \| listed: Delphi brake pads/);
  assert.match(message, /2\. mystery \| quantity 1 \| not matched/);
  assert.match(message, /Vehicle: Land Cruiser 2018/);
});

test("sign-in returns only to pages of this site", () => {
  assert.equal(safeNextPath("/checkout?step=2"), "/checkout?step=2");
  for (const bad of ["https://evil.test", "//evil.test", "/\\evil.test", "javascript:alert(1)", "", null]) assert.equal(safeNextPath(bad), "/account");
});

const order = (fields: object) => ({ id: "1", sellerOrders: [], items: [], ...fields }) as unknown as StoredOrder;
test("an order says paid only when its record does", () => {
  assert.equal(paymentLabel(order({ status: "PENDING_PAYMENT", paymentStatus: "PENDING" })), "Payment not confirmed");
  assert.equal(paymentLabel(order({ status: "PAID" })), "Paid");
  assert.equal(paymentLabel(order({ status: "PAID", paymentStatus: "CASH_ON_DELIVERY" })), "Pay in cash on delivery");
  assert.equal(orderLabel(order({ status: "PAID", sellerOrders: [{ status: "SHIPPED" }, { status: "PROCESSING" }] })), "Partly on its way");
  assert.equal(shipmentLabel("SOMETHING_NEW"), null);
});

test("no VIN goes into analytics or a WhatsApp link", () => {
  assert.equal(looksLikeVin("WBA3A5C50CF256651"), true);
  assert.doesNotMatch(JSON.stringify(noResultsEvent("WBA3A5C50CF256651", true)), /WBA3A5C50CF256651/);
  assert.doesNotMatch(luxuryWhatsAppHref({ brand: "Bentley", part: "headlight" }), /VIN/i);
});
