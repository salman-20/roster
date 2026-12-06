/* Shift Roster app helper.
   - Pages and the roster file: always try the internet first, so everyone sees
     the newest roster straight away. If there is no internet, show the last copy.
   - Icons, fonts and the Excel reader: kept on the phone so the app opens fast.
   - Sending requests (Google) and saving the roster (GitHub) are never touched. */
const CACHE = "roster-app-v5";
const CORE = ["./", "index.html", "swap.html", "roster.xlsx", "app/manifest.json", "app/icon-192.png", "app/icon-512.png", "app/icon-180.png"];
const STATIC_HOSTS = ["cdnjs.cloudflare.com", "fonts.googleapis.com", "fonts.gstatic.com"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(CORE.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // fonts and libraries: use the saved copy, refresh it in the background
  if (STATIC_HOSTS.includes(url.hostname)) {
    e.respondWith(caches.open(CACHE).then(async c => {
      const hit = await c.match(req);
      const net = fetch(req).then(r => { if (r.ok || r.type === "opaque") c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }));
    return;
  }
  if (url.origin !== self.location.origin) return;   // Google, GitHub API, WhatsApp: leave alone

  // our own pages, roster and icons: internet first, saved copy when offline
  const key = url.pathname.endsWith(".xlsx") ? new Request(url.origin + url.pathname) : req;
  e.respondWith(
    fetch(req).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(key, copy)); }
      return r;
    }).catch(async () => {
      const c = await caches.open(CACHE);
      return (await c.match(key, { ignoreSearch: true })) ||
             (req.mode === "navigate" ? await c.match("index.html") : undefined) ||
             new Response("You are offline.", { status: 503, headers: { "Content-Type": "text/plain" } });
    })
  );
});
