import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// The address rules of nginx's /img-proxy/, read from the config itself.
const nginx = readFileSync(new URL("../../nginx/nginx.conf", import.meta.url), "utf8");
const rules = [...nginx.matchAll(/if \(\$arg_url (!?)~\* "([^"]+)"\) \{\s*return 403;/g)].map(
  ([, negated, source]) => ({ negated: Boolean(negated), pattern: new RegExp(source.replaceAll("\\\\", "\\"), "i") }),
);
// A "!~*" rule refuses what does not match it; a "~*" rule refuses what does.
const allowed = (url) => rules.every(({ negated, pattern }) => pattern.test(url) === negated);

test("listing photo hosts are fetched", () => {
  assert.equal(rules.length, 2);
  for (const url of [
    "https://i.ebayimg.com/images/g/abc/s-l500.jpg",
    "http://static.febest.de:80/a.png",
    "https://gridximges.s3.me-central-1.amazonaws.com/blackline/a.jpg",
    "https://xn--80ak6aa92e.xn--p1ai/a.jpg",
  ]) {
    assert.ok(allowed(url), url);
  }
});

test("internal services and addresses are refused", () => {
  for (const url of [
    "http://opensearch:9200/",
    "http://api:3001/health",
    "http://redis/",
    "http://opensearch./",
    "http://opensearch.partsbazar360_app-network/",
    "http://127.0.0.1/",
    "http://169.254.169.254/latest/meta-data/",
    "http://2130706433/",
    "http://0x7f.0x0.0x0.0x1/",
    "http://[::1]/",
    "http://a.example.com:9200/",
    "http://a.example.com@opensearch:9200/",
    "http://host.docker.internal/",
    "http://ip-10-0-0-1.ec2.internal/",
    "http://a.example.com?x",
    "file:///etc/passwd",
    "",
  ]) {
    assert.ok(!allowed(url), url);
  }
});
