import assert from "node:assert/strict";
import { test } from "node:test";
import {
  groupForCategory,
  isUnplacedCategory,
  placeByTitle,
  placeCategory,
  placementGroups,
} from "@repo/catalog-contracts";

const place = (title: string) => {
  const placed = placeByTitle(title);
  return placed ? `${placed.categoryGroup} > ${placed.category}` : null;
};

// Live titles on 25 Dec 2026, each outside every category page that day.
test("a title places its part in the storefront's own categories", () => {
  assert.equal(place("NAPA Brake Pads AD-7318B New Replacement"), "Brakes > Brake Pads");
  assert.equal(place("2009-2019 Audi A4 Coil Spring 8K0411105DB OEM Used"), "Suspension > Coil Springs");
  assert.equal(place("2011 Land Rover Range Rover Sport Fuse Box AH2214F041BJ"), "Electrical > Fuse Boxes");
  assert.equal(place("2012-2015 Jaguar XF Trunk Deck Lid C2Z14453"), "Body > Tailgates & Trunk Lids");
  assert.equal(place("2012 Ford Focus Thermostat Housing W584A"), "Cooling > Thermostats");
  assert.equal(place("FEBEST Rear Crossmember Bushing TAB-310 - New Aftermarket"), "Suspension > Suspension");
  assert.equal(place("2017-2025 Jaguar F Pace Left Headlight Assembly T2H57022 OEM Used"), "Lighting > Headlights");
});

test("the longest part name wins, so a component is not filed as the assembly", () => {
  assert.equal(place("BMW Brake Pad Wear Sensor 34356792289"), "Brakes > Brakes");
  assert.equal(place("2008 Mercedes GL500 Hood Release Cable Used OEM A1648800259"), "Body > Hood Components");
  assert.equal(place("FEBEST Lower Control Arm Ball Joint Boot 44x42x18 NBJB-V35"), "Suspension > Ball Joints");
  assert.equal(place("2013-2022 Land Rover Range Rover Liftgate Lock Latch Actuator CPLA442A66AE"), "Body > Trunk Lock & Latch Components");
});

test("between equal names the later one decides, as English puts the part last", () => {
  // The import filed this under Engine, because "motor" is in the title.
  assert.equal(place("2008-2018 Volkswagen Passat Rear Door Window Motor 561959703A OEM Used"), "Body > Window Motors");
  assert.equal(place("2010-2017 Chevrolet Malibu Rear Door Window Switch 20933566"), "Electrical > Electrical");
});

test("a general name loses to a specific one", () => {
  assert.equal(place("Audi A6 Bumper Trim Cover 4G0807000"), "Body > Bumpers");
  assert.equal(place("2006-2014 Volkswagen GTI Front Door High Frequency Speaker 1K0035411A"), "Electrical > Speakers");
  assert.equal(place("2010-2015 Jaguar XJ Electronic Parking Brake Control Module C2D19843"), "Brakes > Parking Brake Components");
});

test("words after 'with' or 'for' describe the part and do not rename it", () => {
  assert.equal(place("Audi A8 Dashboard Dash Panel w Air Duct LHD 4H1857001 OEM Used"), "Interior > Dashboards");
  assert.equal(place("FEBI 45994 Coolant Hose with quick connectors Mercedes-Benz C-Class"), "Cooling > Radiator Hoses");
  // Nothing before "for" names a part, so the whole title is read.
  assert.equal(place("FEBI 8240 Gas Spring for bonnet BMW 3 Series OE 51231906286"), "Body > Hood Components");
});

test("a pillar trim is not a wheel, and SEAT is a make", () => {
  // "Trim" contains "rim": the old keyword guess filed this under Wheels.
  assert.equal(place("2016-2018 Cadillac CT6 Rear Pillar Trim A075144"), "Interior > Interior");
  assert.equal(place("SEAT Leon Thermostat 03L121111AD"), "Cooling > Thermostats");
  assert.equal(place("Seat Ibiza 6J0807000"), null);
});

test("a title that names no part is not placed anywhere", () => {
  for (const title of ["Bentley Support Bracket 4W0821230", "FEBEST Retainer Clip 88570-138", "Mercedes CLK 200 Clamp A2029881278", "", null])
    assert.equal(place(title as string), null, String(title));
});

test("placing fills a gap and never overrules a stored category", () => {
  const stored = placeCategory({ title: "NAPA Brake Pads AD-7318B", category: "Brake Calipers", categoryGroup: "Brakes" });
  assert.deepEqual([stored.source, stored.category, stored.categoryGroup], ["stored", "Brake Calipers", "Brakes"]);
  for (const group of [null, "", "General", "Other"]) {
    const placed = placeCategory({ title: "NAPA Brake Pads AD-7318B", category: "General", categoryGroup: group });
    assert.deepEqual([placed.source, placed.category, placed.categoryGroup], ["title", "Brake Pads", "Brakes"], String(group));
    assert.equal(isUnplacedCategory(group), true);
  }
  const left = placeCategory({ title: "Bentley Support Bracket", category: "General", categoryGroup: null });
  assert.deepEqual([left.source, left.category, left.categoryGroup], ["none", "General", null]);
});

test("a category knows its group", () => {
  assert.equal(groupForCategory("Brake Pads"), "Brakes");
  assert.equal(groupForCategory("brakes"), "Brakes");
  assert.equal(groupForCategory("Suspension and Steering"), null);
  assert.deepEqual(placementGroups(), [
    "Body", "Brakes", "Climate Control", "Cooling", "Electrical", "Engine", "Exhaust",
    "Fuel System", "Interior", "Lighting", "Steering", "Suspension", "Transmission", "Wheels",
  ]);
});
