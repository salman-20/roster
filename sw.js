/* Shift Roster app helper.
   - Pages and the roster file: always try the internet first, so everyone sees
     the newest roster straight away. If there is no internet, show the last copy.
   - Icons, fonts and the Excel reader: kept on the phone so the app opens fast.
   - Sending requests (Google) and saving the roster (GitHub) are never touched.
   - Notifications: shows the message the server sends, even when the app is closed,
     and updates the number on the app icon. Tapping it opens the requests page. */
const CACHE = "roster-app-v15";
const CORE = ["./", "index.html", "swap.html", "roster.xlsx", "app/manifest.json", "app/icon-192.png", "app/icon-512.png", "app/icon-180.png", "app/badge-96.png"];
const STATIC_HOSTS = ["cdnjs.cloudflare.com", "fonts.googleapis.com", "fonts.gstatic.com", "www.gstatic.com"];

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
  // On a weak signal, don't keep the person waiting: after 2.5 seconds show the saved copy,
  // and let the download finish in the background so the next open is fresh.
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const net = fetch(req).then(r => { if (r.ok) c.put(key, r.clone()); return r; });
    net.catch(() => {});
    const saved = () => c.match(key, { ignoreSearch: true });
    const slow = new Promise(res => setTimeout(res, 2500, "slow"));
    try {
      const first = await Promise.race([net, slow]);
      if (first !== "slow") return first;
      const hit = await saved(); if (hit) return hit;
      return await net;
    } catch (err) {
      return (await saved()) ||
             (req.mode === "navigate" ? await c.match("index.html") : undefined) ||
             new Response("You are offline.", { status: 503, headers: { "Content-Type": "text/plain" } });
    }
  })());
});

// ----- notifications (sent by the Apps Script through Firebase) -----
self.addEventListener("push", e => {
  let d = {};
  try { const j = e.data ? e.data.json() : {}; d = j.data || j.notification || j; } catch (err) { d = { body: e.data ? e.data.text() : "" }; }
  const n = parseInt(d.badge, 10) || 0;
  const jobs = [self.registration.showNotification(d.title || "FRM Roster", {
    body: d.body || "",
    icon: "app/icon-192.png",          // the app icon
    badge: "app/badge-96.png",         // the small white mark in the Android status bar
    tag: d.tag || "frm-roster", renotify: true,
    timestamp: parseInt(d.time, 10) || Date.now(),
    vibrate: [70, 40, 70],
    dir: "auto",
    actions: [{ action: "open", title: "Open request" }],
    data: { url: d.url || "swap.html" }
  })];
  if (self.navigator && "setAppBadge" in self.navigator) jobs.push((n ? self.navigator.setAppBadge(n) : self.navigator.clearAppBadge()).catch(() => {}));
  e.waitUntil(Promise.all(jobs));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "swap.html", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    for (const c of list) { if (c.url.indexOf(self.registration.scope) === 0 && "focus" in c) { return c.focus().then(w => (w && w.navigate) ? w.navigate(url) : w); } }
    return self.clients.openWindow(url);
  }));
});
