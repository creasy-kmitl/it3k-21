// Keeps /map opening without a connection, or on one too weak to finish. It
// answers only for that page, the site's built files and the basemap; every
// other request goes to the network as if this were not here.
// src/lib/offline-map.ts registers it and says which files the map needs.
const CACHE = "it3k-map";
const PAGE = new URL("/map", self.location.origin).href;
const BASEMAP = "https://tiles.basemaps.cartocdn.com/";
const STYLES = "https://basemaps.cartocdn.com/gl/";
/** How long the network gets before the kept copy is used. */
const PATIENCE_MS = 4000;

const isAsset = (url) => url.startsWith(`${self.location.origin}/assets/`);
/** Names that change with their content, so a kept copy never goes stale. */
const isFixed = (url) => isAsset(url) || url.startsWith(`${BASEMAP}v/`);
const isMapFile = (url) => isFixed(url) || url.startsWith(BASEMAP) || url.startsWith(STYLES);

const kept = async (url) => (await caches.open(CACHE)).match(url, { ignoreVary: true });

async function cacheFirst(request) {
  return (await kept(request.url)) ?? fetch(request);
}

async function networkFirst(request, url) {
  const copy = await kept(url);
  if (!copy) return fetch(request);
  const late = new Promise((done) => setTimeout(done, PATIENCE_MS, copy));
  return Promise.race([fetch(request), late]).catch(() => copy);
}

/** Replaces what is kept with the page as it is now and `urls`, or leaves it all when one fails. */
async function keep(urls) {
  const cache = await caches.open(CACHE);
  // Signed out, so nobody's own page is left on a shared device.
  const page = await fetch(PAGE, { credentials: "omit" });
  if (!page.ok) return;
  const html = await page.clone().text();
  const linked = [...html.matchAll(/\/assets\/[\w.~-]+/g)].map(
    ([path]) => new URL(path, PAGE).href,
  );
  const wanted = new Set([...urls, ...linked].filter(isMapFile));
  await Promise.all(
    [...wanted].map(async (url) => {
      if (isFixed(url) && (await kept(url))) return;
      const file = await fetch(url);
      if (!file.ok) throw new Error(`${file.status} ${url}`);
      await cache.put(url, file);
    }),
  );
  await cache.put(PAGE, page);
  for (const { url } of await cache.keys()) {
    if (url !== PAGE && !wanted.has(url)) await cache.delete(url, { ignoreVary: true });
  }
}

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("message", (event) => {
  // A failure leaves the last good copy; the next visit tries again.
  if (event.data?.type === "keep") event.waitUntil(keep(event.data.urls).catch(() => {}));
});
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const { origin, pathname } = new URL(request.url);
  if (request.mode === "navigate") {
    if (origin === self.location.origin && pathname === "/map") {
      event.respondWith(networkFirst(request, PAGE));
    }
  } else if (isFixed(request.url)) event.respondWith(cacheFirst(request));
  else if (isMapFile(request.url)) event.respondWith(networkFirst(request, request.url));
});
