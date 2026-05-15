# Architecture Overview

Single-page browser app that fetches the [Canton Improvement Proposals](https://github.com/canton-foundation/cips) corpus from GitHub, parses each CIP's markdown, and lets the user explore them as either a grouped card list or a force-directed graph.

No server, no auth, no database. All state lives in React + `localStorage`.

## Tech Stack

| Category | Technology | Notes |
|---|---|---|
| Framework | React 18.3 | Plain components, no router library |
| Language | TypeScript 6 | `strict: false` for now (incremental migration), `allowJs` left on for friction-free interop |
| Bundler | Vite 5 | `base: './'` for relative asset URLs |
| Data fetching | Native `fetch` | GitHub REST + raw.githubusercontent; CORS-blocked sources hop through `/api/*` |
| Edge / API | Vercel Functions (Node) + Vite dev middleware | One handler file at `api/<route>.ts` serves both prod and dev — see `vite-plugins/api-middleware.ts` |
| Markdown | `marked` v12 + `highlight.js` v11 | Custom renderers for links/images/code |
| Visualization | `d3-force` v3 | Manual SVG render, no d3 selection layer |
| Styling | Hand-written CSS | Single `src/styles.css`, BEM-ish class names |
| Testing | Vitest 2 | Pure-function tests for the parser |
| Linter | Biome 2 | 2-space indent + double quotes, lint + format |
| Package manager | pnpm 11 | `packageManager` field enforces version |
| Deploy target | Static host (Vercel default) | Hash-based deep links — no rewrites needed; security headers configured in `vercel.json` |

## Project Structure

```
src/
├── main.tsx              ← entry; mounts <App> in StrictMode
├── App.tsx               ← view + selection state, URL sync, keyboard shortcuts
├── DetailPanel/         ← right-side panel: metadata, relationships, rendered body
│   ├── index.tsx        ← shell + tabs + lightbox state
│   ├── Header.tsx       ← num/title/pills/tabs/GitHub link
│   ├── Metadata.tsx     ← key/value grid (author, type, status, …)
│   ├── Relationships.tsx ← Relationships + Mentions sections; collects inbound refs
│   ├── markdownRenderers.ts ← marked v12 renderer factories (pure)
│   ├── linkRouting.ts   ← href resolution + cross-CIP / PDF detection (pure)
│   ├── useMarkdownHtml.ts ← memoised marked invocation
│   └── useDocumentClicks.ts ← delegated click → image/pdf/cip/anchor router
├── GraphView/           ← force-directed graph view (d3-force + SVG)
│   ├── index.tsx        ← thin orchestrator: composes the hooks below; on
│   │                      mobile, auto-zooms to the selected neighbourhood
│   ├── buildGraph.ts    ← pure: cips → { nodes, links }, dedup, ring seeding
│   ├── forceLayout.ts   ← pure: configures d3-force simulation
│   ├── Edges.tsx        ← <line> rendering with per-kind styling
│   ├── Nodes.tsx        ← <g> + visible <circle> + invisible 22px hit-ring,
│   │                      pointer-event handlers (mouse + touch unified)
│   ├── Legend.tsx       ← group toggles, all/none, mentions toggle
│   ├── types.ts         ← GraphNode, GraphLink, Transform, etc.
│   └── hooks/           ← graph-scoped hooks composed by index.tsx
│       ├── useGraphSimulation.ts ← d3-force lifecycle + tick→re-render
│       ├── useGraphFit.ts        ← fitToVisible + fitToNodes(predicate) +
│       │                            smooth tween + auto-refit
│       ├── useWheelZoom.ts       ← cursor-anchored non-passive wheel zoom
│       ├── useGraphInteraction.ts ← pointer pan, drag, click, hover
│       └── useGraphSelection.ts  ← adjacent-id memo + search-match memo
├── styles/               ← stylesheets, split by domain (see styles/index.css)
│   ├── index.css         ← barrel; @imports the rest in cascade order
│   ├── base.css          ← :root vars, resets, scrollbars
│   ├── topbar.css        ← topbar (single-row desktop, two-row mobile),
│   │                       brand, search, segmented control, .btn
│   ├── layout.css        ← .layout grid + responsive breakpoints (mobile
│   │                       single-column, tablet 60/40, desktop resizable,
│   │                       mobile-graph-split for graph + selection)
│   ├── footer.css        ← attribution row (hidden on mobile)
│   ├── grouped.css       ← group view: headers, status chips, cip cards, pills
│   ├── graph.css         ← graph svg, toolbar, legend, hover tooltip, mobile
│   │                       tool-button overlay
│   ├── detail.css        ← detail panel: header, sections, kv, rels, tabs, loader
│   ├── markdown.css      ← .md rendered-body styles (headings, code, tables…)
│   ├── lightbox.css      ← image + PDF lightbox modals
│   └── bottom-sheet.css  ← draggable sheet + scrim + overflow-menu styles
├── components/           ← stateless or near-stateless UI pieces
│   ├── CIPCard.tsx
│   ├── Footer.tsx        ← attribution row: data source + "Built by BootNode"
│   ├── GroupedView.tsx
│   ├── ImageLightbox.tsx
│   ├── MobileOverlays.tsx ← mobile-only: detail sheet (grouped view) + ⋯ menu
│   ├── PdfLightbox.tsx
│   ├── Pills.tsx
│   ├── StatusFilterBar.tsx
│   ├── Topbar.tsx        ← top bar; internally renders desktop or mobile rows
│   ├── BottomSheet/      ← generic snap-based bottom sheet (mobile)
│   │   ├── index.tsx     ← scrim + grabber + dialog wrapper
│   │   └── useBottomSheet.ts ← snap state machine + pointer-drag math
│   └── OverflowMenu/     ← mobile "⋯" menu (Data + About sections)
│       └── index.tsx
├── hooks/                ← generic, reusable React hooks
│   ├── useElementSize.ts ← ResizeObserver-backed element size with sync onMeasure
│   ├── useSideWidth.ts   ← persisted resize-handle state
│   ├── useViewportBreakpoint.ts ← matchMedia → "mobile" | "tablet" | "desktop"
│   └── useViewportBreakpoint.test.ts
├── data/                 ← pre-computed static data shipped with the bundle
│   └── legacy-bodies.json ← extracted PDF text for stub CIPs (cip-0001…0042); regenerated by `pnpm extract:legacy`
├── utils/                ← pure logic; no React, no DOM
│   ├── config.ts         ← build-time config: VITE_* env vars, derived URLs
│   ├── parser.ts         ← markdown → CIP object
│   ├── parser.test.ts
│   ├── fetcher.ts        ← GitHub list + parallel fetch (Valibot at API boundary; merges legacy-bodies.json into stubs)
│   ├── officialIndex.ts  ← parses docs.canton.network/.../cip-index.md, caches via /api/cip-index, reconciles the local corpus against it (catalogue wins on status/type/group)
│   ├── officialIndex.test.ts
│   ├── schemas.ts        ← Valibot schemas for GitHub trees + cache hydration
│   ├── colors.ts         ← group → hex palette
│   └── types.ts          ← shared CIP / fetch types
└── vite-env.d.ts         ← typings for import.meta.env

docs/
├── markdown-rendering.md ← marked pipeline, link/image/PDF interception, lightboxes
├── graph-view.md         ← d3-force physics, fit-to-view, drag interaction
├── code-style.md         ← function-internals readability lens (apply on every function)
└── tailwind-incremental.md ← deferred plan: add Tailwind v4 utilities without rewrites

(repo root)
├── .env.example          ← all VITE_* env vars, copy to .env.local for overrides
├── DEPLOY-NOTES.md       ← pre-deploy checklist (env vars, SEO, caching, etc.)
├── api/                  ← Vercel Functions; one default-export per file
│   └── cip-index.ts      ← proxies + parses the docs.canton.network catalogue (no CORS upstream)
├── public/               ← static assets served at the site root
│   ├── favicon.svg       ← browser tab icon
│   ├── og.webp           ← 1200×630 Open Graph / social card image
│   ├── manifest.webmanifest ← PWA manifest
│   ├── robots.txt        ← search engine crawling directives (%VITE_SITE_URL% substituted at build)
│   ├── sitemap.xml       ← sitemap (%VITE_SITE_URL% substituted at build)
│   ├── sw.js             ← service worker: network-first HTML, stale-while-revalidate hashed assets (production only)
│   └── theme-bootstrap.js ← runs before React mount; applies persisted theme to <html data-theme>. External so script-src CSP can drop 'unsafe-inline'.
├── vite-plugins/
│   └── api-middleware.ts ← dev-only: serves /api/* from the same handler files via Vite's middleware (Node Request/Response adapter)
├── vercel.json           ← security HTTP headers (CSP, HSTS, X-Frame-Options, etc.)
└── scripts/
    ├── extract-legacy-bodies.mjs ← one-shot Node script: fetch each stub CIP's PDF, run pdf-parse, write src/data/legacy-bodies.json. Re-run when the canton-foundation/cips PDFs change.
    ├── check-site-url.mjs       ← runs before `vite build`; asserts VITE_SITE_URL is set and well-formed.
    ├── generate-seo-files.mjs   ← runs after `vite build`; substitutes %VITE_SITE_URL% in dist/robots.txt and dist/sitemap.xml.
    └── check-hljs-sri.mjs       ← `pnpm check:sri` — fetches the pinned highlight.js stylesheet and verifies the SHA-384 SRI hash in index.html matches.
```

## Key Abstractions

**Selection state** lives at the top of `App.jsx` as `selectedNum`. Two-way bound to the URL hash (`#cip-0042`) via `pushState` — every selection becomes a navigable browser-history entry. Both `GroupedView` and `GraphView` read/write the same `selectedNum`, so clicking a card and clicking a graph node are the same operation.

**Pure parsing layer** (`utils/parser.js`) is the only place that knows the shape of a Canton CIP markdown file. It's a contract boundary: `parseCIPMarkdown(num, md)` validates inputs and always returns a fully-populated CIP object (no `undefined` fields). Consumers can dot-access freely.

**Network layer** (`utils/fetcher.js`) is the only module that touches the network. Returns `{ cips, errors, fetchedAt }` — never throws partial results.

**Official catalogue cross-reference.** `utils/officialIndex.ts` calls `/api/cip-index`, parses the curated catalogue at `docs.canton.network/overview/reference/cip-index.md`, and reconciles the local corpus against it. For every catalogued CIP, the docs' `status`, `section`, and derived `type`/`group` win over the markdown parser's values; non-catalogued CIPs pass through untouched. The pristine corpus stays in localStorage so reclassification can be re-applied when the catalogue updates without re-fetching from GitHub. Hydration uses the cached index synchronously and refreshes it in the background. The Refresh button re-pulls both in parallel.

**Markdown rendering** is the most complex non-graph subsystem: cross-CIP links, image rewriting, PDF interception, lightbox modals. Lives in `DetailPanel.jsx` plus the `*Lightbox.jsx` siblings. → see [docs/markdown-rendering.md](./docs/markdown-rendering.md)

**Graph view** has its own non-trivial logic: force tuning, single-shot fit-on-settle, drag-without-jump. Lives in `GraphView.jsx`. → see [docs/graph-view.md](./docs/graph-view.md)

## Routes

| URL shape | What renders | Notes |
|---|---|---|
| `/` | App with no selection | Starting state |
| `/#cip-NNNN` | App with CIP NNNN selected | Hash drives `selectedNum`; works on any static host |

There is no path-based routing. Hash routing is deliberate so the build emits relative asset URLs (`base: './'`) and works under any URL prefix without server rewrites.

## Responsive

The layout switches between two presentation modes based on the viewport:

| Mode | Match rule | Layout |
|---|---|---|
| **mobile/tablet** (`isMobile` in `App.tsx`) | `max-width: 900px` **or** `max-height: 500px` (i.e. `breakpoint !== "desktop"`) | Single column; detail panel in a draggable bottom sheet (grouped view) or stacked/split-pane (graph view + selected). Topbar in two rows. Footer hidden. iPad portrait (768×1024) lives here. |
| **desktop** | otherwise | Resizable side panel (`useSideWidth`) with `1fr 6px var(--side-w)` grid. |

`useViewportBreakpoint` still returns three labels (`mobile` / `tablet` / `desktop`) — the distinction between `mobile` and `tablet` is preserved at the hook level for any consumer that cares about a finer split, but the app-level `isMobile` collapses both into a single "non-desktop" presentation.

The height check covers landscape phones whose width exceeds 900 (iPhone 15 Pro Max: 932×430, Pixel 8 Pro: 915×412) — width alone would mis-classify them as desktop.

Same rule in JS (`isMobile = breakpoint !== "desktop"`) and CSS (`@media (max-width: 900px), (max-height: 500px)`) — when one changes the other must too.

**Mobile-specific units.**

- `useViewportBreakpoint()` — `matchMedia`-backed hook returning the active mode. Drives whether `<DetailPanel>` is rendered inside the layout grid or inside a `<BottomSheet>`.
- `BottomSheet` + `useBottomSheet` — three-snap sheet (`hidden / half / full`) with pointer-drag, or a fourth `auto` snap that fits content (used by the overflow menu).
- `OverflowMenu` — composes `BottomSheet` (auto snap) with a Data section (last-updated + Refresh) and an About section (relocated footer content). On mobile, `.site-footer` is `display:none`; all attribution lives here instead.

**Mobile graph + selection split-pane.** When `view === "graph"` and a CIP is selected on mobile, `.layout` gains the `layout-mobile-graph-split` class which overrides the single-column rule with a 2-row (portrait) or 2-column (landscape) grid. The detail panel renders in `.side.mobile-graph-split-side` instead of the bottom sheet, and the graph auto-zooms (via `useGraphFit.fitToNodes`) to the selected node + its direct neighbours so the small graph half stays useful. The mobile-graph-split side panel is the scroll container (header scrolls with the body) — desktop/tablet keep the sticky-header pattern.

**Topbar layering.** `.topbar` has `z-index: 85` — above the sheet scrim (80) and below the sheet itself (90). This keeps the view-toggle, search, and overflow `⋯` tappable while a CIP detail sheet is open. The scrim still dismisses on tap *below* the topbar.

**Touch on the graph.** `useGraphInteraction` uses native pointer events (mouse + touch unified). `Nodes.tsx` adds an invisible 22px-radius `<circle>` as the first child of each `<g>` to give touch a 44px tap target without enlarging the visible node. `.graph-svg` carries `touch-action: none` so the browser doesn't claim drag gestures for scroll. No pinch-zoom by design — the on-screen `+ Zoom` / `− Zoom` / `⤢ Fit` buttons (40px on mobile) drive zoom on touch. On mobile, the floating filter-bar and legend panels are hidden in favour of `Filters` / `Legend` tool buttons that open the same components inside bottom sheets.

**Doc-maintenance trigger:** if the breakpoint values, layout grid templates, or any of the units above change, this section must be updated in the same commit (per the load-bearing rule in CLAUDE.md).

## Data Flow

1. **Mount** — `App.jsx` reads `localStorage['cip-explorer.cache.v5']`. If present, hydrate `cips` and skip the network. Otherwise, call `refresh()`.
2. **Refresh** — `fetchAllCIPs()` lists repo directories matching `cip-NNNN`, fetches each `.md` in chunks of 8, parses via `parseCIPMarkdown`, returns sorted by num. Result is cached.
3. **Filter** — `App.filtered` applies the active status filter, driven by the `StatusFilterBar` dropdown (count + Filter popover/bottom-sheet + clear-filters button). Search is *not* a filter — it's surfaced as a "Search results" pseudo-group at the top of the grouped view, and it dims non-matching nodes in the graph.
4. **Selection** — hash → `selectedNum` (one-way on mount/back-forward); `selectedNum` → hash + history entry (one-way on user action).
5. **Render** — `GroupedView` or `GraphView` renders the (status-filtered) list; `DetailPanel` renders the selected CIP.

## Environment Variables

None. Public data, public APIs, no secrets.

## Scripts

| Command | Purpose |
|---|---|
| `pnpm dev` | Vite dev server on `:5173` |
| `pnpm build` | Production bundle into `dist/` |
| `pnpm preview` | Serve `dist/` locally to verify the production build |
| `pnpm test` | Run the Vitest parser suite once |
| `pnpm test:watch` | Watch mode |
| `pnpm lint` | `biome check src` |
| `pnpm lint:fix` | `biome check --write src` (safe + organize-imports) |
| `pnpm format` | `biome format --write src` |
| `pnpm typecheck` | `tsc --noEmit` against the whole project |

## Caching

`localStorage['cip-explorer.cache.v5']` stores `{ cips, errors, fetchedAt }`. The `v5` suffix is the schema version — bump it when the parsed shape changes so older cached payloads get discarded automatically. The Refresh button calls `refresh()` which overwrites the cache.

`sessionStorage['cip-explorer.collapsed.<groupBy>']` and `localStorage['cip-explorer.sideWidth.v1']` persist UI state (collapsed groups, side-panel width).

## Accessibility Notes

- CIP cards are real `<button>` elements with `aria-pressed` and a descriptive `aria-label`.
- Keyboard: `/` focuses search, `Esc` clears the current selection.
- A `Skip to content` link is the first focusable element on the page; activating it focuses `#main` directly. The click is intercepted (`preventDefault`) because the app's hash router would otherwise parse `#main` as an unknown view and reset selection/filter state.
- Lightbox modals and the mobile bottom sheet trap focus via `useFocusTrap` (`src/hooks/useFocusTrap.ts`): the hook cycles Tab/Shift+Tab inside the dialog, restores prior focus on close, and walks up from the dialog container to mark every body-level sibling outside the chain as `inert` — so topbar, footer, side panel, and any other landmark are unreachable to assistive tech and pointer focus while a dialog is open. Close via Esc, the × button, or backdrop click.
- The graph SVG carries `role="img"` + `aria-label`. Graph nodes are non-interactive to assistive tech (the grouped list is the keyboard-accessible alternative).

## Known Trade-offs

- **No virtualization** in the grouped list. ~100 CIPs is fine; if the corpus grows past a few thousand, expect render hitches and consider `react-window`.
- **No server-side rendering**. First paint requires the JS bundle to download and parse, then the GitHub fetch. Cache makes the second visit instant.
- **`highlight.js` is lazy-loaded.** Core + the curated language whitelist totals ~150 kB pre-gzip (vs. the full ~940 kB distribution that registers ~190 languages), split into per-language chunks by Vite. Code blocks render as plain HTML-escaped text for the few hundred milliseconds it takes the chunks to arrive, then re-render with syntax colors. The one-shot flash is the price of the smaller initial download.
