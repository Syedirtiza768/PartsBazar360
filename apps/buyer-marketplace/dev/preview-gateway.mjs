/**
 * Preview gateway: DEVELOPMENT ONLY. Never deployed, never imported by the app.
 *
 * Lets the storefront run on one computer against the real, live catalogue
 * without being able to change anything there:
 *
 *   - catalogue reads (search, parts, vehicles, taxonomy, fitment, policy) are
 *     forwarded to the deployed site, GET only;
 *   - cart, checkout, SMS code, payment, sign-in and support are answered here,
 *     from memory. No order, message, code or payment leaves this process.
 *
 * Orders, codes and payments made here are marked "PREVIEW" so a screenshot
 * cannot be mistaken for a real one.
 *
 * Run:  npm run preview:gateway --workspace=buyer-marketplace
 *
 * Scenarios for tests: POST /__preview/scenario with any of the keys in
 * `DEFAULTS` below, and POST /__preview/reset to start again.
 */
/* eslint-disable turbo/no-undeclared-env-vars -- a local tool, never part of a build */
import { Buffer } from "node:buffer";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { FIXTURE_PARTS, fixtureById, fixtureBySlug } from "./preview-fixtures.mjs";

const PORT = Number(process.env.PREVIEW_GATEWAY_PORT || 4010);
const UPSTREAM = (process.env.PREVIEW_UPSTREAM || "https://partsbazar360.com").replace(/\/$/, "");
/** The only code the pretend SMS accepts. Nothing is ever texted. */
const PREVIEW_CODE = "123456";

const DEFAULTS = {
  codEnabled: true,
  codMaxAed: 1500,
  /** Offer ids that sell out before checkout. */
  soldOfferIds: [],
  /** { offerId: newPrice } applied when the cart is next read. */
  priceOverrides: {},
  /** Extra delay on catalogue reads, in ms. */
  slowMs: 0,
  /** Path prefixes that answer 503, for example "/search/parts". */
  failPaths: [],
  /** Line fitment answer at validation. */
  fitmentStatus: null,
  otpExpired: false,
  supportFails: false,
  /** Every second listing in a result loses its photos, as if none could be shown. */
  stripPhotos: false,
  /** Every second listing in a result leads with a photo of its donor car. */
  donorCarCovers: false,
};
let scenario = structuredClone(DEFAULTS);

/** Forwarded to the deployed site. Reads that neither create nor change anything. */
const READABLE = [
  /^\/search\/(parts|facets|suggest)(\/|$)/,
  /^\/vehicles(\/|$)/,
  /^\/seo(\/|$)/,
  /^\/fitment(\/|$)/,
  /^\/policy(\/|$)/,
];

const carts = new Map(); // sessionId -> cart
const checkouts = new Map(); // checkoutSessionId -> session
const orders = new Map(); // orderId -> order
const users = new Map(); // email -> user
const tickets = [];
const garages = new Map(); // account email -> saved vehicles
const savedParts = new Map(); // account email -> [{ partId, savedAt }]
const alerts = new Map(); // account email -> [{ id, query, createdAt, lastNotifiedAt }]
const tradeAccounts = new Map(); // account email -> trade account
const quotes = new Map(); // account email -> [quote]
/** Requests received per route, so tests can prove "exactly one order". */
const log = [];

/* ── Which part an offer belongs to ──────────────────────────────────────
   The API has no "read one offer" route, so remember every offer that passed
   through in a catalogue read. Kept in a temp file because Next caches those
   reads on disk and would not ask for them again after a restart. */
const OFFER_FILE = join(tmpdir(), "pb360-preview-offers.json");
const offers = new Map(
  existsSync(OFFER_FILE) ? JSON.parse(readFileSync(OFFER_FILE, "utf8")) : [],
);
let offerTimer;
function rememberPart(part) {
  for (const offer of part?.offers ?? []) {
    offers.set(offer.id, {
      offer,
      part: {
        id: part.id,
        slug: part.slug,
        title: part.title,
        brand: part.brand,
        imageUrls: part.imageUrls,
        partSource: part.partSource,
        partType: part.partType,
        oeNumbers: part.oeNumbers,
        manufacturerPartNumber: part.manufacturerPartNumber,
      },
    });
  }
  clearTimeout(offerTimer);
  offerTimer = setTimeout(() => {
    try {
      writeFileSync(OFFER_FILE, JSON.stringify([...offers].slice(-4000)));
    } catch {
      /* the map in memory is enough */
    }
  }, 500);
}
for (const part of FIXTURE_PARTS) rememberPart(part);

/* ── helpers ───────────────────────────────────────────────────────────── */
const now = () => new Date().toISOString();
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function send(res, status, body, headers = {}) {
  const json = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-preview": "1",
    ...headers,
  });
  res.end(json);
}
const fail = (res, status, message) => send(res, status, { statusCode: status, message });

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return {};
  }
}

