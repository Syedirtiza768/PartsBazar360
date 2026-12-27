import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ALLOWED_PREFIXES, BUCKET, FORMER_BUCKET, imageKeyFromRequest } from "./image-source.mjs";

const s3Url = (key, bucket = BUCKET) => `https://${bucket}.s3.amazonaws.com/${key}`;
// What the proxy receives: nginx passes the query string through as the browser sent it.
const keyFor = (url) => imageKeyFromRequest(`/image?url=${encodeURI(url)}`);

const nginx = readFileSync(new URL("../../nginx/nginx.conf", import.meta.url), "utf8");
const rule = nginx.match(/if \(\$arg_url ~\* "([^"]+)"\) \{\s*rewrite \^ \/_private-image-proxy last;/);
const nginxRoutes = new RegExp(rule[1].replaceAll("\\\\", "\\"), "i");

const served = [
  "mhn/catalog-images/inventory/35f00c46-8a79-4493-b6b5-01b0c7e3bd0b/7397cc58c852393b1988.png",
  "mhn/catalog-images/catalog-product/27b1e799-bd56-4cc2-8eee-a90d511d053e/1bc44a0ce5493d43c47f.png",
  "mhn/catalog-images/catalog-product/3d777a2f-a172-4de5-8db2-dae10b16c16d/8f09100a9a95e2b9c125.jp",
  "mhn/catalog-images/pipeline-images/5d5c2413/LNC-7193-Black-HVAC-004/000.jpg",
  "mhn/catalog-images/recovered-1c3a0f2a/a86afa72-4bb8-46c0-bc23-4dd4e5a3d27e.webp",
  "mhn/image-drive/7N0937503/7NO937503_02.JPG",
  "mhn/temp/aef0c4ff-1aa6-4545-9fda-7b5bc635e3b92.jpg",
  "catalog-images/healed/0fe249f4-6e90-4a88-ac2f-280d101417e3.png",
];

test("every referenced listing folder is served, under either bucket name", () => {
  for (const key of served) {
    for (const bucket of [BUCKET, FORMER_BUCKET]) {
      assert.equal(keyFor(s3Url(key, bucket)), key);
      assert.match(s3Url(key, bucket), nginxRoutes);
    }
  }
});

test("nginx routes exactly the folders the proxy allows", () => {
  const folders = rule[1].slice(rule[1].indexOf(".com/") + 5);
  for (const prefix of ALLOWED_PREFIXES) assert.match(s3Url(`${prefix}a.jpg`), nginxRoutes);
  // Count the alternatives, so a folder added to nginx alone fails here.
  const alternatives = (folders.match(/\|/g) || []).length + 1;
  assert.equal(alternatives, ALLOWED_PREFIXES.length);
});

test("other private folders stay private", () => {
  for (const key of [
    "backup.sql",
    "mhn/backup.jpg",
    "mhn/shared/new-condition-listing-images/a.webp",
    "mhn/catalog-images/a.jpg",
    "mhn/catalog-images/recovered-ffffffff/a.jpg",
    "mhn/temporary/a.jpg",
    "catalog-images/a.jpg",
    "MHN/temp/a.jpg",
  ]) {
    assert.throws(() => keyFor(s3Url(key)), /not allowed/, key);
  }
});

test("only image files are served from an allowed folder", () => {
  for (const name of ["export.csv", "dump.sql.gz", "page.svg", "noextension", ""]) {
    assert.throws(() => keyFor(s3Url(`mhn/temp/${name}`)), /not allowed/, name);
  }
});

test("path tricks cannot leave an allowed folder", () => {
  for (const key of [
    "mhn/temp/../secret.jpg",
    "mhn/temp/%2e%2e/secret.jpg",
    "mhn/temp/..%2Fsecret.jpg",
    "mhn/temp/..%5Csecret.jpg",
    "mhn/temp/%00.jpg",
  ]) {
    assert.throws(() => imageKeyFromRequest(`/image?url=${s3Url(key)}`), /not allowed/, key);
  }
});

test("only our bucket over https is accepted", () => {
  const key = "mhn/temp/a.jpg";
  for (const url of [
    s3Url(key, "someone-else"),
    s3Url(key, `${BUCKET}-x`),
    `http://${BUCKET}.s3.amazonaws.com/${key}`,
    `https://${BUCKET}.s3.amazonaws.com.evil.test/${key}`,
    `https://user@${BUCKET}.s3.amazonaws.com/${key}`,
    `https://${BUCKET}.s3.amazonaws.com:8443/${key}`,
  ]) {
    assert.throws(() => keyFor(url), /not allowed/, url);
  }
  assert.throws(() => imageKeyFromRequest("/image"), /Missing/);
});
