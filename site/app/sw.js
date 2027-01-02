/* Offline shell. Network first, so an update reaches people on their next load; the saved copy is
   used only without a connection. API answers are never kept here (app.js keeps the last ones per account). */
const CACHE = "fg-app-v4";
const SHELL = ["/app/", "/assets/gate.js", "/app/app.js", "/app/app.css", "/app/ble.js", "/app/chart.js", "/app/art.js", "/app/manifest.webmanifest",
  "/app/sim/", "/app/sim/sim.js", "/app/sim/risk.js",
  "/assets/fg.css", "/assets/fg-theme.css", "/assets/theme.js", "/assets/i18n.js", "/assets/icons.js", "/assets/story.js", "/assets/logo-wide.png", "/favicon.png",
  "/vendor/leaflet/leaflet.js", "/vendor/leaflet/leaflet.css"];
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys()
  .then(ks => Promise.all(ks.filter(k => k.startsWith("fg-app-") && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || /^\/(api|media|firmware)\//.test(u.pathname)) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.status === 200 && !r.redirected) { const c = r.clone(); e.waitUntil(caches.open(CACHE).then(x => x.put(u.pathname, c))); }
    return r;
  }).catch(async () => await caches.match(u.pathname) || (e.request.mode === "navigate" ? caches.match("/app/") : Response.error())));
});