function buyerOrigin(req) {
  if (process.env.PREVIEW_BUYER_ORIGIN) return process.env.PREVIEW_BUYER_ORIGIN;
  const from = req.headers.origin || req.headers.referer;
  try {
    return new URL(from).origin;
  } catch {
    return "http://localhost:3000";
  }
}

/* ── cart ──────────────────────────────────────────────────────────────── */
function cartById(id) {
  for (const cart of carts.values()) if (cart.id === id) return cart;
  return null;
}

function buyerCart(cart) {
  // Same rule as the API: one shipment per seller, numbered, seller not named.
  const sellers = [
    ...new Set(cart.items.map((i) => offers.get(i.offerId)?.offer.__seller ?? "live")),
  ].sort();
  return {
    id: cart.id,
    status: "ACTIVE",
    createdAt: cart.createdAt,
    updatedAt: now(),
    items: cart.items.flatMap((item) => {
      const known = offers.get(item.offerId);
      if (!known) return [];
      const { offer, part } = known;
      const seller = offer.__seller ?? "live";
      return [
        {
          id: item.id,
          quantity: item.quantity,
          intendedVehicleConfigId: item.vehicleConfigId ?? null,
          purchaseIntent: "BUY_NOW",
          sellerOffer: {
            id: offer.id,
            price: scenario.priceOverrides[offer.id] ?? offer.price,
            currency: offer.currency,
            condition: offer.condition,
            partSource: offer.partSource,
            partType: offer.partType,
            qualityTier: offer.qualityTier,
            shipmentLabel: `Shipment ${sellers.indexOf(seller) + 1}`,
            canonicalPart: part,
          },
        },
      ];
    }),
  };
}

const AED_RATE = { AED: 1, USD: 3.6725, SAR: 0.9793, OMR: 9.5517, KWD: 11.93, QAR: 1.0089, BHD: 9.7414, EUR: 3.98, GBP: 4.62 };
const toAed = (amount, currency = "AED") => amount * (AED_RATE[currency] ?? 1);
const fromAed = (amount, currency = "AED") =>
  Math.round((amount / (AED_RATE[currency] ?? 1)) * 100) / 100;

async function quoteShipping(cart, country, currency) {
  const view = buyerCart(cart);
  const bySeller = new Map();
  for (const line of view.items) {
    const label = line.sellerOffer.shipmentLabel;
    const list = bySeller.get(label) ?? [];
    list.push(line);
    bySeller.set(label, list);
  }
  const sellerQuotes = await Promise.all(
    [...bySeller].map(async ([label, lines], index) => {
      let quote = null;
      const partId = lines[0].sellerOffer.canonicalPart.id;
      const fixture = fixtureById(partId);
      if (fixture) {
        quote = fixture.__shipping;
      } else {
        try {
          const r = await fetch(
            `${UPSTREAM}/api/search/parts/${partId}/shipping-quote?country=${encodeURIComponent(country)}`,
            { signal: AbortSignal.timeout(12_000) },
          );
          if (r.ok) quote = await r.json();
        } catch {
          /* reported as unavailable below */
        }
      }
      return {
        shipmentNumber: index + 1,
        shipmentLabel: label,
        amount: quote?.amount == null ? 0 : fromAed(toAed(quote.amount, quote.currency), currency),
        available: Boolean(quote?.available),
        availabilityReason: quote?.available ? null : (quote?.availabilityReason ?? "DESTINATION_UNSUPPORTED"),
        matchedCountry: true,
        serviceType: quote?.serviceType,
        leadTime: quote?.leadTime ?? null,
        requiresFreightQuote: Boolean(quote?.requiresFreightQuote),
        estimated: Boolean(quote?.estimated),
      };
    }),
  );
  const available = sellerQuotes.length > 0 && sellerQuotes.every((q) => q.available);
  const items = view.items.reduce(
    (sum, line) => sum + toAed(line.sellerOffer.price * line.quantity, line.sellerOffer.currency),
    0,
  );
  const shippingTotal = available ? sellerQuotes.reduce((sum, q) => sum + q.amount, 0) : null;
  return {
    currency,
    settlementCurrency: "AED",
    destinationCountry: country,
    available,
    shippingTotal: shippingTotal == null ? null : Math.round(shippingTotal * 100) / 100,
    totalAmount:
      shippingTotal == null ? null : Math.round((fromAed(items, currency) + shippingTotal) * 100) / 100,
    sellerQuotes,
  };
}

const isUae = (country) => /emirates|^uae$|^ae$/i.test(String(country).trim());

