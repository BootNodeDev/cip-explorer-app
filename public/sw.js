// Cache version. Bump when SW logic changes or when stale runtime entries
// from a previous deploy must be invalidated across all clients.
const STATIC_CACHE = "cip-explorer-static-v2";
const RUNTIME_CACHE = "cip-explorer-runtime-v2";

// Compute the scope from registration so the SW works under any subpath
// (vite.config.ts sets `base: "./"` for portability).
function scopePath() {
  return new URL(self.registration.scope).pathname;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => {
      const scope = scopePath();
      return cache.addAll([scope, `${scope}manifest.webmanifest`]);
    }),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== STATIC_CACHE && k !== RUNTIME_CACHE)
          .map((k) => caches.delete(k)),
      ),
    ),
  );
  self.clients.claim();
});

function refreshInBackground(request) {
  fetch(request)
    .then((res) => {
      if (!res || !res.ok) return;
      const clone = res.clone();
      caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, clone));
    })
    .catch(() => {
      /* offline — keep the cached copy */
    });
}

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

  // network-first for HTML (index.html at the scope root).
  if (request.destination === "document" || url.pathname === scopePath()) {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const clone = res.clone();
          caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, clone));
          return res;
        })
        .catch(() => caches.match(request)),
    );
    return;
  }

  // stale-while-revalidate for hashed static assets (JS, CSS, fonts, images):
  // serve the cached copy immediately and refresh in the background so users
  // pick up newer chunks on the next navigation without waiting.
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) {
        refreshInBackground(request);
        return cached;
      }
      return fetch(request).then((res) => {
        const clone = res.clone();
        caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, clone));
        return res;
      });
    }),
  );
});
