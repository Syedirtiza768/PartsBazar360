import assert from "node:assert/strict";
import { test } from "node:test";
import {
  partInternalLinks,
  partNumberInTitle,
  primaryPartNumber,
  scoreRelated,
  selectRelated,
  usablePartNumber,
} from "@repo/catalog-contracts";
import { isBrandChoice, ownNumber, partHeading, partName, partPosition, referenceNumbers } from "@/lib/part-view";
import { orderVehicleRows } from "@/lib/vehicle-rows";
import type { Part } from "@/lib/types";

const part = (fields: object) => ({ id: "p", title: "Part", oeNumbers: [], offers: [], ...fields }) as unknown as Part;

// A live listing on 25 Dec 2026: its number field held the word "USED".
const USED_ARM = {
  title: "2007-2014 BMW 335i Rear Right Track Control Arm 33326766054 OEM Used",
  manufacturerPartNumber: "USED",
  oeNumbers: ["USED"],
  partType: "SALVAGE_OEM",
  partSource: "OEM",
  category: "Suspension",
};

test("a word in the number field is never shown as a part number", () => {
  for (const junk of ["USED", "USEDD", "MOTOR", "NISSAN", "NO WARRANTY", "NON APPLICABILE", "N/A", "", null])
    assert.equal(usablePartNumber(junk), "", String(junk));
  for (const real of ["33326766054", "LP1305", "8K0501529N", "04465-02061", "VKDS 429004", "MZAB-DEMR"])
    assert.equal(usablePartNumber(real), real);

  const own = ownNumber(part(USED_ARM));
  assert.deepEqual(own, { value: "33326766054", label: "Part number" });
  assert.equal(partHeading(part(USED_ARM)), "2007-2014 BMW 335i Rear Right Track Control Arm · 33326766054");
  assert.deepEqual(referenceNumbers(part(USED_ARM)), []);
  assert.equal(ownNumber(part({ title: "BMW door handle", manufacturerPartNumber: "USED" })), null);
});

test("the number is read from a title, and nothing else is", () => {
  const read: Array<[string, string]> = [
    ["2007-2014 BMW 335i Rear Right Track Control Arm 33326766054 OEM Used", "33326766054"],
    ["NOS 96-97 Meyle Mercedes Benz W210 E-320 Water Hose Pump 0192030982 / 1042030482", "0192030982"],
    ["2010 Audi A4 AUDI Driver Left Front/Rear Control Arm Kit 8K0501529N", "8K0501529N"],
    ["Qty 1 Stabilus Front Hood Lift Support Strut 5B-035075", "5B-035075"],
    ["2019/20 Bentley Bentayga Front Bumper Cover", ""],
    ["2002-2005 BMW 745Li Left Roof Rail Molding", ""],
    ["BMW 335i Engine 3.0L 2979CC 120000km E90/91/92/3SRS", ""],
    ["Wheel 255/35R19 for Mercedes W222 S-Class", ""],
    ["", ""],
  ];
  for (const [title, number] of read) assert.equal(partNumberInTitle(title), number, title);
});

test("page data and links carry no junk number", () => {
  assert.equal(primaryPartNumber({ id: "p", ...USED_ARM }), "");
  const labels = partInternalLinks({ id: "p", ...USED_ARM }).map((link) => link.label);
  assert.ok(!labels.some((label) => /USED/.test(label)), labels.join(" | "));
  assert.ok(labels.includes("Other listings for 33326766054"));
});

test("a name gets back the side and position its title lost", () => {
  const lemforder = (number: string, slug: string) => part({
    title: `LEMFORDER BMW Control Arm - Lemforder ${number} - New Aftermarket`,
    brand: "LEMFORDER", manufacturerPartNumber: number, category: "Control Arms", slug,
  });
  assert.equal(partName(lemforder("3694201", "lemforder-track-control-arm-frt-right-aftermarket-3694201")), "Lemforder BMW Control Arm, front right");
  assert.equal(partName(lemforder("3767201", "lemforder-control-arm-f-axle-rh-lower-aftermarket-3767201")), "Lemforder BMW Control Arm, front lower right");
  assert.equal(partName(lemforder("3034001", "lemforder-wishbone-fr-rh-e90-91-92-3srs-aftermarket-3034001")), "Lemforder BMW Control Arm, front right");
  // The brand is said once, and an OE number in the title stays.
  assert.equal(
    partName(part({ title: "LEMFORDER BMW Control Arm - Lemforder 33326792544 3940001 - New Aftermarket", brand: "LEMFORDER", manufacturerPartNumber: "3940001", slug: "lemforder-control-arm-rh-aftermarket-3940001" })),
    "Lemforder BMW Control Arm 33326792544, right",
  );
  // The position field wins over the address.
  assert.equal(partPosition(part({ title: "Febest bushing", position: "Rear Left", slug: "febest-bushing-front" })), "rear left");
});

