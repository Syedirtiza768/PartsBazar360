import assert from "node:assert/strict";
import { test } from "node:test";
import { BUILT_IN_GUIDES, storefrontPath, builtInGuide, guideLinks, guidesForGroup, withBuiltInGuides } from "@/lib/guides";
import { KIT_JOBS, fillsRole, kitJob, kitRoleParams } from "@/lib/kits";
import { conditionSplit, mergeMakes, modelsOfMake, shelfGroups, showable } from "@/lib/marque";
import type { TaxonomyNode } from "@/lib/taxonomy";
import type { FacetsResponse, Part } from "@/lib/types";

const node = (fields: Partial<TaxonomyNode>): TaxonomyNode =>
  ({ kind: "make", name: "Audi", slug: "audi", productCount: 10, indexable: true, ...fields });
const facets = (fields: Partial<FacetsResponse>): FacetsResponse =>
  ({ brands: [], categories: [], categoryGroups: [], makes: [], partTypes: [], conditions: [], sourceTags: [], ...fields });

test("two spellings of one make are one line, with the counts added", () => {
  // Live on 25 Dec 2026: "KIA" 1,610 and "Kia" 936, both at /vehicles/kia.
  const merged = mergeMakes([
    node({ name: "Kia", slug: "kia", productCount: 936 }),
    node({ name: "Audi", slug: "audi", productCount: 11600 }),
    node({ name: "KIA", slug: "kia", productCount: 1610 }),
    node({ name: "Checker", slug: "checker", productCount: 0 }),
  ]);
  assert.deepEqual(merged.map((make) => [make.name, make.productCount]), [["Audi", 11600], ["KIA", 2546]]);
});

test("a make lists only its own models that have a page, the fullest first", () => {
  const model = (name: string, make: string, productCount: number, indexable = true) =>
    node({ kind: "model", name, slug: name.toLowerCase(), productCount, indexable, parents: [{ kind: "make", name: make }] });
  const models = [model("A4", "Audi", 1784), model("A6", "Audi", 3366), model("GTC", "Bentley", 4, false), model("X5", "BMW", 1571), model("A3", "AUDI", 840)];
  assert.deepEqual(modelsOfMake(models, "audi").map((m) => m.name), ["A6", "A4", "A3"]);
  assert.deepEqual(modelsOfMake(models, "Bentley"), []);
});

test("'Other' and 'General' are never offered as an area of the car", () => {
  const groups = shelfGroups(facets({
    categoryGroups: [
      { name: "Other", count: 43332 }, { name: "General", count: 17043 }, { name: "Body", count: 8838 },
      { name: "Brakes", count: 4770 }, { name: "TP", count: 0 },
    ] as FacetsResponse["categoryGroups"],
  }));
  assert.deepEqual(groups.map((group) => group.name), ["Body", "Brakes"]);
});

test("new and used counts come from the list itself", () => {
  assert.deepEqual(conditionSplit(facets({ conditions: [{ name: "NEW", count: 12 }, { name: "USED", count: 300 }] })), { fresh: 12, used: 300 });
  assert.deepEqual(conditionSplit(null), { fresh: 0, used: 0 });
});

test("an arrival needs a photograph and an offer", () => {
  const part = (fields: object) => ({ id: "p", title: "Part", offers: [{ id: "o", price: 1, condition: "USED" }], ...fields }) as unknown as Part;
  assert.equal(showable(part({ imageUrls: ["https://example.test/a.jpg"] })), true);
  assert.equal(showable(part({ imageUrls: ["https://example.test/placeholder.svg"] })), false);
  assert.equal(showable(part({ imageUrls: [] })), false);
  assert.equal(showable(part({ imageUrls: ["https://example.test/a.jpg"], offers: [] })), false);
});

