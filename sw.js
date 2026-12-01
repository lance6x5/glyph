/* Glyph · © 2026 Silverlight DevTech. All rights reserved. */
// Service worker: the app works offline after the first visit. Every path is
// relative to the worker's own folder, so it works at a site root or under
// a sub-path (like GitHub Pages' /glyph/).
// - App files: precached on install, served network-first so a running
//   server always wins, with the cache as the offline fallback.
// - Only same-origin GET requests are handled. Nothing is ever sent anywhere.
/* eslint-env serviceworker */

// Bump when the app's files change.
const VERSION = "0.1.0";
const SHELL = `glyph-shell-${VERSION}`;

// PRECACHE-START (tests/unit/sw.test.js checks this matches the files on disk)
const PRECACHE = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "icons/icon.svg",
  "src/ui/styles.css",
  "src/app/main.js",
  "src/app/scan.js",
  "src/qr/encoder.js",
  "src/qr/payloads.js",
  "src/qr/render.js",
];
// PRECACHE-END

const scopeUrl = new URL(self.registration.scope);
const shellUrls = new Set(PRECACHE.map((p) => new URL(p, scopeUrl).href));

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL).then((c) => c.addAll(PRECACHE.map((p) => new Request(new URL(p, scopeUrl), { cache: "reload" })))).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("glyph-") && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== scopeUrl.origin || !url.href.startsWith(scopeUrl.href)) return;
  const clean = new URL(url.pathname, url.origin).href; // ignore ?query
  if (req.mode === "navigate" || shellUrls.has(clean)) {
    event.respondWith(networkFirst(req, req.mode === "navigate" && !shellUrls.has(clean) ? new URL("index.html", scopeUrl).href : clean));
  }
});

/** @param {Request} req @param {string} key Cache key (URL without query). */
async function networkFirst(req, key) {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(key, res.clone());
    return res;
  } catch {
    const hit = (await cache.match(key)) ?? (await cache.match(new URL("./", scopeUrl).href));
    if (hit) return hit;
    throw new Error(`Offline and not cached: ${key}`);
  }
}
