import assert from "node:assert/strict";
import { test } from "node:test";
import { describeOffer } from "@/lib/part-view";
import { fitCheckMessage, warrantyText } from "@/lib/protection";
import { destinationForTimeZone } from "@/lib/shipping-destination";
import type { Part } from "@/lib/types";

const part = (fields: object) => ({ id: "p", title: "Part", oeNumbers: [], offers: [], ...fields }) as unknown as Part;
const offer = (fields: object) => ({ id: "o", price: 1, currency: "AED", condition: "NEW", ...fields }) as unknown as Part["offers"][number];

test("a Gulf device gets its country as the delivery default, and no other device gets a guess", () => {
  const gulf: Array<[string, string]> = [
    ["Asia/Dubai", "UAE"], ["Asia/Riyadh", "Saudi Arabia"], ["Asia/Kuwait", "Kuwait"],
    ["Asia/Qatar", "Qatar"], ["Asia/Bahrain", "Bahrain"], ["Asia/Muscat", "Oman"],
  ];
  for (const [zone, country] of gulf) assert.equal(destinationForTimeZone(zone), country);
  // Zones shared by several countries, or outside the Gulf, are the buyer's to choose.
  for (const zone of ["Europe/London", "America/New_York", "Asia/Karachi", "Africa/Lagos", "UTC", "", null, undefined])
    assert.equal(destinationForTimeZone(zone), "", String(zone));
});

test("the origin of a part is explained in one sentence, or not at all", () => {
  const used = describeOffer(part({ brand: "BMW", partType: "SALVAGE_OEM", partSource: "OEM" }), offer({ condition: "USED" }));
  assert.equal(used.meaning, "Made for the vehicle maker and taken off a vehicle.");

  const aftermarket = describeOffer(part({ brand: "LEMFORDER", partType: "AFTERMARKET", partSource: "AFTERMARKET" }), offer({}));
  assert.equal(aftermarket.meaning, "Made by Lemforder, not by the vehicle maker.");
  assert.equal(describeOffer(part({ brand: "SKF", partType: "AFTERMARKET" }), offer({})).meaning, "Made by SKF, not by the vehicle maker.");
  assert.equal(describeOffer(part({ partType: "AFTERMARKET" }), offer({})).meaning, "Made by a parts brand, not by the vehicle maker.");

  const genuine = describeOffer(part({ brand: "Toyota", partType: "GENUINE_OEM" }), offer({}));
  assert.equal(genuine.meaning, "Sold under the vehicle maker's own brand.");

  // Not known, or contradicted: nothing is claimed.
  assert.equal(describeOffer(part({ partType: "UNCLASSIFIED" }), offer({})).meaning, null);
  assert.equal(describeOffer(part({ title: "Meyle hose OEM Used", partType: "AFTERMARKET" }), offer({ condition: "NEW" })).meaning, null);
});

test("no warranty is stated until the business sets one", () => {
  assert.equal(warrantyText(true), null);
  assert.equal(warrantyText(false), null);
});

test("the fit check names the part and leaves the chassis number to the buyer", () => {
  const message = fitCheckMessage("Lemforder BMW Control Arm, front right", "3694201");
  assert.match(message, /Lemforder BMW Control Arm, front right, 3694201/);
  assert.match(message, /chassis number \(VIN\) is: $/);
  // No 17-character VIN can be in it: none is passed in.
  assert.doesNotMatch(message, /\b[A-HJ-NPR-Z0-9]{17}\b/);
  assert.match(fitCheckMessage("BMW door handle"), /order: BMW door handle\. My/);
});
