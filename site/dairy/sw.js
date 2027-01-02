/* Offline shell. Network first, so updates reach people on their next load; the saved copy is
   used only without a connection. API answers are never kept here (dairy.js keeps the last ones). */
const CACHE = "fg-dairy-v3";
const SHELL = ["/dairy/", "/assets/gate.js", "/dairy/dairy.js", "/dairy/manifest.webmanifest", "/log/logview.js", "/assets/fg.css", "/assets/khetlabs.css", "/assets/theme.js", "/assets/i18n.js", "/assets/icons.js", "/assets/logo-wide.png", "/assets/app-icon-192.png", "/favicon.png", "/vendor/leaflet/leaflet.js", "/vendor/leaflet/leaflet.css"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("fg-dairy-") && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || u.pathname.startsWith("/api/")) return;
  const key = e.request.mode === "navigate" ? "/dairy/" : e.request;          // one copy of the page, whatever ?code= it was opened with
  e.respondWith(fetch(e.request).then(r => { if (r.ok && !r.redirected) { const c = r.clone(); e.waitUntil(caches.open(CACHE).then(x => x.put(key, c))); } return r; })
    .catch(() => caches.open(CACHE).then(c => c.match(key, { ignoreSearch: true })).then(r => r || Response.error())));
});