test("a job list searches new parts for one car and nothing else", () => {
  const job = kitJob("brake-service")!;
  const pads = job.roles.find((role) => role.key === "pads")!;
  assert.equal(String(kitRoleParams(pads, "BMW", "X5")), "make=BMW&q=X5+brake+pads&condition=NEW");
  assert.equal(kitJob("engine-rebuild"), null);
});

test("a role takes only the part it names", () => {
  const job = kitJob("brake-service")!;
  const role = (key: string) => job.roles.find((r) => r.key === key)!;
  const pads = { title: "FEBI BILSTEIN Brake Pad Set 16729 - New Aftermarket" };
  const sensor = { title: "BMW Brake Pad Wear Sensor 34356792289" };
  const disc = { title: "TEXTAR Brake Disc Vented W204 92159603 - New Aftermarket" };
  assert.equal(fillsRole(role("pads"), pads), true);
  assert.equal(fillsRole(role("pads"), sensor), false);
  assert.equal(fillsRole(role("sensors"), sensor), true);
  assert.equal(fillsRole(role("discs"), disc), true);
  assert.equal(fillsRole(role("discs"), pads), false);
  assert.equal(fillsRole(role("pads"), { title: "Bentley Support Bracket 4W0821230" }), false);
});

test("every job has roles, and no two jobs share an address", () => {
  assert.equal(new Set(KIT_JOBS.map((job) => job.slug)).size, KIT_JOBS.length);
  for (const job of KIT_JOBS) {
    assert.ok(job.roles.length >= 3, job.slug);
    assert.equal(new Set(job.roles.map((role) => role.key)).size, job.roles.length, job.slug);
  }
});

test("a published post replaces the built-in guide at the same address", () => {
  const post = { slug: "how-to-check-a-part-fits", title: "Staff rewrite" };
  const other = { slug: "used-auto-parts-dubai", title: "Used auto parts" };
  const merged = withBuiltInGuides([post, other]);
  assert.equal(merged.length, BUILT_IN_GUIDES.length + 1);
  assert.equal(merged.filter((item) => item.slug === post.slug).length, 1);
  assert.equal(merged.find((item) => item.slug === post.slug)!.title, "Staff rewrite");
  assert.equal(withBuiltInGuides([]).length, BUILT_IN_GUIDES.length);
  assert.equal(builtInGuide("nothing-here"), null);
});

test("a guide links only to pages the storefront has", () => {
  const jobs = new Set(KIT_JOBS.map((job) => `/kits/${job.slug}`));
  const guides = new Set(BUILT_IN_GUIDES.map((guide) => `/blog/${guide.slug}`));
  const fixed = /^\/(search(\?.*)?|garage|kits|return-policy|support(\?category=FITMENT|\/parts-list)|parts\/system\/(suspension|brakes))$/;
  for (const link of guideLinks()) {
    assert.ok(fixed.test(link) || jobs.has(link) || guides.has(link), link);
  }
  // Every job is reachable from the guide about jobs.
  for (const job of jobs) assert.ok(guideLinks().includes(job), job);
});

test("a guide makes no promise the catalogue cannot keep", () => {
  for (const guide of BUILT_IN_GUIDES) {
    assert.doesNotMatch(guide.content, /guarantee|warrant|always fits|will fit|certified|tested|\bAED\b|working days|free (delivery|shipping)/i, guide.slug);
    assert.ok(guide.excerpt && guide.content.length > 600, guide.slug);
  }
  assert.deepEqual(guidesForGroup("brakes").map((guide) => guide.slug), ["left-right-front-rear", "parts-for-a-job"]);
  assert.deepEqual(guidesForGroup("Lubricants"), []);
});

test("a link in a guide stays inside the storefront, however the author wrote it", () => {
  assert.equal(storefrontPath("/blog/how-to-read-a-part-number"), "/blog/how-to-read-a-part-number");
  assert.equal(storefrontPath("/buyer/search?condition=USED"), "/search?condition=USED");
  assert.equal(storefrontPath("/buyer"), "/");
  assert.equal(storefrontPath("/buyers-guide"), "/buyers-guide");
});
