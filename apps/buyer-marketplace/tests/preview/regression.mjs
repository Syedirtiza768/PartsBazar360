/* global localStorage, document, window, DataTransfer, ClipboardEvent, getComputedStyle, innerHeight, scrollTo -- used inside the page */
/**
 * The buyer journeys that must keep working, run in a real browser against
 * the local preview (never the live site):
 *
 *   npm run preview:gateway      pretend orders, SMS and payments
 *   npm run dev                  or: npm run build && npm start
 *   npm run test:preview
 *
 * Catalogue searches read the live catalogue through the gateway; everything
 * that writes is answered from memory.
 */
import assert from "node:assert/strict";
import process from "node:process";
import { chromium } from "playwright";

const SITE = "http://localhost:3000/buyer";
const GATEWAY = "http://localhost:4010/__preview";
const only = process.argv[2];

const browser = await chromium.launch({ channel: "chrome" });
const post = (path, body) => fetch(`${GATEWAY}/${path}`, { method: "POST", body: body && JSON.stringify(body) }).then((r) => r.json().catch(() => null));
const state = () => fetch(`${GATEWAY}/state`).then((r) => r.json());

async function visit(path, { width = 390, height = 844, storage = {} } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, isMobile: width < 768, hasTouch: width < 768 });
  await context.route(/^https?:\/\/(?!localhost)/, (route) => route.abort());
  // With requests intercepted, Chrome never completes a beacon that is redirected
  // (here: to the address with a trailing slash). Six of them hold every
  // connection to the site, and the next page waits. Answer it in this layer.
  await context.route(/\/search\/enrichment\/prewarm/, (route) => route.fulfill({ status: 201, contentType: "application/json", body: "{}" }));
  await context.addInitScript((values) => { for (const key in values) localStorage.setItem(key, JSON.stringify(values[key])); }, storage);
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  await page.goto(SITE + path, { waitUntil: "load" });
  await page.waitForTimeout(700);
  return page;
}
const main = (page) => page.locator("main").innerText();
const close = (page) => page.context().close();
const garage = { pb360_garage_v1: { vehicles: [{ id: "v", configId: "preview-config", makeName: "Toyota", modelName: "Land Cruiser", generationName: "J200", startYear: 2018, endYear: 2018, addedAt: "2026-12-01T00:00:00Z" }], activeId: "v" } };
const buyBox = (page) => page.getByRole("region", { name: "Price and delivery" });

async function toCheckout(slug, country) {
  const page = await visit(`/parts/${slug}/`, { storage: { pb360_shipping_country: undefined } });
  const select = page.locator("#shipping-destination select");
  const values = await select.locator("option").evaluateAll((all) => all.map((o) => [o.textContent, o.value]));
  await select.selectOption(values.find(([name]) => name.startsWith(country))[1]);
  await page.waitForTimeout(900);
  await buyBox(page).getByRole("button", { name: "Add to cart" }).click();
  await page.waitForTimeout(700);
  await page.goto(`${SITE}/cart/`);
  await page.getByRole("button", { name: "Checkout" }).last().click();
  await page.getByRole("textbox", { name: "Mobile number" }).fill("501234567");
  await page.getByRole("button", { name: "Text me a code" }).click();
  await page.getByLabel("Digit 1 of 6").click();
  await page.keyboard.type("123456", { delay: 40 });
  await page.getByLabel("Full name").waitFor();
  for (const [label, value] of [["Full name", "Preview Buyer"], ["City", "Sharjah"], ["Address", "Test street 1"]])
    await page.getByRole("textbox", { name: label }).first().fill(value);
  return page;
}

