# Deploy Notes

Pre-deployment checklist for CIP Explorer. Walk through this before promoting
a build to production. Items are grouped by how they're configured (env var,
file edit, or external service) so you can match each to your platform.

---

## 1 · Environment variables

All build-time config lives in `src/utils/config.ts` and is sourced from Vite
env vars. Defaults work for the canonical canton-foundation deploy. Copy
`.env.example` to `.env.local` for local overrides, or set them in your host's
env UI.

| Variable               | Default                  | Effect                                                              |
|------------------------|--------------------------|---------------------------------------------------------------------|
| `VITE_SITE_URL`        | **required**             | Origin for canonical / og:url / og:image / twitter:image / robots / sitemap. Build fails if unset (see §2). |
| `VITE_DATA_REPO`       | `canton-foundation/cips` | GitHub `org/repo` the fetcher reads CIP markdown from               |
| `VITE_TWITTER_HANDLE`  | `bootnodedev`            | Reserved — currently hardcoded in `index.html`, see §2              |

Vite only reads env vars at build time. Re-run `pnpm build` after changing any
of them; runtime overrides are not supported.

---

## 2 · `index.html` origin-dependent tags

The canonical / `og:url` and `og:image` / `twitter:image` blocks ship
uncommented and reference `%VITE_SITE_URL%`. Vite substitutes the env var
into the built HTML at `pnpm build` time, so `VITE_SITE_URL` **must** be
set in every deploy environment.

`pnpm build` runs `scripts/check-site-url.mjs` first and exits non-zero when
the var is unset, malformed, or has a trailing slash — deploys can't ship
broken meta tags. The same value is substituted into `dist/robots.txt` and
`dist/sitemap.xml` by `scripts/generate-seo-files.mjs` (run as the
post-`vite build` step in the `build` script).

`twitter:card` ships as `summary_large_image` to render the `og.webp` card
in X/Twitter unfurls. The `twitter:site` / `twitter:creator` tags are
hardcoded to `@bootnodedev`; edit them directly in `index.html` if you fork
for a different attribution.

---

## 3 · Assets that should exist before launch

| Path                  | Status   | Notes                                                                 |
|-----------------------|----------|-----------------------------------------------------------------------|
| `public/og.webp`      | shipped  | 1200×630 WebP, used by Open Graph and Twitter card                    |
| `public/favicon.svg`  | shipped  | Browser tab icon. Rasterized into `favicon.ico`, `apple-touch-icon.png`, and 192/512 manifest icons (both `any` and `maskable` purposes). Wired in `index.html` alongside `public/manifest.webmanifest`. |
| `public/robots.txt`   | shipped  | Search engine crawling directives. `%VITE_SITE_URL%` is substituted at build. |
| `public/sitemap.xml`  | shipped  | Sitemap. `%VITE_SITE_URL%` is substituted at build, so any deploy origin works. |
| `public/sw.js`        | shipped  | Service worker (network-first HTML, stale-while-revalidate hashed assets; registered only in production) |
| `public/theme-bootstrap.js` | shipped  | Pre-mount theme application; external so script-src CSP can drop 'unsafe-inline' |

None of these block deploy; they affect search-engine and social-platform presentation.

---

## 4 · GitHub API considerations

The fetcher hits `api.github.com` anonymously. The unauthenticated rate
limit is **60 requests/hour per IP**, but the listing only costs one call —
the per-CIP markdown bodies come from `raw.githubusercontent.com`, which is
not rate-limited the same way. A full corpus refresh from a single user IP
should comfortably fit under the budget.

If you mirror this app behind a CDN or a corporate proxy where many users
share an egress IP, expect 403s on the listing call. Mitigations:

- Run a server-side cache that serves the listing JSON.
- Or proxy through a token-authenticated GitHub App (5,000 req/hour).

The client gracefully shows the existing localStorage cache when the network
fetch fails, so the failure mode is "stale data" rather than "broken page".

---

## 5 · Cache & schema

The client persists the parsed corpus in `localStorage` under the key
`cip-explorer.cache.v5` (see `App.tsx`). Bumping the version part forces
every existing user to re-fetch on next visit. Bump it whenever you change
a parser output field, otherwise old caches will hydrate into UI that
expects new fields.

### Legacy PDF bodies

Older proposals (cip-0001…cip-0042 mostly) ship as a thin markdown stub
that links to the actual proposal PDF. The build-time script
`pnpm extract:legacy` runs `pdf-parse` against those PDFs and writes
`src/data/legacy-bodies.json` (~228 KB). At runtime, `fetcher.ts`
appends each entry to its corresponding stub before parsing, so search,
mention detection, and the full-text view all work for the legacy
corpus.

When to re-run:
- Canton publishes a new PDF-only CIP.
- The canton-foundation/cips repo edits an existing legacy PDF.
- You change the extraction heuristics in the script.

