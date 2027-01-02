/* MV Connect service worker: shows phone/desktop alerts and opens the right screen. */

/*
 * Speed: the app's code files (/_next/static, they never change once built) are kept
 * on the phone, so the app opens fast. The four main screens are always fetched fresh;
 * only when the network is very slow or gone is the last copy shown. Saved screens are
 * cleared at sign-in / sign-out, so the next person on a shared phone never sees them.
 */
const STATIC_CACHE = "taskhub-static-v1";
const PAGE_CACHE = "taskhub-pages-v1";
const MAIN_PAGES = ["/", "/tasks", "/messages", "/me"];
const NETWORK_WAIT_MS = 4000;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("taskhub-") && k !== STATIC_CACHE && k !== PAGE_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  ),
);

self.addEventListener("message", (event) => {
  if (event.data === "clear-pages") event.waitUntil(caches.delete(PAGE_CACHE));
});

const OFFLINE_HTML =
  '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<title>MV Connect</title><body style="font-family:system-ui;padding:2rem;text-align:center;color:#1f2633">' +
  "<h1>MV Connect</h1><p>No internet. Please try again when you are back online.</p>" +
  '<p><button onclick="location.reload()" style="min-height:44px;padding:0 1.5rem;border-radius:12px;border:0;background:#213880;color:#fff;font-weight:600">Try again</button></p>';

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Built code and fonts: from the phone first (file names change with every build).
  // Not on localhost: `next dev` keeps the same file names between edits, so a cached
  // copy there would show old code until the cache is cleared by hand.
  const isLocalDev = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.pathname.startsWith("/_next/static/") && !isLocalDev) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const hit = await cache.match(request);
        if (hit) return hit;
        const response = await fetch(request);
        if (response.ok) cache.put(request, response.clone());
        return response;
      }),
    );
    return;
  }

  // Main screens: always fresh from the server; the last copy only if the network fails.
  if (request.mode === "navigate" && MAIN_PAGES.includes(url.pathname) && !url.search) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(PAGE_CACHE);
        const network = fetch(request).then((response) => {
          if (response.ok && !response.redirected) cache.put(request, response.clone());
          return response;
        });
        const slow = new Promise((resolve) => setTimeout(resolve, NETWORK_WAIT_MS, null));
        try {
          const first = await Promise.race([network, slow]);
          if (first) return first;
          return (await cache.match(request)) ?? (await network);
        } catch {
          return (
            (await cache.match(request)) ??
            new Response(OFFLINE_HTML, { headers: { "Content-Type": "text/html; charset=utf-8" } })
          );
        }
      })(),
    );
  }
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "MV Connect", body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "MV Connect";
  // A chat message for the chat already open and on screen: no alert (WhatsApp does the
  // same) — the person is reading it right now (owner, 2026-12-18).
  const chatOpen =
    typeof data.tag === "string" && data.tag.startsWith("chat-") && typeof data.url === "string"
      ? self.clients
          .matchAll({ type: "window", includeUncontrolled: true })
          .then((windows) =>
            windows.some(
              (w) =>
                w.visibilityState === "visible" &&
                w.focused &&
                new URL(w.url).pathname === data.url,
            ),
          )
          .catch(() => false)
      : Promise.resolve(false);
  const shown = chatOpen.then((open) => {
    if (open) return undefined;
    return self.registration.showNotification(title, {
      body: data.body || "",
      icon: "/icons/icon-192.png?v=2",
      badge: "/icons/badge-96.png",
      tag: data.tag || undefined,
      renotify: Boolean(data.tag),
      // Always with the phone's own notification sound and a short double buzz (Android),
      // like a WhatsApp message. A website cannot pick the sound file itself.
      silent: false,
      vibrate: [120, 60, 120],
      data: { url: data.url || "/" },
    });
  });
  // A push means something new arrived, so never clear the badge here (a chat message
  // is not a bell item, so its count can be 0): show the count, or a dot when it is 0.
  // The app clears the badge itself when everything is read.
  const badge =
    typeof data.badge === "number" && "setAppBadge" in self.navigator
      ? data.badge > 0
        ? self.navigator.setAppBadge(data.badge)
        : self.navigator.setAppBadge()
      : Promise.resolve();
  event.waitUntil(Promise.all([shown, badge.catch(() => {})]));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = event.notification.data && event.notification.data.url;
  const url = new URL(
    typeof path === "string" && path.startsWith("/") ? path : "/",
    self.location.origin,
  );
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => new URL(w.url).origin === url.origin);
      if (open) {
        return open.focus().then((w) => (w && "navigate" in w ? w.navigate(url.href) : undefined));
      }
      return self.clients.openWindow(url.href);
    }),
  );
});
