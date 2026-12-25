/*
 * The installed app's service worker. It does one thing: when a page cannot be
 * fetched because the device is offline, it shows a page that says so.
 *
 * It stores no part, price, stock or account page. Those always come from the
 * shop, because a stored price or "in stock" could be wrong by the time it is
 * read. Requests that are not page loads are not touched at all.
 */
const CACHE = "pb360-offline-v1";
const OFFLINE_PAGE = "/buyer/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll([OFFLINE_PAGE, "/buyer/icons/icon-192.png"]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(
    fetch(event.request).catch(async () => (await caches.match(OFFLINE_PAGE)) ?? Response.error()),
  );
});