/** Journeys that only read, so they can run side by side. */
const reading = {
  "1 Land Cruiser brake pads: results, and no fit claimed without a vehicle": async () => {
    const page = await visit("/search/?q=land+cruiser+brake+pads");
    assert.ok((await page.locator("main li a[href*='/parts/']").count()) > 0, "no results");
    assert.doesNotMatch(await main(page), /Fits your|Fit confirmed/);
    await close(page);
  },
  "2 BMW 17118743664 is found with spaces and dashes": async () => {
    const found = [];
    for (const q of ["17118743664", "17 11 8 743 664", "17-11-8-743-664"]) {
      const page = await visit(`/search/?q=${encodeURIComponent(q)}`);
      found.push(await page.locator("main li a[href*='17118743664']").evaluateAll((links) => links.map((a) => a.pathname)));
      await close(page);
    }
    // A listing with the number only in its title is found by the plain
    // spelling alone; the search API does not match title text loosely.
    const [plain, spaces, dashes] = found;
    assert.ok(spaces.length > 0 && spaces.every((path) => plain.includes(path)), "with spaces");
    assert.deepEqual(dashes, spaces);
  },
  "3 MEYLE numbers are not called OE numbers": async () => {
    for (const number of ["0192030982", "1042030482"]) {
      const list = await visit(`/search/?q=${number}`);
      const href = await list.locator(`main li a[href*='${number}']`).first().getAttribute("href", { timeout: 4000 }).catch(() => null);
      await close(list);
      if (!href) { console.log(`     (MEYLE ${number} is not in the catalogue now)`); continue; }
      const page = await visit(href.replace("/buyer", ""));
      const text = await main(page);
      assert.match(text, new RegExp(number));
      assert.doesNotMatch(text, new RegExp(`(OEM|OE number)[^\\n]{0,12}\\n?${number}`));
      await close(page);
    }
  },
  "4 Delphi LP1305 is found and named": async () => {
    const page = await visit("/search/?q=LP1305");
    assert.match(await main(page), /Delphi/i);
    assert.match(await main(page), /LP1305/);
    await close(page);
  },
  "5 a sold Bentley headlight cannot be bought and offers a way on": async () => {
    const page = await visit("/parts/preview-sold/");
    assert.match(await main(page), /Sold out/);
    assert.equal(await page.getByRole("button", { name: /Add to cart|Buy now/ }).count(), 0);
    assert.ok(await page.getByRole("link", { name: "Find another one" }).count());
    assert.match(await page.locator("meta[name=robots]").getAttribute("content"), /noindex/);
    await close(page);
    const search = await visit("/search/?q=3W0419093L");
    assert.ok((await main(search)).length > 40);
    await close(search);
  },
  "6 switching sellers quickly leaves price, condition and cart on the last choice": async () => {
    const page = await visit("/parts/preview-two-offers/");
    const radios = page.getByRole("radio", { name: /AED/ });
    for (const n of [1, 0, 1, 0, 1]) await radios.nth(n).check();
    const chosen = (await radios.nth(1).evaluate((el) => el.closest("label").innerText)).match(/AED\s?([\d.]+)/)[1];
    await page.waitForTimeout(1200);
    assert.match(await buyBox(page).innerText(), new RegExp(`AED\\s?${chosen}`));
    await buyBox(page).getByRole("button", { name: "Add to cart" }).click();
    await page.waitForTimeout(700);
    await page.goto(`${SITE}/cart/`);
    await page.getByRole("button", { name: "Checkout" }).last().waitFor();
    assert.match(await main(page), new RegExp(`AED\\s?${chosen}`));
    await close(page);
  },
  "7 a cheap part with almost no data shows no junk": async () => {
    const page = await visit("/parts/preview-sparse/");
    const text = await main(page);
    assert.match(text, /AED\s?6\.50/);
    assert.doesNotMatch(text, /undefined|Unclassified|\bGeneral\b|\bnull\b|NaN|[0-9a-f]{8}-[0-9a-f]{4}-/);
    await close(page);
  },
  "8 fit: confirmed, wrong and no vehicle": async () => {
    const fits = await visit("/parts/preview-fits/", { storage: garage });
    await fits.getByText(/Fits your/).first().waitFor();
    await close(fits);
    const wrong = await visit("/parts/preview-does-not-fit/", { storage: garage });
    await wrong.getByText(/Doesn't fit your/).first().waitFor();
    assert.equal(await buyBox(wrong).getByRole("button", { name: "Add to cart" }).count(), 0);
    await close(wrong);
    const none = await visit("/parts/preview-fits/");
    assert.doesNotMatch(await main(none), /Fits your/);
    await close(none);
  },
  "sign in with a mobile number and a code, no password": async () => {
    const page = await visit("/login/?next=/account/");
    const text = await main(page);
    assert.match(text, /Mobile number/);
    assert.doesNotMatch(text, /Password/, "the code is the first way in");
    // Not a number: said plainly, and nothing is sent.
    await page.getByLabel("Mobile number").fill("12");
    await page.getByRole("button", { name: "Text me a code" }).click();
    await page.getByText(/valid mobile number/).waitFor();

    const number = `0501${String(Date.now()).slice(-6)}`;
    await page.getByLabel("Mobile number").fill(number);
    await page.getByRole("button", { name: "Text me a code" }).click();
    await page.getByLabel("Digit 1 of 6").waitFor();
    assert.doesNotMatch(await main(page), new RegExp(number), "the full number is not echoed back");

    // A wrong code keeps the buyer on the page; the right one signs them in.
    await page.getByLabel("Digit 1 of 6").click();
    await page.keyboard.type("000000", { delay: 40 });
    await page.getByText(/code is incorrect/).first().waitFor();
    await page.getByLabel("Digit 1 of 6").click();
    await page.keyboard.type("123456", { delay: 40 });
    await page.waitForURL(/\/account\/$/);
    await page.waitForTimeout(600);
    assert.match(await main(page), new RegExp(number.slice(-4)));
    assert.match(await page.evaluate(() => localStorage.getItem("pb360_access_token")), /^preview-token:/);

    // A password is still there for those who have one.
    await page.evaluate(() => localStorage.removeItem("pb360_access_token"));
    await page.goto(SITE + "/login/", { waitUntil: "load" });
    await page.getByRole("button", { name: "Sign in with email and password instead" }).click();
    assert.match(await main(page), /Password/);
    await close(page);
  },

  "tell me when one arrives: a guest is sent to sign in, a buyer keeps and removes an alert": async () => {
    const wanted = `zzq${Date.now()}`;
    const email = `alerts-${Date.now()}@example.test`;
    const api = (path, init) => fetch(`http://localhost:4010/api${path}`, { headers: { "content-type": "application/json" }, ...init }).then((r) => r.json());
    const { accessToken } = await api("/auth/register", { method: "POST", body: JSON.stringify({ name: "Alerts", email, password: "preview-pass-1" }) });

    // A search that finds nothing offers the alert; a guest is sent to sign in and back.
    const page = await visit(`/search/?q=${wanted}`, { width: 1280, height: 900 });
    const signIn = page.getByRole("link", { name: "Sign in to be told when one arrives" });
    await signIn.waitFor();
    assert.match(decodeURIComponent(await signIn.getAttribute("href")), new RegExp(`next=/search/\\?q=${wanted}`));

    await page.evaluate((token) => localStorage.setItem("pb360_access_token", token), accessToken);
    await page.reload({ waitUntil: "load" });
    await page.getByRole("button", { name: "Tell me when one arrives" }).click();
    await page.getByText(/We'll write to you when/).waitFor();
    assert.deepEqual((await state()).alerts[email].map((a) => a.query), [wanted]);

    // It is in the account, and can be removed there.
    await page.goto(SITE + "/account/alerts/", { waitUntil: "load" });
    await page.getByRole("link", { name: wanted }).waitFor();
    await page.getByRole("button", { name: new RegExp(`Remove the alert for ${wanted}`) }).click();
    await page.getByText(/You have no alerts/).waitFor();
    assert.equal((await state()).alerts[email].length, 0);
    await close(page);

    // A sold-out part offers the same.
    const sold = await visit("/parts/preview-sold/", { width: 1280, height: 900 });
    await sold.getByRole("link", { name: "Sign in to be told when one arrives" }).waitFor();
    await close(sold);
  },

  "orders are found with the mobile number they were placed with": async () => {
    const page = await visit("/account/purchases/");
    await page.getByRole("heading", { name: "Find your orders" }).waitFor();
    await page.getByLabel("Mobile number").fill(`0502${String(Date.now()).slice(-6)}`);
    await page.getByRole("button", { name: "Text me a code" }).click();
    await page.getByLabel("Digit 1 of 6").click();
    await page.keyboard.type("123456", { delay: 40 });
    // Signed in on the same page: the look-up goes, the account's orders load.
    await page.getByRole("heading", { name: "Find your orders" }).waitFor({ state: "detached" });
    assert.match(await page.evaluate(() => localStorage.getItem("pb360_access_token")), /^preview-token:/);
    await close(page);
  },

  "a past order offers to buy a part again, or to find another when it has sold": async () => {
    const line = (id, title, number, offerId) => ({
      id: `line-${id}`, quantity: 1,
      sellerOffer: { id: offerId, price: 32, currency: "AED", condition: "NEW", canonicalPart: { id: `00000000-0000-4000-8000-0000000000${id}`, slug: null, title, manufacturerPartNumber: number, oeNumbers: [], imageUrls: [] } },
    });
    const order = {
      id: "preview-old-order", orderNumber: "PB-PREVIEW-1", createdAt: "2026-11-01T10:00:00.000Z", status: "PAID", paymentStatus: "SUCCEEDED",
      totalAmount: 2132, currency: "AED", sellerOrders: [{ id: "so-1", subTotal: 2132, shippingTotal: 0 }],
      items: [line("04", "Preview fixture oil filter HU816X", "HU816X", "fixture-offer-fits"), line("06", "Preview fixture headlight", "PREVIEW-SOLD-1", "fixture-offer-sold")],
      shippingAddress: { name: "Preview", email: "", line1: "1 Street", city: "Dubai", country: "UAE" }, vehicle: null,
    };
    const page = await visit("/account/purchases/preview-old-order/", { width: 1280, height: 900, storage: { pb360_purchase_history_v1: [order] } });
    // In stock now: one press puts it in the cart.
    await page.getByRole("button", { name: "Buy again" }).click();
    await page.getByText(/Added to your cart/).waitFor();
    // Sold: the page sends the buyer to look for another unit by its number.
    const find = page.getByRole("link", { name: "Find this part again" });
    await find.waitFor();
    assert.match(decodeURIComponent(await find.getAttribute("href")), /q=PREVIEW-SOLD-1/);
    await close(page);
  },

  "trade desk: a company applies, a parts list becomes a quote, and the quote fills the cart": async () => {
    const email = `trade-${Date.now()}@example.test`;
    const api = (path, init) => fetch(`http://localhost:4010/api${path}`, { headers: { "content-type": "application/json" }, ...init }).then((r) => r.json());
    const { accessToken } = await api("/auth/register", { method: "POST", body: JSON.stringify({ name: "Trade", email, password: "preview-pass-1" }) });

    // The company gives its details once, and is told they are being checked.
    const page = await visit("/contact/", { width: 1280, height: 900 });
    await page.evaluate((token) => localStorage.setItem("pb360_access_token", token), accessToken);
    await page.goto(SITE + "/account/trade/", { waitUntil: "load" });
    await page.getByLabel("Company name").fill("Al Noor Garage LLC");
    await page.getByLabel(/Tax registration number/).fill("100123456700003");
    await page.getByRole("button", { name: "Apply for a trade account" }).click();
    await page.getByText(/Being checked/).waitFor();
    assert.equal((await state()).tradeAccounts[email].status, "PENDING");

    // A parts list sent while signed in is kept as a quote.
    await page.goto(SITE + "/support/parts-list/", { waitUntil: "load" });
    await page.getByLabel("Part 1, number or name").fill("HU816X");
    await page.getByLabel("Quantity of part 1").fill("2");
    await page.getByLabel("Part 2, number or name").fill("not a part we list 99zz");
    await page.getByLabel("Your reference (optional)").fill("Job 4411");
    // The account's email is filled in once the account has loaded.
    await page.waitForFunction((address) => document.querySelector('input[type="email"]')?.value === address, email);
    await page.getByRole("button", { name: /Send 2 parts/ }).click();
    await page.getByRole("link", { name: "Open the quote" }).click();
    await page.waitForURL(/\/account\/quotes\//);

    // The quote: what was typed, what is listed today, and one press to the cart.
    await page.getByRole("button", { name: "Add 1 to cart" }).waitFor();
    const text = await main(page);
    assert.match(text, /Job 4411/);
    assert.match(text, /2 × HU816X/);
    assert.match(text, /AED.64[.]00/, "two at AED 32");
    assert.match(text, /Not listed on the site/);
    assert.match(text, /1 of 2 in stock today/);
    await page.getByRole("button", { name: "Add 1 to cart" }).click();
    await page.getByText(/1 added to your cart/).waitFor();
    const quotes = (await state()).quotes[email];
    assert.equal(quotes.length, 1);
    assert.deepEqual(quotes[0].lines.map((line) => Boolean(line.canonicalPartId)), [true, false]);
    // The team's message names the quote.
    assert.ok((await state()).tickets.some((ticket) => String(ticket.subject).includes(quotes[0].number)));

    // It is listed in the account.
    await page.goto(SITE + "/account/quotes/", { waitUntil: "load" });
    await page.getByRole("link", { name: quotes[0].number }).waitFor();
    await close(page);
  },

  "an order prints as a document, with company details once the trade account is approved": async () => {
    const order = {
      id: "preview-doc-order", orderNumber: "PB-PREVIEW-2", createdAt: "2026-11-01T10:00:00.000Z", status: "PAID", paymentStatus: "SUCCEEDED",
      totalAmount: 32, currency: "AED", sellerOrders: [{ id: "so-1", subTotal: 32, shippingTotal: 0 }],
      items: [{ id: "line-1", quantity: 1, sellerOffer: { id: "fixture-offer-fits", price: 32, currency: "AED", condition: "NEW", canonicalPart: { id: "00000000-0000-4000-8000-000000000004", slug: null, title: "Preview fixture oil filter HU816X", manufacturerPartNumber: "HU816X", oeNumbers: [], imageUrls: [] } } }],
      shippingAddress: { name: "Preview", email: "", line1: "1 Street", city: "Dubai", country: "UAE" }, vehicle: null,
    };
    const page = await visit("/account/purchases/preview-doc-order/", { width: 1280, height: 900, storage: { pb360_purchase_history_v1: [order] } });
    await page.getByRole("heading", { name: "Order document" }).waitFor();
    const text = await main(page);
    assert.match(text, /Open a trade account/);
    assert.doesNotMatch(text, /tax invoice/i, "no tax invoice is claimed on screen");
    await page.getByRole("button", { name: "Print or save as PDF" }).waitFor();
    // On paper: the order and the seller's line, without the site's menus and buttons.
    await page.emulateMedia({ media: "print" });
    assert.equal(await page.getByRole("button", { name: "Print or save as PDF" }).isVisible(), false);
    assert.equal(await page.getByRole("navigation", { name: "Account" }).isVisible(), false);
    assert.equal(await page.getByText(/order summary, not a tax invoice/).isVisible(), true);
    assert.equal(await page.getByText("PB-PREVIEW-2").first().isVisible(), true);
    await close(page);
  },

  "an account carries saved parts and vehicles from one device to another": async () => {
    // Its own account, and no reset: other journeys run beside this one and share the gateway.
    const email = `sync-${Date.now()}@example.test`;
    const api = (path, init) => fetch(`http://localhost:4010/api${path}`, { headers: { "content-type": "application/json" }, ...init }).then((r) => r.json());
    const { accessToken } = await api("/auth/register", { method: "POST", body: JSON.stringify({ name: "Sync", email, password: "preview-pass-1" }) });
    const signIn = (page) => page.evaluate((token) => localStorage.setItem("pb360_access_token", token), accessToken);

    // First device: a guest with a vehicle saves a part, then signs in.
    const first = await visit("/parts/preview-fits/", { width: 1280, height: 900, storage: garage });
    await buyBox(first).getByRole("button", { name: "Save this part" }).click();
    await first.waitForTimeout(300);
    assert.equal((await state()).savedParts[email], undefined, "a guest's saved part stays on the device");
    await signIn(first);
    await first.reload({ waitUntil: "load" });
    await first.waitForTimeout(1500);
    const afterSignIn = await state();
    assert.equal(afterSignIn.savedParts[email].length, 1, "the saved part reached the account");
    assert.deepEqual(afterSignIn.garages[email].map((v) => v.vehicleConfigId), ["preview-config"], "the vehicle reached the account");
    // Signing in again sends nothing twice.
    await first.reload({ waitUntil: "load" });
    await first.waitForTimeout(1200);
    assert.equal((await state()).garages[email].length, 1);
    await close(first);

    // Second device: nothing on it, the same account.
    const second = await visit("/contact/", { width: 390 });
    await signIn(second);
    await second.goto(SITE + "/watchlist/", { waitUntil: "load" });
    await second.waitForTimeout(2000);
    const text = await main(second);
    assert.match(text, /on your account/);
    assert.doesNotMatch(text, /Nothing saved yet/);
    // Removing it here removes it from the account, and the first device does not put it back.
    await second.getByRole("button", { name: "Remove from saved parts" }).first().click();
    await second.waitForTimeout(500);
    assert.equal((await state()).savedParts[email].length, 0);
    await close(second);
  },

  "a saved vehicle, currency and part do not break the page as it starts": async () => {
    for (const path of ["/", "/parts/preview-fits/", "/search/?q=radiator", "/parts/bmw-radiator-17118743664-18j0xk/"]) {
      const page = await visit("/contact/", { storage: garage });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message.slice(0, 90)));
      await page.evaluate(() => {
        localStorage.setItem("pb360_display_currency", "USD");
        localStorage.setItem("pb360_currency_manual", "1");
      });
      await page.goto(SITE + path, { waitUntil: "load" });
      await page.waitForTimeout(1200);
      assert.deepEqual(errors, [], path);
      await close(page);
    }
  },
  "a photo that fails leaves a plain placeholder, not a broken picture": async () => {
    const page = await visit("/contact/");
    await page.route(/img-proxy|ebayimg/, (route) => route.abort());
    await page.goto(SITE + "/search/?q=radiator", { waitUntil: "load" });
    await page.waitForTimeout(1200);
    const broken = await page.evaluate(
      () => [...document.querySelectorAll("main img")].filter((img) => img.complete && img.currentSrc && img.naturalWidth === 0).length,
    );
    assert.equal(broken, 0);
    assert.ok((await page.getByText("No photo").count()) > 0);
    await close(page);
  },
  "without the light version, a photo shows the seller's own file": async () => {
    const page = await visit("/contact/");
    const pixel = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><rect width="40" height="30" fill="#075C60"/></svg>';
    await page.route(/img-proxy|ebayimg/, (route) => (route.request().url().endsWith(".webp")
      ? route.fulfill({ status: 404 })
      : route.fulfill({ contentType: "image/svg+xml", body: pixel })));
    for (const path of ["/search/?q=radiator", "/parts/bmw-radiator-17118743664-18j0xk/"]) {
      await page.goto(SITE + path, { waitUntil: "load" });
      await page.waitForTimeout(1200);
      const shown = await page.evaluate(() => [...document.querySelectorAll("main img")].filter((img) => img.naturalWidth > 0).map((img) => img.currentSrc));
      assert.ok(shown.length > 0, path);
      assert.ok(shown.every((src) => !src.endsWith(".webp")), path);
    }
    // The small photos wait for the main one; a failed first try must not strand them.
    assert.ok((await page.getByRole("group", { name: "Photos" }).locator("img").count()) > 1);
    await close(page);
  },
  "an outage is not shown as a missing page": async () => {
    for (const [path, status, words] of [
      ["/parts/preview-down/", 500, /didn.t load/],
      ["/parts/category/preview-down/", 500, /didn.t load/],
      ["/parts/no-such-part-here/", 404, /can.t find that page/],
      ["/parts/category/no-such-category/", 404, /can.t find that page/],
    ]) {
      const page = await visit("/contact/");
      const response = await page.goto(SITE + path, { waitUntil: "load" });
      assert.equal(response.status(), status, path);
      await page.getByRole("heading", { level: 1 }).filter({ hasText: words }).waitFor({ timeout: 5000 });
      await close(page);
    }
  },
  "9 the same returns promise everywhere": async () => {
    for (const path of ["/parts/preview-two-offers/", "/return-policy/", "/terms/", "/account/returns/"]) {
      const page = await visit(path);
      const text = await main(page);
      assert.match(text, /14[- ]days?|fourteen/i, path);
      assert.doesNotMatch(text, /30[- ]days?/i, path);
      await close(page);
    }
  },
  "phone: price and buying are on the first screen of a part, and never doubled": async () => {
    for (const [width, height] of [[320, 568], [390, 664]]) {
      const page = await visit("/parts/preview-two-offers/", { width, height });
      const bar = page.getByRole("region", { name: "Buy this part" });
      await bar.getByText(/AED\s?118/).waitFor();
      const button = await bar.getByRole("button", { name: "Add to cart" }).boundingBox();
      assert.ok(button.y + button.height <= height && button.height >= 44, `button on the first screen at ${width}`);
      await buyBox(page).getByRole("button", { name: "Buy now" }).scrollIntoViewIfNeeded();
      await page.waitForTimeout(500);
      assert.equal(await bar.isVisible(), false, "the bar steps aside for the full buttons");
      await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
      await page.waitForTimeout(500);
      assert.equal(await bar.isVisible(), true, "and comes back");
      await close(page);
    }
  },
  "phone: a swipe turns the photo, and the thumbnails follow": async () => {
    const page = await visit("/parts/preview-two-offers/");
    await page.getByRole("button", { name: "Enlarge photo" }).waitFor();
    await page.evaluate(() => { const track = document.querySelector("main .snap-x"); track.scrollTo({ left: track.clientWidth, behavior: "instant" }); });
    await page.getByRole("button", { name: "Photo 2 of 2", exact: true }).and(page.locator("[aria-current=true]")).waitFor();
    await page.getByRole("button", { name: "Photo 1 of 2", exact: true }).click();
    await page.waitForTimeout(400);
    assert.equal(await page.evaluate(() => document.querySelector("main .snap-x").scrollLeft), 0);
    await close(page);
  },
  "phone: one bar at the bottom of every page, with room under it": async () => {
    for (const [path, tabs] of [["/", 1], ["/search/?q=radiator", 1], ["/garage/", 1], ["/watchlist/", 1], ["/support/", 1], ["/luxury/", 1], ["/cart/", 1], ["/parts/preview-fits/", 0], ["/checkout/", 0]]) {
      const page = await visit(path, { width: 320, height: 568 });
      const nav = page.getByRole("navigation", { name: "Quick links" });
      assert.equal(await nav.count(), tabs, path);
      await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
      await page.waitForTimeout(400);
      const { bars, covered } = await page.evaluate(() => {
        const fixed = [...document.querySelectorAll("body *")].filter((el) => getComputedStyle(el).position === "fixed" && getComputedStyle(el).visibility === "visible" && el.getBoundingClientRect().height > 30 && el.getBoundingClientRect().bottom >= innerHeight - 1 && !el.matches("[aria-label=Notifications]"));
        const top = Math.min(innerHeight, ...fixed.map((el) => el.getBoundingClientRect().top));
        const last = [...document.querySelectorAll("footer a, footer p, footer button, footer ~ * button, footer ~ * a")].filter((el) => el.getBoundingClientRect().height && !fixed.some((bar) => bar.contains(el)));
        return { bars: fixed.length, covered: last.filter((el) => el.getBoundingClientRect().bottom > top + 1).map((el) => el.textContent.slice(0, 40)) };
      });
      assert.ok(bars <= 1, `${bars} bars on ${path}`);
      assert.deepEqual(covered, [], path);
      await close(page);
    }
  },
  "phone: the tabs work, and Browse opens the categories": async () => {
    const page = await visit("/", { width: 320, height: 568 });
    const nav = page.getByRole("navigation", { name: "Quick links" });
    for (const tab of await nav.locator("a, button").all()) {
      const box = await tab.boundingBox();
      assert.ok(box.width >= 44 && box.height >= 44, "tab size");
      assert.ok(await tab.evaluate((el) => el.lastElementChild.scrollWidth <= el.clientWidth), "label fits");
    }
    assert.match(await nav.getByRole("link", { name: /WhatsApp/ }).getAttribute("href"), /^https:\/\/wa\.me\/\d+$/);
    await nav.getByRole("button", { name: "Browse" }).click();
    const sheet = page.getByRole("dialog", { name: "Browse parts" });
    await sheet.getByRole("link", { name: /^Brakes/ }).click();
    await page.waitForURL(/brakes/i);
    await sheet.waitFor({ state: "hidden" });
    await page.getByRole("heading", { level: 1, name: /brake/i }).waitFor();
    await close(page);
  },
  "phone: search, filters and sorting stay on screen down the list": async () => {
    for (const path of ["/search/?q=radiator", "/parts/category/radiators/"]) {
      const page = await visit(path, { height: 664 });
      await page.evaluate(() => scrollTo({ top: 1800, behavior: "instant" }));
      await page.waitForTimeout(500);
      const top = async (locator) => (await locator.boundingBox()).y;
      const search = await top(page.locator("header [role=search]").locator("visible=true"));
      const filters = await top(page.getByRole("button", { name: /^Filters/ }));
      assert.ok(search >= 0 && search < 20, `search at ${search}`);
      assert.ok(filters > search + 40 && filters < 120, `filters at ${filters}`);
      // Nothing from the cards shows through the row.
      assert.ok(await page.getByRole("button", { name: /^Filters/ }).evaluate((el) => { const b = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)); }));
      await page.getByRole("button", { name: /^Filters/ }).click();
      await page.waitForTimeout(500);
      const apply = await page.getByRole("dialog", { name: "Filters" }).getByRole("button", { name: /^Show / }).boundingBox();
      assert.ok(apply.y > 664 / 2 && apply.y + apply.height <= 664, "apply button in thumb reach");
      await close(page);
    }
  },
  "phone: something focused by keyboard is not hidden behind a bar": async () => {
    for (const path of ["/search/?q=radiator", "/parts/preview-two-offers/", "/"]) {
      const page = await visit(path, { height: 664 });
      const hidden = [];
      await page.emulateMedia({ reducedMotion: "reduce" }); // jump, so the check reads the resting place
      for (let i = 0; i < 45; i += 1) {
        await page.keyboard.press("Tab");
        await page.waitForTimeout(60);
        const bad = await page.evaluate(() => {
          const el = document.activeElement;
          if (!el || el === document.body) return null;
          const b = el.getBoundingClientRect();
          const xs = [0.15, 0.5, 0.85].map((f) => b.x + b.width * f), ys = [0.2, 0.5, 0.8].map((f) => b.y + b.height * f);
          const seen = xs.some((x) => ys.some((y) => { const hit = document.elementFromPoint(x, y); return hit && (el.contains(hit) || hit.contains(el)); }));
          return seen ? null : `${el.tagName} ${(el.getAttribute("aria-label") ?? el.textContent).slice(0, 40)} @${Math.round(b.y)}`;
        });
        if (bad) hidden.push(bad);
      }
      assert.equal(hidden.join("; "), "", path);
      await close(page);
    }
  },
  "desktop: no phone bars, and the purchase bar waits for the buttons to scroll away": async () => {
    const page = await visit("/parts/preview-two-offers/", { width: 1440 });
    assert.equal(await page.getByRole("region", { name: "Buy this part" }).isVisible(), false);
    assert.equal(await page.getByRole("navigation", { name: "Quick links" }).count(), 0);
    await close(page);
    const home = await visit("/", { width: 1440 });
    assert.equal(await home.getByRole("navigation", { name: "Quick links" }).isVisible(), false);
    assert.ok(await home.getByRole("img", { name: /Back of a used headlamp/ }).evaluate((img) => img.naturalWidth > 100));
    await close(home);
    const phone = await visit("/");
    assert.equal(await phone.evaluate(() => performance.getEntriesByType("resource").filter((r) => /hero-headlight/.test(r.name)).length), 0, "a phone does not download the desktop photo");
    await close(phone);
  },
  "a listing that contradicts itself cannot be bought": async () => {
    const page = await visit("/parts/preview-conflict/");
    assert.match(await main(page), /both new and used/);
    assert.equal(await page.getByRole("button", { name: /Add to cart|Buy now/ }).count(), 0);
    await close(page);
  },
  "a failed search is counted, without a VIN": async () => {
    const page = await visit("/search/?q=WBAZZ9C50CF999999");
    const events = await page.evaluate(() => (window.dataLayer ?? []).filter((e) => e.event === "search_no_results"));
    assert.ok(events.length <= 1);
    assert.doesNotMatch(JSON.stringify(events), /WBAZZ9C50CF999999/);
    await close(page);
    const words = await visit("/search/?q=zzqqxxyy");
    assert.equal(await words.evaluate(() => (window.dataLayer ?? []).filter((e) => e.event === "search_no_results").length), 1);
    await close(words);
  },
  "makes and models: the makes page, a make that opens with its models and areas, a model": async () => {
    const makes = await visit("/vehicles/", { width: 1280, height: 900 });
    assert.match(await main(makes), /Parts by make and model/);
    assert.ok((await makes.locator("main a[href$='/vehicles/audi/']").count()) > 0, "Audi is listed");
    assert.ok((await makes.locator("main a[href*='/vehicles/audi/a']").count()) > 0, "Audi's models are listed");
    await close(makes);

    const audi = await visit("/vehicles/audi/", { width: 1280, height: 900 });
    const shelf = audi.locator("[data-marque-shelf]");
    const text = await shelf.innerText();
    assert.match(text, /Audi models/);
    assert.match(text, /Audi parts by area of the car/);
    assert.match(text, /All Audi parts/);
    assert.ok((await shelf.locator("a[href*='/vehicles/audi/a6']").count()) > 0, "the A6 is among the models");
    // The areas are parts of a car: the catch-all groups are never a way in.
    const areas = await shelf.locator("a[href*='categoryGroup=']").evaluateAll((links) => links.map((a) => new URL(a.href).searchParams.get("categoryGroup")));
    assert.ok(areas.length >= 3, "areas of the car");
    assert.ok(!areas.includes("Other") && !areas.includes("General"), areas.join(", "));
    // One page title, and the list below the shelf keeps its own heading.
    assert.equal(await audi.locator("main h1").count(), 1);
    await close(audi);

    // A filtered page starts with its list.
    const filtered = await visit("/vehicles/audi/?categoryGroup=Brakes", { width: 1280, height: 900 });
    assert.equal(await filtered.locator("[data-marque-shelf]").count(), 0);
    assert.ok((await filtered.locator("main li a[href*='/parts/']").count()) > 0, "filtered list");
    await close(filtered);

    const model = await visit("/vehicles/audi/a6/");
    assert.match(await model.locator("[data-marque-shelf]").innerText(), /Audi A6 parts by area of the car/);
    await close(model);
  },
  "a job list: choose the make and model, then new parts for each part of the job": async () => {
    const index = await visit("/kits/");
    assert.equal(await index.locator("main li a[href*='/kits/']").count(), 6);
    await close(index);

    const page = await visit("/kits/brake-service/", { storage: garage });
    assert.match(await main(page), /Choose your make/);
    assert.match(await main(page), /What this job uses/);
    // A saved vehicle is offered, not applied.
    await page.getByRole("link", { name: "Use my Toyota Land Cruiser" }).waitFor();
    await page.getByRole("link", { name: "BMW", exact: true }).click();
    await page.getByRole("heading", { name: "Choose your BMW model" }).waitFor();
    await page.getByRole("link", { name: /^X5\b/ }).first().click();
    await page.getByRole("heading", { level: 1, name: "Brake service for BMW X5" }).waitFor();
    const text = await main(page);
    assert.match(text, /Check each part number against your old part/);
    assert.doesNotMatch(text, /guarantee|kit price|Fits your/i);
    const pads = page.getByRole("region", { name: "Brake pads" });
    assert.ok((await pads.locator("li a[href*='/parts/']").count()) > 0, "brake pads in new stock");
    // A pad wear sensor is not offered as brake pads.
    assert.doesNotMatch(await pads.innerText(), /wear sensor/i);
    assert.equal(await page.locator("meta[name='robots'][content*='noindex']").count(), 1);
    await close(page);

    // A make or model the catalogue does not know is ignored.
    const unknown = await visit("/kits/brake-service/?make=Nothing&model=Nope");
    assert.match(await main(unknown), /Choose your make/);
    await close(unknown);
    const missing = await visit("/kits/engine-rebuild/");
    assert.match(await missing.locator("body").innerText(), /not found|can.t find|doesn.t exist/i);
    await close(missing);
  },
  "guides: the buying guides are listed, link to parts and job lists, and category pages point to them": async () => {
    const index = await visit("/blog/");
    const listed = await main(index);
    assert.match(listed, /How to check that a part fits your car/);
    assert.match(listed, /New, used or aftermarket/);
    await close(index);

    const guide = await visit("/blog/parts-for-a-job/");
    assert.equal(await guide.locator("main h1").innerText(), "Buying the parts for one job together");
    assert.ok((await guide.locator("main a[href*='/buyer/kits/brake-service']").count()) > 0, "links to the brake job list");
    await guide.locator("main a[href*='/buyer/kits/brake-service']").first().click();
    await guide.getByRole("heading", { level: 1, name: "Brake service" }).waitFor();
    await close(guide);

    const brakes = await visit("/parts/system/brakes/");
    assert.ok((await brakes.locator("main a[href*='/blog/left-right-front-rear']").count()) > 0, "the brakes page points to a guide");
    await close(brakes);
  },
  "chassis number: read on the device, names the make, and never enters an address": async () => {
    const vin = "JTMHX05J5E4056789";
    const page = await visit("/garage/", { width: 1280, height: 900 });
    const seen = [];
    page.on("request", (request) => seen.push(request.url() + (request.postData() ?? "")));
    const panel = page.locator("[data-chassis-lookup]");
    const field = panel.getByRole("textbox", { name: "Chassis number (VIN)" });
    const read = panel.getByRole("button", { name: "Read number" });

    await field.fill("JTMHX05J5E40567");
    await read.click();
    await panel.getByText("A chassis number has 17 characters. This one has 15.").waitFor();
    // A North American number with a wrong check character is a typing mistake.
    await field.fill("1M8GDM9A1KP042788");
    await read.click();
    await panel.getByText(/does not add up/).waitFor();

    // The letter O is read as zero, and the buyer is told.
    await field.fill("jtmhx05j5e4o56789");
    await read.click();
    await panel.getByText("This number belongs to a Toyota.").waitFor();
    const reading = await panel.locator("[data-chassis-reading]").innerText();
    assert.match(reading, /Built in Japan\. Model year by the number: 2014 or 1984\./);
    assert.match(reading, /read them as 1 and 0/);
    assert.match(reading, /does not tell us the model or the engine/);
    assert.doesNotMatch(reading, /identified|guaranteed|fits/i);

    // The picker starts from the make. The buyer chooses the rest.
    const chosen = (name) => page.getByRole("combobox", { name }).evaluate((select) => select.selectedOptions[0]?.textContent ?? "");
    await page.waitForFunction(() => [...document.querySelectorAll("select")].some((select) => select.selectedOptions[0]?.textContent === "Toyota"));
    assert.equal(await chosen("Make"), "Toyota");
    for (const name of ["Model", "Year", "Engine or trim"]) {
      const select = page.getByRole("combobox", { name });
      await page.waitForFunction((label) => {
        const node = [...document.querySelectorAll("label")].find((one) => one.textContent?.trim().startsWith(label))?.control;
        return node && !node.disabled && node.options.length > 1;
      }, name);
      if (!(await select.inputValue())) await select.selectOption({ index: 1 });
    }
    await page.getByRole("button", { name: "Save vehicle only" }).click();
    await page.getByText("VIN ends in").waitFor();
    assert.match(await main(page), /VIN ends in\s*056789/);
    const kept = await page.evaluate(() => JSON.parse(localStorage.getItem("pb360_garage_v1")).vehicles[0].vin);
    assert.equal(kept, vin);
    assert.ok(seen.every((sent) => !sent.toUpperCase().includes(vin)), "the chassis number was sent over the network");
    await close(page);

    // Typed in the search field: carried to the garage in the tab's storage, not the address.
    const home = await visit("/", { width: 1280, height: 900 });
    const box = home.getByRole("combobox", { name: "Search by part name or number" }).first();
    await box.fill(vin);
    await box.press("Enter");
    await home.getByText("That looks like a VIN").waitFor();
    await home.locator("[data-vin-to-garage]").click();
    await home.waitForURL(/\/garage\/$/);
    assert.doesNotMatch(home.url(), /JTMHX/i);
    await home.locator("[data-chassis-lookup]").getByText("This number belongs to a Toyota.").waitFor();
    await close(home);
  },
  "arabic: the switch turns the site right-to-left, Arabic part words find parts, and English comes back": async () => {
    const page = await visit("/", { width: 1280, height: 900 });
    assert.equal(await page.locator("html").getAttribute("dir"), "ltr");
    assert.equal(await page.locator("main h1").innerText(), "Find new and used car parts");
    if ((await page.locator("[data-language-switch]").count()) === 0) {
      // A build with Arabic switched off: no switch, and the cookie alone changes nothing.
      await page.context().addCookies([{ name: "pb_lang", value: "ar", url: "http://localhost:3000" }]);
      await page.reload({ waitUntil: "load" });
      assert.equal(await page.locator("html").getAttribute("lang"), "en");
      assert.equal(await page.locator("html").getAttribute("dir"), "ltr");
      assert.equal(await page.locator("main h1").innerText(), "Find new and used car parts");
      await close(page);
      return;
    }
    await page.locator("footer [data-language-switch='ar']").click();
    await page.waitForFunction(() => document.documentElement.dir === "rtl");
    assert.equal(await page.locator("html").getAttribute("lang"), "ar");
    assert.match(await page.locator("main h1").innerText(), /قطع غيار/);
    assert.match(await page.locator("header").innerText(), /السلة/);
    // No message shows its placeholder, and nothing sticks out sideways.
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    assert.doesNotMatch(await page.locator("body").innerText(), /\{\w+\}/);
    assert.ok(await fits(), "the Arabic home page is wider than the window");

    // Part titles are English, so Arabic part words are read into English.
    const box = page.getByRole("combobox").first();
    await box.fill("رديتر تويوتا");
    await box.press("Enter");
    await page.waitForURL(/\/search\/\?q=radiator\+Toyota/);
    await page.locator("main li a[href*='/parts/']").first().waitFor();
    assert.equal(await page.locator("html").getAttribute("dir"), "rtl");
    assert.doesNotMatch(await main(page), /\{\w+\}/);
    assert.ok(await fits(), "the Arabic results page is wider than the window");

    // A part page: the name stays as the catalogue has it, the buying words are Arabic.
    await page.goto(`${SITE}/parts/preview-two-offers/`);
    await page.getByRole("button", { name: "أضف إلى السلة" }).first().waitFor();
    assert.doesNotMatch(await main(page), /\{\w+\}/);
    assert.doesNotMatch(await main(page), /مضمون/, "no guarantee of fit in Arabic either");
    assert.ok(await fits(), "the Arabic part page is wider than the window");

    await page.locator("footer [data-language-switch='en']").click();
    await page.waitForFunction(() => document.documentElement.dir === "ltr");
    await page.getByRole("button", { name: "Add to cart" }).first().waitFor();
    await close(page);

    // On a phone: the tab bar, the cart, the garage and checkout's first step.
    const phone = await visit("/");
    await phone.context().addCookies([{ name: "pb_lang", value: "ar", url: "http://localhost:3000" }]);
    for (const path of ["/", "/garage/", "/cart/", "/search/?q=brake+pads", "/parts/preview-two-offers/", "/account/trade/", "/support/"]) {
      await phone.goto(SITE + path, { waitUntil: "load" });
      await phone.waitForTimeout(600);
      assert.equal(await phone.locator("html").getAttribute("dir"), "rtl", path);
      assert.doesNotMatch(await phone.locator("body").innerText(), /\{\w+\}/, `a placeholder shows on ${path}`);
      assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${path} is wider than the phone`);
    }
    // Pages that exist in English only say so, and keep their text left-to-right.
    for (const path of ["/terms/", "/return-policy/", "/blog/how-to-check-a-part-fits/", "/luxury/"]) {
      await phone.goto(SITE + path, { waitUntil: "load" });
      await phone.locator("[data-english-only]").waitFor();
      assert.equal(await phone.locator("[data-english-only] + div").getAttribute("dir"), "ltr", path);
    }
    await close(phone);
  },
  "install: the manifest, icons, offline page and worker are served, and the footer says how to install": async () => {
    const origin = "http://localhost:3000";
    const manifest = await fetch(`${SITE}/manifest.webmanifest`).then((response) => response.json());
    assert.equal(manifest.start_url, "/buyer/");
    assert.equal(manifest.scope, "/buyer/");
    assert.equal(manifest.display, "standalone");
    assert.ok(manifest.icons.some((icon) => icon.sizes === "512x512" && icon.purpose === "maskable"));
    for (const icon of manifest.icons) {
      const response = await fetch(origin + icon.src);
      assert.equal(response.status, 200, icon.src);
      assert.equal(response.headers.get("content-type"), "image/png");
    }
    const worker = await fetch(`${SITE}/sw.js`);
    assert.equal(worker.status, 200);
    assert.match(worker.headers.get("content-type") ?? "", /javascript/);

    const page = await visit("/");
    assert.equal(await page.locator("link[rel=manifest]").getAttribute("href"), "/buyer/manifest.webmanifest");
    await page.waitForFunction(() => navigator.serviceWorker.getRegistration("/buyer/").then((one) => Boolean(one?.active)));
    // The buyer asks for the app; the page never opens a prompt by itself.
    assert.equal(await page.getByRole("dialog").count(), 0);
    await page.locator("footer [data-install-app]").click();
    await page.getByRole("dialog", { name: "Install PartsBazar360" }).waitFor();
    assert.match(await page.getByRole("dialog").innerText(), /home screen/i);
    await page.keyboard.press("Escape");

    // Offline: a page that says so, never an old price.
    await page.reload({ waitUntil: "load" });
    await page.context().setOffline(true);
    await page.goto(`${SITE}/search/?q=radiator`, { waitUntil: "load" }).catch(() => null);
    assert.match(await page.locator("body").innerText(), /You are offline/);
    await page.context().setOffline(false);
    await close(page);
  },
};

/** Journeys that change the gateway's scenario, one after the other. */
const changing = {
  "10 the last used unit sells during checkout: no payment, clear reason": async () => {
    const page = await toCheckout("preview-last-unit", "U");
    await post("scenario", { soldOfferIds: ["fixture-offer-last"] });
    await page.getByRole("button", { name: "Check my order" }).click();
    await page.getByText(/has just sold/).first().waitFor();
    assert.equal((await state()).orders.length, 0);
    await close(page);
  },
  "11 cash on delivery: UAE only, and only when switched on": async () => {
    const cash = (page) => page.getByRole("radio", { name: /Cash on delivery/ }).count();
    const uae = await toCheckout("preview-two-offers", "U");
    assert.equal(await cash(uae), 1);
    await close(uae);
    const oman = await toCheckout("preview-two-offers", "Oman");
    assert.equal(await cash(oman), 0);
    await close(oman);
    await post("scenario", { codEnabled: false });
    const off = await toCheckout("preview-two-offers", "U");
    assert.equal(await cash(off), 0);
    await close(off);
  },
  "phone: the order button stays at the bottom while the order is checked": async () => {
    const page = await toCheckout("preview-two-offers", "U");
    assert.equal(await page.getByLabel(/Postal code/).count(), 0, "no postal code for the UAE");
    await page.getByRole("radio", { name: /Cash on delivery/ }).check();
    await page.getByRole("button", { name: "Check my order" }).click();
    await page.getByText("Step 2 of 2").waitFor();
    await page.waitForTimeout(1200);
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    await page.waitForTimeout(400);
    const button = await page.getByRole("button", { name: /^(Order now|Pay)/ }).boundingBox();
    assert.ok(button.y > 422 && button.y + button.height <= 844, `order button at ${button.y}`);
    await close(page);
  },
  "12 workshop list on a phone: every row kept, a failure loses nothing, one request": async () => {
    const page = await visit("/support/parts-list/");
    const lines = "17118743664 x2\nLP1305, 4\nunknown clip thing";
    await page.getByLabel("Part 1, number or name").evaluate((el, text) => {
      const data = new DataTransfer();
      data.setData("text", text);
      el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    }, lines);
    await page.getByLabel("Quantity of part 2").waitFor();
    assert.equal(await page.getByLabel("Quantity of part 2").inputValue(), "4");
    await page.getByLabel("Email").fill("buyer@example.test");
    await post("scenario", { supportFails: true });
    await page.getByRole("button", { name: "Send 3 parts" }).click();
    await page.locator("main [role=alert]").first().waitFor();
    assert.equal(await page.getByLabel("Part 3, number or name").inputValue(), "unknown clip thing");
    await post("scenario", { supportFails: false });
    await page.getByRole("button", { name: "Send 3 parts" }).dblclick();
    await page.waitForTimeout(1500);
    const { tickets } = await state();
    assert.equal(tickets.length, 1, "one request");
    assert.match(JSON.stringify(tickets[0]), /unknown clip thing \| quantity 1 \| not matched/);
    await close(page);
  },
};

let failed = 0;
async function run(name, check) {
  if (only && !name.startsWith(only)) return;
  try {
    await check();
    console.log(`ok   ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL ${name}\n     ${String(error.message).split("\n").slice(0, 4).join("\n     ")}`);
  }
}
await post("reset");
const queue = Object.entries(reading);
await Promise.all([0, 1, 2].map(async () => { while (queue.length) await run(...queue.shift()); }));
for (const [name, check] of Object.entries(changing)) {
  await post("reset");
  await run(name, check);
}
await post("reset");
await browser.close();
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
