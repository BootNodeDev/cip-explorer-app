# CIP Explorer

Interactive browser for the [Canton Improvement Proposals](https://github.com/canton-foundation/cips) corpus. Works on desktop, tablet, and phones (portrait + landscape).

| Grouped view | Graph view |
|---|---|
| ![Grouped view — cards organised by status](docs/screenshots/grouped-view.png) | ![Graph view — d3-force layout of CIP relationships](docs/screenshots/graph-view.png) |

### On mobile

| Grouped + filters (portrait) | Detail sheet over list |
|---|---|
| ![Mobile portrait — grouped list with status filter strip and chevron toggle](docs/screenshots/responsive/mobile-portrait-list.png) | ![Mobile portrait — bottom sheet showing CIP detail over the grouped list](docs/screenshots/responsive/mobile-portrait-sheet.png) |

| Graph split-pane (portrait) | Graph split-pane (landscape) |
|---|---|
| ![Mobile portrait — graph in top half auto-zoomed to selected neighbourhood, detail panel in bottom half](docs/screenshots/responsive/mobile-graph-split-portrait.png) | ![Mobile landscape — horizontal split: graph left auto-zoomed to neighbourhood, detail right](docs/screenshots/responsive/mobile-graph-split-landscape.png) |

## Requirements

- Node 20+
- pnpm 11+

## Develop

```bash
pnpm install
pnpm dev      # localhost:5173
pnpm test     # parser unit tests
pnpm lint     # biome check
pnpm build    # static bundle in dist/
```

## Environment variables

> [!NOTE]
> All variables are **build-time only** (prefixed `VITE_`) — they are baked into the bundle at `pnpm build` and not read at runtime. Rebuild after changing any of them. Copy `.env.example` to `.env.local` for local overrides, or set them in your host's UI (e.g. Vercel → Project Settings → Environment Variables).
>
> | Variable | Default | Why it exists |
> |---|---|---|
> | `VITE_SITE_URL` | *(empty)* | Public origin where the build is hosted, no trailing slash. Drives `<link rel="canonical">`, `og:url`, and `twitter:image`. When empty, those tags stay commented out so dev builds don't ship a misleading absolute URL. Set this for any real deploy. |
> | `VITE_DATA_REPO` | `canton-foundation/cips` | GitHub `org/repo` that holds the CIP markdown corpus. The app lists top-level directories matching `cip-NNNN` and fetches each `.md`. Override only when running against a fork of the corpus. |
> | `VITE_TWITTER_HANDLE` | `bootnodedev` | Twitter/X handle (no leading `@`) used for `twitter:site` and `twitter:creator`. Set to your own handle when forking the deploy. |

## How it works

CIP markdown is fetched live from `canton-foundation/cips` on first load and cached in `localStorage`. Subsequent visits open instantly; the **Refresh** button re-pulls.

Two views, sharing one selection state:

- **Grouped** — cards organised by Layer/Type, Status, or Author. Search surfaces matches at the top of the list. Status chips and group collapse persist in `sessionStorage`.
- **Graph** — d3-force layout. Edges are coloured by relationship: cyan for *requires*, orange dashed for *replaces*, faint dotted for prose *mentions*.

The detail panel renders the markdown body via `marked`, intercepts cross-CIP links, opens images in a click-to-zoom modal, and embeds PDFs via the jsDelivr CDN (since `raw.githubusercontent.com` blocks iframe embedding).

### App flow

```mermaid
flowchart TD
    A[User loads app] --> B{localStorage cache hit?}
    B -- yes --> C[Hydrate cips from cache]
    B -- no --> D[Fetch listing from GitHub API]
    D --> E[Fetch each cip-NNNN/*.md in parallel]
    E --> F[parseCIPMarkdown -> CIP objects]
    F --> G[Write cache: cip-explorer.cache.v5]
    C --> H[Render Grouped or Graph view]
    G --> H
    H --> I{User selects a CIP}
    I --> J[Update URL hash #cip-NNNN]
    J --> K[DetailPanel renders markdown,<br/>relationships, lightboxes]
    K --> I
```

## Notes on dependencies

- React, d3-force, marked, and highlight.js are bundled by Vite — no JavaScript CDN at runtime.
- Fonts (Google Fonts) and the highlight.js theme stylesheet are loaded from CDNs in `index.html`. Vendor them locally for an air-gapped build.
