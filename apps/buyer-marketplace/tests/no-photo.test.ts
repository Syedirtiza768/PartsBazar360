import assert from "node:assert/strict";
import { test } from "node:test";
import { shownPhotos } from "@/lib/listing-image";
import { selectPurchaseActionPolicy } from "@/lib/purchase-action-policy";

const base = {
  askHref: "/ask", photoHref: "/photo", fitment: "unknown" as const, hasSelectedVehicle: false, hasExactIdentifier: true,
  shipping: "AVAILABLE" as const, garageHref: "/garage", alternativesHref: "/search", freightQuoteHref: "/quote",
};

test("a drawing file, an empty address or nothing at all is not a photo", () => {
  assert.deepEqual(shownPhotos(null), []);
  assert.deepEqual(shownPhotos(["", null, "https://x.test/logo.svg?v=1"]), []);
  assert.deepEqual(shownPhotos(["https://x.test/logo.svg", "https://x.test/a.jpg"]), ["https://x.test/a.jpg"]);
});

test("a used part nobody can see is sold after a photo, not before", () => {
  const policy = selectPurchaseActionPolicy({ ...base, offerProblem: "PHOTO_FIRST" });
  assert.equal(policy.canPurchase, false);
  assert.equal(policy.blockedHref, "/photo");
  assert.equal(policy.blockedLabel, "Ask for a photo");
  assert.ok(policy.note);
});

test("a new part without a photo can still be bought", () => {
  assert.equal(selectPurchaseActionPolicy({ ...base, offerProblem: null }).canPurchase, true);
});