After re-running, **commit the updated `legacy-bodies.json`** along with
the script change. Bump `CACHE_KEY` in `App.tsx` if the schema of the
augmented body changes (the cache stores fully-parsed CIPs, so adding
text to a body without changing field shape doesn't require a bump —
existing users just see richer content on their next refresh).

---

## 6 · Static host configuration

The bundle is fully static (`base: './'`) and uses **hash routing**
(`#cip-0042`). That means:

- No host-side rewrites needed. SPA fallback to `/index.html` is *not*
  required because every URL is the same path with a different hash.
- Deep links survive forced reloads on any static host.
- Sitemaps with per-CIP URLs aren't useful — search engines don't index
  hash fragments separately.

`Cache-Control` recommendations for typical static hosts:

| Path                  | Suggested header                       |
|-----------------------|----------------------------------------|
| `/index.html`         | `no-cache` (so meta updates ship fast) |
| `/assets/*`           | `public, max-age=31536000, immutable`  |
| `/og.webp`, `favicon.*`| `public, max-age=86400`               |

Vite emits assets with content-hashed filenames, so the long max-age is safe.

---

## 7 · Browser support

`tsconfig.json` is set to `target: ES2025`. The runtime uses ES2025 `Set`
methods (`union`, `difference`) in `src/utils/parser.ts`. Browser baselines:

| Browser  | Minimum version with Set methods |
|----------|----------------------------------|
| Chrome   | 122 (Feb 2024)                   |
| Safari   | 17 / 18.4                        |
| Firefox  | 127 (Jun 2024)                   |
| Edge     | 122                              |

If you need to support older Safari users, drop `tsconfig.json`'s target to
`ES2024` and replace the Set-method usage in `parser.ts` with the previous
imperative filter.

---

## 8 · Bundle size

highlight.js is loaded via `import('highlight.js/lib/core')` and only the
languages in `AUTO_DETECT_WHITELIST` (`markdownRenderers.ts`) are registered.
This keeps the lazy-loaded highlighter chunk small (~20 kB core + per-language
chunks) instead of pulling in the ~940 kB full distribution. If you need more
languages, extend `AUTO_DETECT_WHITELIST` and the alias map in the same file.

---

## 8.5 · Deployment configuration

`vercel.json` contains security HTTP headers applied to all routes:

- **Content-Security-Policy (CSP):** Restricts script, style, font, image, and frame sources to same-origin + trusted CDNs. `style-src` allows `unpkg.com` (highlight.js stylesheet, pinned via SRI in `index.html`). `frame-src` allows `cdn.jsdelivr.net` (PDF lightbox) and `vercel.live` (Preview Toolbar). `script-src` has no `'unsafe-inline'`; the theme bootstrap is an external `theme-bootstrap.js`.
- **Strict-Transport-Security (HSTS):** Forces HTTPS for 1 year.
- **X-Frame-Options:** Denies embedding in iframes (clickjacking protection).
- Other headers: X-Content-Type-Options, Referrer-Policy, Permissions-Policy.

`public/robots.txt` and `public/sitemap.xml` use `%VITE_SITE_URL%` placeholders. `scripts/generate-seo-files.mjs` substitutes them after `vite build`, so any deploy origin works without manual edits.

`public/sw.js` uses versioned cache keys (`STATIC_CACHE`/`RUNTIME_CACHE`). The fetch handler is **network-first** for HTML and **stale-while-revalidate** for hashed assets — users serving stale chunks pick up new versions on the next navigation without waiting on the network. Bump the version suffix when SW logic itself changes.

`scripts/check-hljs-sri.mjs` (`pnpm check:sri`) recomputes the SHA-384 of the pinned highlight.js stylesheet (loaded from `unpkg.com/@highlightjs/cdn-assets`) and compares against the `integrity=` attribute in `index.html`. Run after a `pnpm up` that bumped highlight.js.

---

## 9 · Analytics & telemetry

None are bundled. If your platform has a one-tag drop-in (Plausible, Fathom,
Vercel Analytics), add it to `index.html` before deployment. Avoid blocking
scripts in `<head>`; use `defer` or place at end of `<body>`.

---

## 10 · Smoke test

Before announcing a release:

- [ ] `pnpm typecheck && pnpm lint && pnpm test && pnpm build` all green
- [ ] `pnpm preview` and load the site
- [ ] `view-source:` confirms `<link rel="canonical">` and `og:url` are
      uncommented and contain the correct origin (no `%VITE_SITE_URL%`)
- [ ] Open `/#cip-0042` (or another known number) — deep link hydrates
- [ ] DevTools → Network: confirm `api.github.com` returns 200 (or you fall
      back to cache cleanly)
- [ ] DevTools → Lighthouse: SEO score ≥ 95
- [ ] Paste the deployed URL into Twitter/X composer and a Slack channel —
      both should preview the description and the `og.webp` social card
