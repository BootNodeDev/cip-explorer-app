const STATIC_CACHE = "cip-explorer-static-v1";
const RUNTIME_CACHE = "cip-explorer-runtime-v1";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) =>
      cache.addAll(["/", "./manifest.webmanifest"])
    )
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== STATIC_CACHE && k !== RUNTIME_CACHE)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET, non-http(s), API calls, Vercel internal endpoints, and
  // cross-origin requests. Cross-origin fetches from the SW are governed by
  // the page's CSP connect-src; letting the browser handle them normally
  // means style-src / font-src apply instead, which is what we want for
  // the Google Fonts and unpkg stylesheets.
  if (
    request.method !== "GET" ||
    !url.protocol.startsWith("http") ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/_vercel/") ||
    url.origin !== self.location.origin
  ) {
    return;
  }

  // network-first for HTML (index.html)
  if (request.destination === "document" || url.pathname === "/") {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const clone = res.clone();
          caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, clone));
          return res;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // cache-first for hashed static assets (JS, CSS, fonts, images)
  event.respondWith(
    caches.match(request).then(
      (cached) =>
        cached ??
        fetch(request).then((res) => {
          const clone = res.clone();
          caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, clone));
          return res;
        })
    )
  );
});
