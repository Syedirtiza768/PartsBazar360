import assert from "node:assert/strict";
import { test } from "node:test";
import { lightPhoto, originalPhoto, photoAttempts } from "@/lib/listing-image";

const OLD = "https://i.ebayimg.com/00/s/OTky=/z/RpUAAe~w-J5p_hie/$_12.PNG?set_id=2";
const NEW = "https://i.ebayimg.com/images/g/RpUAAe~w-J5p_hie/s-l500.jpg";
const id = "https://i.ebayimg.com/images/g/RpUAAe~w-J5p_hie";

test("both eBay namings give the same light photo", () => {
  for (const url of [OLD, NEW]) assert.equal(lightPhoto(url, 300)?.src, `/img-proxy/?url=${id}/s-l300.webp`);
  assert.equal(lightPhoto(NEW, 300)?.srcSet, undefined);
  assert.match(lightPhoto(OLD, 1600)?.srcSet ?? "", /s-l640\.webp 640w, .*s-l1600\.webp 1600w$/);
});

test("photos from other places have no light version", () => {
  for (const url of ["https://example.com/images/g/abc/s-l500.jpg", "/uploads/a.jpg", "https://i.ebayimg.com/00/s/OTky=/z/abc"]) {
    assert.equal(lightPhoto(url, 1600), null);
  }
});

test("the original keeps its own format and address", () => {
  assert.equal(originalPhoto(OLD, 300).src, "/img-proxy/?url=https://i.ebayimg.com/00/s/OTky=/z/RpUAAe~w-J5p_hie/$_35.PNG?set_id=2");
  assert.equal(originalPhoto(NEW, 1600).src, `/img-proxy/?url=${id}/s-l1600.jpg`);
  assert.equal(originalPhoto("/uploads/a.jpg", 300).src, "/uploads/a.jpg");
  assert.equal(originalPhoto("https://example.com/a.jpg", 300).src, "/img-proxy/?url=https://example.com/a.jpg");
});

test("the seller's own address is the last try", () => {
  const url = "https://example.com/a.jpg";
  assert.deepEqual(photoAttempts(url, 300).map((photo) => photo.src), [`/img-proxy/?url=${url}`, url]);
  assert.equal(photoAttempts(NEW, 300).length, 3);
  assert.deepEqual(photoAttempts("/uploads/a.jpg", 300), [{ src: "/uploads/a.jpg" }]);
});
