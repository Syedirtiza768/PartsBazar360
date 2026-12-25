import assert from "node:assert/strict";
import { test } from "node:test";
import { allMessages, dirOf, fill, translate, translator } from "@/lib/i18n";
import { plainArabic, readArabicQuery } from "@/lib/i18n/arabic-search";
import { groupLabel } from "@/lib/i18n/groups";

test("every message has a text in both languages", () => {
  const messages = allMessages();
  assert.ok(messages.length > 200);
  for (const { key, en, ar } of messages) {
    assert.equal(typeof en, "string", key);
    assert.equal(typeof ar, "string", key);
  }
});

test("an Arabic text uses no placeholder its English text does not have", () => {
  const names = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1] ?? "");
  for (const { key, en, ar } of allMessages()) {
    // Arabic may leave one out ("one part" needs no number), never add one.
    const known = new Set(names(en));
    assert.deepEqual(names(ar).filter((name) => !known.has(name)), [], key);
  }
});

test("an Arabic text is written in Arabic, unless it is only a name or a number", () => {
  const arabic = /[\u0600-\u06FF]/;
  const untranslated = allMessages().filter(({ en, ar }) => ar && /[a-z]{3}/i.test(en) && !arabic.test(ar) && ar === en);
  // Names that are the same in both: "English", brand names, a format with no words.
  const allowed = untranslated.filter(({ en }) => /^(English|WhatsApp|eBay|PartsBazar360|TRN|VIN|[\W\d{}a-z]*\{\w+\}[\W\d{}]*)$/i.test(en.trim()));
  assert.deepEqual(untranslated.map((message) => message.key).sort(), allowed.map((message) => message.key).sort());
});

test("a message is filled from its values and English is the fallback", () => {
  assert.equal(fill("{a} to {b}", { a: 1, b: 2 }), "1 to 2");
  assert.equal(fill("{a} and {missing}", { a: "x" }), "x and {missing}");
  assert.equal(translate("en", "vin.errLength", { length: 15 }), "A chassis number has 17 characters. This one has 15.");
  assert.match(translate("ar", "vin.errLength", { length: 15 }), /15/);
  assert.equal(translator("en")("common.addToCart"), "Add to cart");
  assert.equal(dirOf("ar"), "rtl");
  assert.equal(dirOf("en"), "ltr");
});

test("the fourteen category groups have Arabic names and other names pass through", () => {
  const ar = translator("ar");
  const en = translator("en");
  assert.equal(groupLabel(en, "Fuel System"), "Fuel System");
  assert.notEqual(groupLabel(ar, "Fuel System"), "Fuel System");
  assert.equal(groupLabel(ar, "Brake Pads"), "Brake Pads");
});

test("Arabic letters written several ways are read as one", () => {
  assert.equal(plainArabic("الرَّدِيتَر"), "الرديتر");
  assert.equal(plainArabic("مكينة"), plainArabic("مكينه"));
  assert.equal(plainArabic("إطار"), "اطار");
  assert.equal(plainArabic("موديل ٢٠١٨"), "موديل 2018");
});

test("an Arabic search is read into the catalogue's English", () => {
  assert.deepEqual(readArabicQuery("فحمات فرامل تويوتا كامري"), { query: "brake pads Toyota Camry", changed: true, unread: [] });
  assert.equal(readArabicQuery("رديتر لاند كروزر 2018").query, "radiator Land Cruiser 2018");
  assert.equal(readArabicQuery("الرديتر").query, "radiator");
  assert.equal(readArabicQuery("صدام امامي نيسان باترول").query, "front bumper Nissan Patrol");
  assert.equal(readArabicQuery("كمبروسر مكيف مرسيدس").query, "ac compressor Mercedes-Benz");
  // The longer name wins over the word inside it.
  assert.equal(readArabicQuery("طرمبة بنزين").query, "fuel pump");
  assert.equal(readArabicQuery("مساعدات خلفي يمين").query, "shock absorber rear right");
});

test("a part number typed among Arabic words is kept as typed", () => {
  assert.equal(readArabicQuery("رديتر 17118743664").query, "radiator 17118743664");
  assert.equal(readArabicQuery("فلتر زيت 04152-YZZA1").query, "oil filter 04152-YZZA1");
});

test("small words are dropped and unknown words are reported", () => {
  assert.deepEqual(readArabicQuery("ابي رديتر حق كامري"), { query: "radiator Camry", changed: true, unread: [] });
  const read = readArabicQuery("رديتر خزعبلات");
  assert.equal(read.query, "radiator");
  assert.deepEqual(read.unread, ["خزعبلات"]);
});

test("an English search and an unreadable Arabic one are left alone", () => {
  assert.deepEqual(readArabicQuery("BMW radiator"), { query: "BMW radiator", changed: false, unread: [] });
  const read = readArabicQuery("خزعبلات");
  assert.equal(read.query, "خزعبلات");
  assert.equal(read.changed, false);
});
