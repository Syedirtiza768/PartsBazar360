import assert from "node:assert/strict";
import { test } from "node:test";
import { checkCharacterOf, cleanVin, matchMake, matchYear, readVin } from "@/lib/vin";

const TODAY = new Date("2026-12-25T00:00:00Z");
const read = (vin: string) => {
  const result = readVin(vin, TODAY);
  assert.ok(result.ok, `${vin} should read`);
  return result.reading;
};

test("the check character follows the published rule", () => {
  // The two worked examples every description of the rule uses.
  assert.equal(checkCharacterOf("1M8GDM9AXKP042788"), "X");
  assert.equal(checkCharacterOf("11111111111111111"), "1");
});

test("a North American number states its maker and one model year", () => {
  const car = read("1M8GDM9AXKP042788");
  assert.equal(car.checkCharacter, "valid");
  // Character 7 is a digit, so K is 1989 and not 2019.
  assert.deepEqual(car.years, [1989]);
  assert.equal(car.builtIn, "usa");
});

test("a North American number with a wrong check character is refused", () => {
  const result = readVin("1M8GDM9A1KP042788", TODAY);
  assert.deepEqual(result, { ok: false, reason: "check", length: 17 });
});

test("a Japanese-built car for the Gulf: maker, country, and the year", () => {
  const car = read("JTMHX05J5E4056789");
  assert.deepEqual(car.makes, ["Toyota"]);
  assert.equal(car.builtIn, "japan");
  assert.deepEqual(car.years, [2014, 1984]);
  // Outside North America and China a wrong check character is not a mistake.
  assert.equal(car.checkCharacter, "unchecked");
});

test("codes shared by several makes list each, the usual one first", () => {
  assert.deepEqual(read("JTEBU5JR0E5123456").makes, ["Toyota", "Lexus"]);
  assert.deepEqual(read("JN8AY2NY5E9123456").makes, ["Nissan", "Infiniti"]);
  assert.deepEqual(read("JTHBK1GG0E2123456").makes, ["Lexus"]);
  assert.deepEqual(read("KMHD35LH5EU123456").makes, ["Hyundai", "Genesis"]);
});

test("a German car built for a market outside North America gets no year", () => {
  const car = read("WDD2040481A123456");
  assert.deepEqual(car.makes, ["Mercedes-Benz"]);
  // Character 10 here is not a year. Saying 2001 would be wrong.
  assert.deepEqual(car.years, []);
});

test("Volkswagen group cars state the year on every market", () => {
  assert.deepEqual(read("WVWZZZ1KZ6W123456").years, [2006]);
});

test("a year code that is not a year gives none", () => {
  assert.deepEqual(read("JTDKB20U403012345").years, []);
});

test("a year in the future is not offered", () => {
  // V is 1997 or 2027; 2027 is next year's model, so both stand. W is 1998 only.
  assert.deepEqual(read("JTMHX05J5V4056789").years, [2027, 1997]);
  assert.deepEqual(read("JTMHX05J5W4056789").years, [1998]);
});

test("an unknown maker code reads, with no make", () => {
  const car = read("EX9AAAAAAAA123456");
  assert.deepEqual(car.makes, []);
});

test("letters a chassis number never has are read as the digits they stand for", () => {
  assert.deepEqual(cleanVin("jtm hx05j-5e4o56789"), { vin: "JTMHX05J5E4056789", corrected: true });
  assert.equal(read("JTMHX05J5E4O56789").corrected, true);
  assert.equal(read("JTMHX05J5E4056789").corrected, false);
});

test("a number that is too short, too long or has other characters is refused with the reason", () => {
  assert.deepEqual(readVin("", TODAY), { ok: false, reason: "empty", length: 0 });
  assert.deepEqual(readVin("JTMHX05J5E40567", TODAY), { ok: false, reason: "length", length: 15 });
  assert.deepEqual(readVin("JTMHX05J5E4056789AB", TODAY), { ok: false, reason: "length", length: 19 });
  assert.deepEqual(readVin("JTMHX05J5E40567#9", TODAY), { ok: false, reason: "characters", length: 17 });
});

test("the make is matched to the vehicle list whatever its spelling", () => {
  const listed = [{ id: "1", name: "Mercedes-Benz" }, { id: "2", name: "KIA" }, { id: "3", name: "Citroën" }];
  assert.equal(matchMake(["Mercedes-Benz"], listed)?.id, "1");
  assert.equal(matchMake(["Kia"], listed)?.id, "2");
  assert.equal(matchMake(["Citroen"], listed)?.id, "3");
  assert.equal(matchMake(["Geely"], listed), null);
});

test("a year is pre-selected only when the list offers exactly one of the candidates", () => {
  const listed = [{ value: "2014" }, { value: "2015" }, { value: "1984" }];
  assert.equal(matchYear([2015], listed), "2015");
  assert.equal(matchYear([2014, 1984], listed), null);
  assert.equal(matchYear([2016, 1986], listed), null);
  assert.equal(matchYear([], listed), null);
});