/* ── routes answered here ──────────────────────────────────────────────── */
async function answerLocally(req, res, path, url) {
  const method = req.method;
  const body = method === "GET" ? {} : await readBody(req);
  let m;

  // Cart
  if (method === "GET" && path === "/cart") {
    const sessionId = url.searchParams.get("sessionId") || "preview";
    if (!carts.has(sessionId)) {
      carts.set(sessionId, { id: randomUUID(), sessionId, createdAt: now(), items: [] });
    }
    return send(res, 200, buyerCart(carts.get(sessionId)));
  }
  if ((m = path.match(/^\/cart\/([^/]+)\/items$/)) && method === "POST") {
    const cart = cartById(m[1]);
    if (!cart) return fail(res, 404, "Cart not found");
    const known = offers.get(body.offerId);
    if (!known) return fail(res, 404, "This offer is no longer available.");
    if (scenario.soldOfferIds.includes(body.offerId))
      return fail(res, 400, "This part has just been sold. It was not added to your cart.");
    const quantity = Math.max(1, Number(body.quantity) || 1);
    const same = cart.items.find(
      (i) => i.offerId === body.offerId && (i.vehicleConfigId ?? null) === (body.vehicleConfigId ?? null),
    );
    const stock = known.offer.__stock ?? 5;
    if ((same?.quantity ?? 0) + quantity > stock)
      return fail(res, 400, `Only ${stock} available. The quantity was not changed.`);
    if (same) same.quantity += quantity;
    else
      cart.items.push({
        id: randomUUID(),
        offerId: body.offerId,
        quantity,
        vehicleConfigId: body.vehicleConfigId ?? null,
      });
    return send(res, 201, buyerCart(cart));
  }
  if ((m = path.match(/^\/cart\/([^/]+)\/items\/([^/]+)(\/vehicle)?$/))) {
    const cart = cartById(m[1]);
    const line = cart?.items.find((i) => i.id === m[2]);
    if (!cart || !line) return fail(res, 404, "This item is no longer in your cart.");
    if (method === "DELETE") cart.items = cart.items.filter((i) => i !== line);
    else if (m[3]) line.vehicleConfigId = body.vehicleConfigId ?? null;
    else {
      const stock = offers.get(line.offerId)?.offer.__stock ?? 5;
      if (Number(body.quantity) > stock) return fail(res, 400, `Only ${stock} available.`);
      line.quantity = Math.max(1, Number(body.quantity) || 1);
    }
    return send(res, 200, buyerCart(cart));
  }

  // Checkout
  if (path === "/checkout/payment-options") {
    return send(res, 200, {
      cashOnDelivery: {
        enabled: scenario.codEnabled,
        maxOrderAed: scenario.codMaxAed,
        currency: "AED",
        countries: ["AE"],
      },
    });
  }
  if (path === "/checkout/events") return send(res, 201, { ok: true });
  if ((m = path.match(/^\/checkout\/sessions\/([^/]+)\/(draft|phone\/send|phone\/verify|account)$/))) {
    const session = checkouts.get(m[1]);
    if (!session) return fail(res, 404, "This checkout has expired. Open your cart and start again.");
    if (m[2] === "draft") {
      session.draft = body.draft;
      return send(res, 200, { ok: true });
    }
    const masked = (phone) => `${String(phone).slice(0, 4)} ••• ${String(phone).slice(-3)}`;
    if (m[2] === "phone/send") {
      session.phone = body.phone;
      session.sentAt = Date.now();
      return send(res, 201, {
        sent: true,
        maskedPhone: masked(body.phone),
        expiresInSeconds: 600,
        resendAfterSeconds: 45,
      });
    }
    if (m[2] === "phone/verify") {
      if (scenario.otpExpired) return fail(res, 400, "This code has expired. Send a new one.");
      if (body.code !== PREVIEW_CODE)
        return fail(res, 400, "That code is not right. Check the message and try again.");
      session.token = `preview-${randomUUID()}`;
      return send(res, 201, {
        verified: true,
        checkoutToken: session.token,
        tokenExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        maskedPhone: masked(session.phone),
        accountExists: false,
      });
    }
    const user = previewUser("Preview buyer", "preview@example.test");
    return send(res, 201, { user, accessToken: `preview-token:${user.email}` });
  }
  // No consent, no advertising: the preview never talks to an ad account.
  if (path === "/advertising/consent") return send(res, 200, { enabled: false, granted: false, config: { meta: null, tiktok: null } });
  if (method === "GET" && path === "/checkout/orders") {
    if (!req.headers.authorization) return fail(res, 401, "Unauthorized");
    return send(res, 200, [...orders.values()].map((o) => ({ ...o, checkoutSessionId: undefined })));
  }
  if ((m = path.match(/^\/checkout\/orders\/([^/]+)$/)) && method === "GET") {
    const order = orders.get(decodeURIComponent(m[1]));
    if (!order) return fail(res, 400, "Order not found");
    const session = checkouts.get(req.headers["x-checkout-session"]);
    const allowed =
      req.headers.authorization ||
      (session && session.id === order.checkoutSessionId && session.token === req.headers["x-checkout-token"]);
    if (!allowed) return fail(res, 401, "Order access denied");
    const view = { ...order, checkoutSessionId: undefined };
    const confirmed = order.status === "PAID" || order.paymentIntent.provider === "cod";
    return send(res, 200, {
      ...view,
      ecommerce: confirmed
        ? {
            transaction_id: order.orderNumber,
            value: order.totalAmount,
            currency: order.currency,
            shipping: order.sellerOrders.reduce((s, x) => s + x.shippingTotal, 0),
            items: order.sellerOrders.flatMap((s) =>
              s.items.map((i) => ({
                item_id: i.sellerOffer.canonicalPart.id,
                item_name: i.sellerOffer.canonicalPart.title,
                price: i.unitPrice,
                quantity: i.quantity,
              })),
            ),
          }
        : null,
    });
  }
  if ((m = path.match(/^\/checkout\/([^/]+)(\/(session|coupon|shipping-quote|validate))?$/)) && method === "POST") {
    const cart = cartById(m[1]);
    if (!cart) return fail(res, 404, "Cart not found");
    const action = m[3];
    if (action === "session") {
      const id = randomUUID();
      checkouts.set(id, { id, cartId: cart.id, draft: body.draft });
      return send(res, 201, { checkoutSessionId: id, otpRequired: true });
    }
    if (action === "shipping-quote")
      return send(res, 201, await quoteShipping(cart, body.country ?? "", body.currency || "AED"));
    if (action === "coupon") {
      if (body.code !== "PREVIEW10") return fail(res, 400, "This coupon code is invalid or expired.");
      const subtotal = buyerCart(cart).items.reduce(
        (sum, l) => sum + fromAed(toAed(l.sellerOffer.price * l.quantity, l.sellerOffer.currency), body.currency),
        0,
      );
      const discountAmount = Math.round(subtotal * 10) / 100;
      return send(res, 201, {
        code: body.code,
        discountPercent: 10,
        currency: body.currency,
        subtotal,
        discountAmount,
        discountedSubtotal: Math.round((subtotal - discountAmount) * 100) / 100,
      });
    }
    if (action === "validate") {
      const country = body.shippingAddress?.country ?? "";
      const quote = await quoteShipping(cart, country, body.chargeCurrency || "AED");
      const lines = cart.items.map((item) => {
        const sold = scenario.soldOfferIds.includes(item.offerId);
        const fitmentStatus =
          scenario.fitmentStatus ?? (item.vehicleConfigId ? "UNVERIFIED" : "NO_VEHICLE");
        return {
          cartItemId: item.id,
          quantity: item.quantity,
          intendedVehicleConfigId: item.vehicleConfigId,
          fitmentStatus,
          requiresAcknowledgment: fitmentStatus !== "CONFIRMED",
          shippingStatus: quote.requiresFreightQuote ? "REQUIRES_QUOTE" : quote.available ? "AVAILABLE" : "BLOCKED",
          shippingReason: null,
          // The codes checkout.service.ts sends, in its order.
          blockingReason: fitmentStatus === "CONFLICT"
            ? "FITMENT_CONFLICT"
            : sold
              ? "INSUFFICIENT_STOCK"
              : quote.requiresFreightQuote
                ? "REQUIRES_QUOTE"
                : quote.available ? null : "BLOCKED",
        };
      });
      const blocking = lines.filter((l) => l.blockingReason).map((l) => l.cartItemId);
      return send(res, 201, {
        validationId: randomUUID(),
        fingerprint: `preview-${lines.map((l) => l.cartItemId + l.quantity).join("-")}`,
        policyVersion: "preview",
        expiresAt: new Date(Date.now() + 900_000).toISOString(),
        canPay: blocking.length === 0 && quote.available,
        destinationCountry: country,
        shippingAvailable: quote.available,
        lines,
        requiredAcknowledgmentCartItemIds: lines
          .filter((l) => l.requiresAcknowledgment && !l.blockingReason)
          .map((l) => l.cartItemId),
        blockingLineIds: blocking,
      });
    }
    return placeOrder(req, res, cart, body);
  }

  // Accounts
  if ((path === "/auth/login" || path === "/auth/login/phone") && method === "POST") {
    const user = users.get(body.email ?? body.phone);
    if (!user || user.password !== body.password)
      return fail(res, 401, "That email and password do not match.");
    return send(res, 201, { user: user.view, accessToken: `preview-token:${user.view.email}` });
  }
  // Sign in by mobile number: nothing is texted, the code is always PREVIEW_CODE.
  if (path === "/auth/phone/request" && method === "POST") {
    const phone = String(body.phone ?? "").replace(/[^\d+]/g, "");
    if (phone.replace(/\D/g, "").length < 7) return fail(res, 400, "Enter a valid mobile number");
    return send(res, 201, { sent: true, challengeId: `preview-challenge:${phone}`, maskedPhone: `${phone.slice(0, 4)} *** ${phone.slice(-4)}`, expiresInSeconds: 300, resendAfterSeconds: 45 });
  }
  if (path === "/auth/phone/verify" && method === "POST") {
    const phone = String(body.challengeId ?? "").split("preview-challenge:")[1];
    if (!phone) return fail(res, 400, "Request a new code");
    if (body.code !== PREVIEW_CODE) return fail(res, 400, "That code is incorrect. Try again.");
    const view = users.get(phone)?.view ?? previewUser(null, phone);
    view.email = null;
    view.phone = phone;
    return send(res, 201, { user: view, accessToken: `preview-token:${phone}` });
  }
  if (path === "/auth/register" && method === "POST") {
    if (users.has(body.email)) return fail(res, 409, "An account with this email already exists.");
    const view = previewUser(body.name, body.email, body.password);
    return send(res, 201, { user: view, accessToken: `preview-token:${view.email}` });
  }
  if (path === "/auth/me") {
    const email = String(req.headers.authorization || "").split("preview-token:")[1];
    const user = users.get(email);
    return user ? send(res, 200, { user: user.view }) : fail(res, 401, "Unauthorized");
  }
  // Trade desk: company details and quotes. Kept here, per account.
  if (path.startsWith("/trade/")) {
    const email = String(req.headers.authorization || "").split("preview-token:")[1];
    if (!users.has(email)) return fail(res, 401, "Unauthorized");
    if (path === "/trade/account") {
      if (method === "POST") {
        const companyName = String(body.companyName ?? "").trim();
        if (companyName.length < 2) return fail(res, 400, "Enter the company name");
        tradeAccounts.set(email, { id: tradeAccounts.get(email)?.id ?? randomUUID(), status: "PENDING", reviewNote: null, tradeLicenceNo: null, taxNumber: null, contactName: null, city: null, country: null, ...tradeAccounts.get(email), ...Object.fromEntries(Object.entries(body).map(([key, value]) => [key, String(value ?? "").trim() || null])), companyName });
      }
      return send(res, 200, { account: tradeAccounts.get(email) ?? null });
    }
    const mine = quotes.get(email) ?? quotes.set(email, []).get(email);
    const id = path.split("/")[3];
    if (path === "/trade/quotes" && method === "POST") {
      const lines = (Array.isArray(body.lines) ? body.lines : []).filter((line) => String(line?.text ?? "").trim());
      if (!lines.length) return fail(res, 400, "Add at least one part");
      // The same match the API makes: the first search result, here among the fixtures.
      const find = (text) => FIXTURE_PARTS.find((part) => [part.manufacturerPartNumber, part.title].some((value) => value && String(value).toLowerCase().includes(text.toLowerCase())));
      const quote = {
        id: randomUUID(), number: `Q-PREVIEW-${String(mine.length + 1).padStart(3, "0")}`, createdAt: new Date().toISOString(),
        reference: body.reference?.trim() || null, vehicle: body.vehicle?.trim() || null, country: body.country || null, note: body.note?.trim() || null,
        lines: lines.map((line, position) => {
          const part = find(String(line.text).trim());
          const offer = part?.offers.find((entry) => entry.inStock !== false);
          return { id: randomUUID(), position, text: String(line.text).trim(), quantity: Number(line.quantity) || 1, canonicalPartId: part?.id ?? null, matchedTitle: part?.title ?? null, unitPrice: offer?.price ?? null, currency: offer?.currency ?? null };
        }),
      };
      mine.unshift(quote);
      return send(res, 201, quote);
    }
    if (path === "/trade/quotes") return send(res, 200, mine.map(({ lines, ...quote }) => ({ ...quote, lineCount: lines.length, matchedCount: lines.filter((line) => line.canonicalPartId).length })));
    const at = mine.findIndex((quote) => quote.id === id);
    if (at < 0) return fail(res, 404, "Quote not found");
    if (method === "DELETE") { mine.splice(at, 1); return send(res, 200, { removed: true }); }
    return send(res, 200, mine[at]);
  }

  // "Tell me when one arrives". Kept here; nothing is ever sent.
  if (path === "/alerts" || path.startsWith("/alerts/")) {
    const email = String(req.headers.authorization || "").split("preview-token:")[1];
    if (!users.has(email)) return fail(res, 401, "Unauthorized");
    const mine = alerts.get(email) ?? alerts.set(email, []).get(email);
    if (method === "POST") {
      const query = String(body.query ?? "").replace(/\s+/g, " ").trim();
      if (query.length < 3 || query.length > 120) return fail(res, 400, "Describe the part in 3 to 120 characters: its number, or its name and the car.");
      let alert = mine.find((entry) => entry.query.toLowerCase() === query.toLowerCase());
      if (!alert) mine.unshift(alert = { id: randomUUID(), query, createdAt: new Date().toISOString(), lastNotifiedAt: null });
      return send(res, 201, alert);
    }
    if (method === "DELETE") {
      const at = mine.findIndex((entry) => entry.id === path.split("/")[2]);
      if (at < 0) return fail(res, 404, "Alert not found");
      mine.splice(at, 1);
    }
    return send(res, 200, mine);
  }

  // What an account remembers: vehicles and saved parts. Kept here, per account.
  if (path === "/garage" || path.startsWith("/garage/") || path === "/saved-parts" || path.startsWith("/saved-parts/")) {
    const email = String(req.headers.authorization || "").split("preview-token:")[1];
    if (!users.has(email)) return fail(res, 401, "Unauthorized");
    const id = decodeURIComponent(path.split("/")[2] ?? "");
    if (path.startsWith("/garage")) {
      const mine = garages.get(email) ?? garages.set(email, []).get(email);
      if (method === "GET") return send(res, 200, mine);
      if (method === "POST") {
        let row = mine.find((entry) => entry.vehicleConfigId === body.vehicleConfigId);
        if (!row) mine.unshift(row = { id: randomUUID(), vehicleConfigId: body.vehicleConfigId, nickname: null, createdAt: new Date().toISOString() });
        if (body.nickname) row.nickname = body.nickname;
        return send(res, 201, row);
      }
      const at = mine.findIndex((entry) => entry.id === id);
      if (at < 0) return fail(res, 404, "Not in your garage.");
      if (method === "PATCH") { mine[at].nickname = body.nickname || null; return send(res, 200, mine[at]); }
      if (method === "DELETE") return send(res, 200, mine.splice(at, 1)[0]);
    } else {
      const mine = savedParts.get(email) ?? savedParts.set(email, []).get(email);
      const add = (partId) => { if (!mine.some((entry) => entry.partId === partId)) mine.unshift({ partId, savedAt: new Date().toISOString() }); };
      if (method === "POST" && id === "merge") (Array.isArray(body.partIds) ? body.partIds : []).forEach(add);
      else if (method === "PUT") add(id);
      else if (method === "DELETE") { const at = mine.findIndex((entry) => entry.partId === id); if (at >= 0) mine.splice(at, 1); }
      else if (method !== "GET") return fail(res, 405, "Not allowed.");
      return send(res, 200, mine);
    }
  }
  if (path === "/auth/forgot-password" || path === "/auth/reset-password")
    return send(res, 201, { ok: true, message: "PREVIEW: no message was sent." });
  if (path === "/auth/verify-email")
    return url.searchParams.get("token") ? send(res, 200, { ok: true }) : fail(res, 400, "This link has expired.");

  // Support
  if (path === "/support/tickets" && method === "POST") {
    if (scenario.supportFails) return fail(res, 503, "The support desk cannot be reached.");
    if (!body.customerEmail || !body.message) return fail(res, 400, "Email and message are required.");
    const ticket = { id: `PREVIEW-${1000 + tickets.length}`, status: "OPEN", priority: "NORMAL", ...body };
    tickets.push(ticket);
    return send(res, 201, { id: ticket.id, status: ticket.status, priority: ticket.priority });
  }

  // Background enrichment starts paid work on the live site; do nothing here.
  if (path === "/search/enrichment/prewarm") return send(res, 201, { queued: 0 });

  return fail(res, 501, `The preview does not answer ${method} ${path}.`);
}