test("a position is not invented or repeated", () => {
  // The title already says it.
  assert.equal(partPosition(part({ ...USED_ARM, slug: "2007-2014-bmw-335i-rear-right-track-control-arm-33326766054-used" })), null);
  // Both sides named: fits either, so no side is claimed.
  assert.equal(partPosition(part({ title: "SKF bush", slug: "skf-control-arm-mntg-lh-rh" })), null);
  // A market, not a place on the car.
  assert.equal(partPosition(part({ title: "Bosch wiper motor", slug: "bosch-wiper-motor-left-hand-drive" })), null);
  assert.equal(partPosition(part({ title: "Bosch wiper motor", slug: "bosch-wiper-motor-0390241" })), null);
  assert.equal(partName(part({ title: "", slug: "x-front" })), "Car part");
});

test("the vehicles table leads with the buyer's car, then the title's, then newest", () => {
  const rows = [
    { year: 1975, make: "BMW", model: "3 Series" },
    { year: 2014, make: "BMW", model: "228i" },
    { year: 2009, make: "BMW", model: "335i" },
    { year: 2016, make: "BMW", model: "328i" },
    { year: 2020, make: "BMW", model: "335i" },
  ];
  const order = (context: Parameters<typeof orderVehicleRows>[1]) =>
    orderVehicleRows(rows, context).map((row) => `${row.year} ${row.model}`);

  assert.deepEqual(order({}), ["2020 335i", "2016 328i", "2014 228i", "2009 335i", "1975 3 Series"]);
  assert.deepEqual(order({ title: "2007-2014 BMW 335i Rear Right Track Control Arm" })[0], "2009 335i");
  assert.deepEqual(
    order({ title: "2007-2014 BMW 335i Rear Right Track Control Arm", vehicle: { makeName: "BMW", modelName: "328i", startYear: 2012, endYear: 2018 } }).slice(0, 2),
    ["2016 328i", "2009 335i"],
  );
  // Same rows, nothing added or dropped; a range counts by its last year.
  assert.equal(orderVehicleRows(rows, {}).length, rows.length);
  assert.deepEqual(orderVehicleRows([{ year: "2001–2004", make: "Audi", model: "A4" }, { year: "2012-2016", make: "Audi", model: "A5" }]).map((r) => r.model), ["A5", "A4"]);
});

test("related means the same number, or the same kind of part for the same car", () => {
  const arm = { id: "p", ...USED_ARM, category: "Control Arms", compatibleVehicles: [{ make: "BMW", model: "335i" }] };
  const candidate = (fields: object) => ({ id: "c", slug: "c", imageUrls: ["https://x/1.jpg"], ...fields });

  // What the live page showed under a BMW arm.
  for (const title of ["Fiat Freemont Control Arm Front Lower Cast Steel", "2023 Nissan Z Lower Control Arm Pin", "2014 Lexus LX570 Lower Control Arm"])
    assert.equal(scoreRelated(arm, candidate({ title, category: "Control Arms", makes: [title.split(" ").find((w) => /Fiat|Nissan|Lexus/.test(w))!] })).score, 0, title);

  assert.ok(scoreRelated(arm, candidate({ title: "2009 BMW 328i Front Lower Control Arm", category: "Control Arms", makes: ["BMW"] })).score > 0);
  assert.ok(scoreRelated(arm, candidate({ title: "2009 BMW 335i Push Rod Used OEM", category: "General", manufacturerPartNumber: "33326766054" })).reasons.includes("shared part number"));
  // Another listing whose number is also only in its title.
  assert.ok(scoreRelated(arm, candidate({ title: "2006-2013 BMW 325i Right Push Rod 33326766054 OEM Used", manufacturerPartNumber: "USED" })).score >= 50);
  // Two listings that share the junk word share nothing.
  assert.equal(scoreRelated(arm, candidate({ title: "Audi A6 door lock", manufacturerPartNumber: "USED", oeNumbers: ["USED"] })).score, 0);
  // Same make, different kind of part.
  assert.equal(scoreRelated(arm, candidate({ title: "BMW 335i tail light", category: "Tail Lights", makes: ["BMW"] })).score, 0);

  const picked = selectRelated(arm, [
    candidate({ id: "same-car", title: "2009 BMW 335i Front Control Arm", category: "Control Arms", makes: ["BMW"] }),
    candidate({ id: "same-number", title: "BMW push rod", oeNumbers: ["33 32 6 766 054"] }),
    candidate({ id: "unrelated", title: "Kia Rio control arm", category: "Control Arms", makes: ["Kia"] }),
  ]);
  assert.deepEqual(picked.map((entry) => entry.candidate.id), ["same-number", "same-car"]);
});

test("the brand filter offers brands, not numbers or listing titles", () => {
  // Values in the live brand list on 25 Dec 2026.
  for (const junk of ["1623703186", "2896B LEFT REAR BRAKE CALIPER LAND ROVER DISCOVERY", "General", "Unbranded", ""])
    assert.equal(isBrandChoice(junk), false, junk);
  for (const brand of ["FEBEST", "BMW", "Land Rover", "MANN-FILTER", "BAVARIAN MOTOR WORKS (BMW)", "A-PREMIUM", "3M", "AE"])
    assert.equal(isBrandChoice(brand), true, brand);
});
