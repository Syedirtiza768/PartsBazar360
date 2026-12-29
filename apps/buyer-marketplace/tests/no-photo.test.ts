import assert from "node:assert/strict";
import { test } from "node:test";
import { shownPhotos } from "@/lib/listing-image";
import { selectPurchaseActionPolicy } from "@/lib/purchase-action-policy";

const base = {
  askHref: "/ask", fitment: "unknown" as const, hasSelectedVehicle: false, hasExactIdentifier: true,
  shipping: "AVAILABLE" as const, garageHref: "/garage", alternativesHref: "/search", freightQuoteHref: "/quote",
};

test("a drawing file, an empty address or nothing at all is not a photo", () => {
  assert.deepEqual(shownPhotos(null), []);
  assert.deepEqual(shownPhotos(["", null, "https://x.test/logo.svg?v=1"]), []);
  assert.deepEqual(shownPhotos(["https://x.test/logo.svg", "https://x.test/a.jpg"]), ["https://x.test/a.jpg"]);
});

test("a part without a photo can be bought, used or new", () => {
  assert.equal(selectPurchaseActionPolicy({ ...base, offerProblem: null }).canPurchase, true);
});