function previewUser(name = "Preview buyer", email = "preview@example.test", password = "") {
  const view = { id: randomUUID(), email, phone: null, name, role: "BUYER", memberships: [] };
  users.set(email, { view, password });
  return view;
}

async function placeOrder(req, res, cart, body) {
  const session = checkouts.get(req.headers["x-checkout-session"]);
  if (!session || !session.token || session.token !== req.headers["x-checkout-token"])
    return fail(res, 401, "Verify your phone before placing the order.");
  const key = req.headers["idempotency-key"];
  const respond = (order, retried) => {
    const origin = buyerOrigin(req);
    const common = `orderId=${order.id}&displayOrderNumber=${order.orderNumber}&checkoutSessionId=${session.id}`;
    const provider = order.paymentIntent.provider;
    const checkoutUrl =
      provider === "cod"
        ? `${origin}/buyer/checkout/success/?${common}&provider=cod`
        : `http://localhost:${PORT}/__preview/pay?order=${order.id}&back=${encodeURIComponent(origin)}&s=${session.id}`;
    return send(res, 201, {
      order,
      paymentIntent: order.paymentIntent,
      checkoutUrl,
      paymentProvider: provider,
      chargeCurrency: order.currency,
      retried,
    });
  };
  // Same key, same order: a double tap or a retry never makes a second one.
  const previous = [...orders.values()].find((o) => o.__key === key);
  if (previous) return respond(previous, true);

  if (cart.items.some((i) => scenario.soldOfferIds.includes(i.offerId)))
    return fail(res, 409, "A part in your cart has just been sold. Remove it to continue; everything else is still here.");
  const provider = body.paymentProvider;
  const country = body.shippingAddress?.country ?? "";
  if (provider === "cod" && (!scenario.codEnabled || !isUae(country)))
    return fail(res, 400, "Cash on delivery is not available for this order.");

  const currency = provider === "cod" ? "AED" : body.chargeCurrency || "AED";
  const quote = await quoteShipping(cart, country, currency);
  if (!quote.available) return fail(res, 400, "We cannot deliver this order to that address yet.");
  const view = buyerCart(cart);
  const order = {
    id: randomUUID(),
    orderNumber: `PREVIEW-${String(orders.size + 1).padStart(4, "0")}`,
    createdAt: now(),
    updatedAt: now(),
    status: "PENDING_PAYMENT",
    totalAmount: quote.totalAmount,
    currency,
    shippingAddress: { ...body.shippingAddress, name: body.name },
    sellerOrders: quote.sellerQuotes.map((q, index) => {
      const lines = view.items.filter((i) => i.sellerOffer.shipmentLabel === q.shipmentLabel);
      const items = lines.map((line) => ({
        id: line.id,
        quantity: line.quantity,
        unitPrice: fromAed(toAed(line.sellerOffer.price, line.sellerOffer.currency), currency),
        sellerOffer: {
          ...line.sellerOffer,
          price: fromAed(toAed(line.sellerOffer.price, line.sellerOffer.currency), currency),
          currency,
        },
      }));
      return {
        id: `shipment-${index + 1}`,
        shipmentLabel: q.shipmentLabel,
        subTotal: Math.round(items.reduce((s, i) => s + i.unitPrice * i.quantity, 0) * 100) / 100,
        shippingTotal: q.amount,
        status: "PROCESSING",
        trackingNumber: null,
        carrier: null,
        trackingUrl: null,
        items,
      };
    }),
    paymentIntent: { status: "PENDING", provider, amount: quote.totalAmount, currency },
    checkoutSessionId: session.id,
    __key: key,
  };
  orders.set(order.id, order);
  cart.items = [];
  carts.delete(cart.sessionId);
  return respond(order, false);
}

/** Stand-in for the hosted card page. It takes no card details. */
function hostedPaymentPage(res, url) {
  const order = orders.get(url.searchParams.get("order"));
  if (!order) return fail(res, 404, "Unknown preview order");
  const go = (result) =>
    `/__preview/pay/${result}?order=${order.id}&back=${encodeURIComponent(url.searchParams.get("back"))}&s=${url.searchParams.get("s")}`;
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(`<!doctype html><meta name="viewport" content="width=device-width"><title>Preview payment</title>
<body style="font:16px system-ui;max-width:26rem;margin:3rem auto;padding:0 1rem;color:#182126">
<p style="background:#fff4d6;padding:.6rem .8rem">Preview only. No card is asked for and no money moves.</p>
<h1 style="font-size:1.4rem">Pay ${order.currency} ${order.totalAmount.toFixed(2)}</h1><p>Order ${order.orderNumber}</p>
<p><a id="paid" href="${go("paid")}">Payment succeeds</a></p>
<p><a id="pending" href="${go("pending")}">Return before the payment is confirmed</a></p>
<p><a id="failed" href="${go("failed")}">Payment is declined</a></p>
<p><a id="cancel" href="${go("cancel")}">Cancel and go back</a></p></body>`);
}

/* ── server ────────────────────────────────────────────────────────────── */
createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  try {
    // A pretend outage: any address holding this word gets no answer.
    if (/preview-down/.test(req.url)) return void res.writeHead(503).end();
    if (url.pathname.startsWith("/__preview/")) {
      const action = url.pathname.slice("/__preview/".length);
      if (action === "pay") return hostedPaymentPage(res, url);
      if (action.startsWith("pay/")) {
        const result = action.slice(4);
        const order = orders.get(url.searchParams.get("order"));
        const back = url.searchParams.get("back");
        if (result === "paid") {
          order.status = "PAID";
          order.paymentIntent.status = "SUCCEEDED";
        }
        if (result === "failed") order.status = "PAYMENT_FAILED";
        const common = `orderId=${order.id}&displayOrderNumber=${order.orderNumber}`;
        const target =
          result === "cancel"
            ? `${back}/buyer/checkout/cancel/?${common}&provider=stripe`
            : `${back}/buyer/checkout/success/?${common}&checkoutSessionId=${url.searchParams.get("s")}`;
        res.writeHead(302, { location: target });
        return res.end();
      }
      if (action === "scenario" && req.method === "POST") {
        scenario = { ...scenario, ...(await readBody(req)) };
        return send(res, 200, scenario);
      }
      if (action === "reset" && req.method === "POST") {
        scenario = structuredClone(DEFAULTS);
        for (const store of [carts, checkouts, orders, users, garages, savedParts, alerts, tradeAccounts, quotes]) store.clear();
        tickets.length = 0;
        log.length = 0;
        return send(res, 200, { ok: true });
      }
      return send(res, 200, { scenario, orders: [...orders.values()], tickets, garages: Object.fromEntries(garages), savedParts: Object.fromEntries(savedParts), alerts: Object.fromEntries(alerts), tradeAccounts: Object.fromEntries(tradeAccounts), quotes: Object.fromEntries(quotes), log: log.slice(-300) });
    }

    const path = url.pathname.replace(/^\/api/, "").replace(/\/$/, "") || "/";
    log.push(`${req.method} ${path}`);
    if (log.length > 2000) log.splice(0, 1000);
    if (scenario.failPaths.some((prefix) => path.startsWith(prefix)))
      return fail(res, 503, "PREVIEW: this service is switched off for a test.");

    const isRead = req.method === "GET" || req.method === "HEAD";
    if (!(isRead && READABLE.some((pattern) => pattern.test(path))))
      return await answerLocally(req, res, path, url);

    if (scenario.slowMs) await wait(scenario.slowMs);

    // Marked development fixtures, reachable only through this gateway.
    let m;
    if ((m = path.match(/^\/seo\/resolve\/([^/]+)$/))) {
      const part = fixtureBySlug(m[1]) ?? fixtureById(m[1]);
      if (part) return send(res, 200, { id: part.id, slug: part.slug });
    }
    if ((m = path.match(/^\/search\/parts\/([^/]+)(\/shipping-quote|\/enrichment)?$/))) {
      const part = fixtureById(m[1]);
      if (part) {
        if (m[2] === "/shipping-quote")
          return send(res, 200, { ...part.__shipping, destinationCountry: url.searchParams.get("country") });
        // As the API does: a sold-out part is only returned to a caller that asks for it.
        const sold = part.offers.every((offer) => offer.inStock === false);
        if (!m[2] && sold && url.searchParams.get("soldOut") !== "1") return fail(res, 404, "no active offers");
        return send(res, 200, part);
      }
    }
    if (path === "/fitment/check") {
      const part = fixtureById(url.searchParams.get("partId"));
      if (part) return send(res, 200, { status: part.__fitment ?? "NOT_VERIFIED" });
    }

    const upstream = await fetch(`${UPSTREAM}/api${path}${url.search}`, {
      headers: { accept: req.headers.accept || "application/json" },
      signal: AbortSignal.timeout(25_000),
      redirect: "manual",
    });
    const type = upstream.headers.get("content-type") || "";
    const body = Buffer.from(await upstream.arrayBuffer());
    if (type.includes("json") && path.startsWith("/search/parts")) {
      try {
        const data = JSON.parse(body.toString("utf8"));
        for (const part of data.items ?? [data]) rememberPart(part);
        if (scenario.donorCarCovers && data.items) {
          data.items = data.items.map((part, i) => (i % 2 ? { ...part, coverIsDonorCar: true } : part));
          return send(res, 200, data);
        }
        if (scenario.stripPhotos && data.items) {
          data.items = data.items.map((part, i) => (i % 2 ? { ...part, imageUrls: [] } : part));
          return send(res, 200, data);
        }
      } catch {
        /* pass the body through untouched */
      }
    }
    res.writeHead(upstream.status, { "content-type": type, "x-preview": "live-read" });
    return res.end(body);
  } catch (error) {
    if (!res.headersSent) fail(res, 502, `PREVIEW: ${error.message}`);
    else res.end();
  }
}).listen(PORT, () => {
  console.log(`Preview gateway on http://localhost:${PORT}
  live catalogue reads: ${UPSTREAM}
  cart, checkout, SMS, payment, sign-in, support: answered here, nothing leaves this computer
  SMS code: ${PREVIEW_CODE}`);
});
