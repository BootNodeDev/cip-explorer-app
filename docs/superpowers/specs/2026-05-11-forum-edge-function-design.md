# Forum Enrichment — Edge-Function Variant

**Date:** 2026-05-11
**Status:** Approved (autonomous execution; alternative to `feat/forum-enrichment`)
**Source:** `lists.sync.global/g/globalSyncForum` + `/g/cip-announce`

## What's different from the static-snapshot branch

`feat/forum-enrichment` ships a committed `src/data/forum-snapshot.json` regenerated via `pnpm extract:forum`. This branch is the **runtime variant**: no data in git, two Vercel-style edge functions, lazy per-message body fetch, in-app post reader instead of `target="_blank"` jumps to groups.io.

The two branches share UI vocabulary (per-CIP `Discussions` section, mention pill, top-level Forum view) but differ in data tier and reading experience.

## Goals

1. **No forum data in git** — the snapshot is generated on demand by the edge.
2. **Always-fresh-ish** — subject to edge cache TTL (6h fresh / 24h stale-while-revalidate).
3. **Contextual reading inside the app** — clicking a forum post opens an in-app reader in the side panel; the user doesn't lose their place. Forum-on-groups.io stays the source of truth for posting/replying.
4. **Portable handlers** — `Request → Response` shape so the same files run on Vercel Edge, Cloudflare Workers, Deno Deploy, or in dev via a tiny Vite middleware adapter.

## Non-goals

- Authoring / replying inside the app.
- Real-time updates / WebSocket subscriptions.
- HTML rendering of post bodies — we keep plain text only to dodge XSS without dragging DOMPurify into the bundle.
- A separate worker tier with KV / scheduled cron. The edge CDN cache + stale-while-revalidate gives us 95% of the freshness for 5% of the operational surface.
- Replacing the static-snapshot branch. The two coexist; pick at deploy time.

## Architecture

```
                       Vercel Edge Network
                  ┌─────────────────────────────┐
                  │  /api/forum-snapshot        │
                  │   ├─ scrape both groups     │
                  │   ├─ parse subject/author/  │
                  │   │   date/cipRefs/excerpt  │
                  │   │   (no full body)        │
                  │   └─ Cache-Control:         │
                  │       s-maxage=21600,       │
                  │       stale-while-           │
                  │       revalidate=86400      │
                  │                             │
                  │  /api/forum-message?url=X   │
                  │   ├─ proxy single page      │
                  │   ├─ parse body → plain text│
                  │   └─ Cache-Control:         │
                  │       s-maxage=86400        │
                  └────────────┬────────────────┘
                               │
                  ┌────────────▼───────────────┐
                  │  Static SPA                │
                  │  ├─ on mount:              │
                  │  │   fetch /api/forum-     │
                  │  │   snapshot → cache in   │
                  │  │   localStorage          │
                  │  ├─ on forum-post click:   │
                  │  │   fetch /api/forum-     │
                  │  │   message?url=…         │
                  │  │   → render in side pane │
                  │  └─ on CIP detail open:    │
                  │      filter snapshot for   │
                  │      cipRefs.includes(num) │
                  └─────────────────────────────┘
```

**Why two endpoints, not one:**

- `snapshot` is small (~50KB raw / ~12KB gzipped), changes globally as new posts land, cached at the edge for many users.
- `message` is per-URL — fetching it eagerly for every post in the snapshot would balloon the response 30×. Lazy is right.
- Splitting also makes the snapshot endpoint cheap enough to refresh aggressively (5–60min TTL is feasible) without dragging body scrapes along.

**Why edge runtime, not Node:** standard `Request`/`Response`, no Node-only APIs, ~50ms cold start vs Node's ~500ms. Limitation: ~30s execution time, ~1MB compressed bundle, no jsdom. Mitigation: balanced-div extractor written by hand (~30 LoC), regex parsing for everything else.

## Data shapes

`/api/forum-snapshot` response:

```ts
{
  generatedAt: string,        // server-side ISO timestamp
  source: string,             // "https://lists.sync.global"
  groups: { slug, label, url }[],
  messages: {
    id: number,
    group: string,
    url: string,
    subject: string,
    topicSlug: string | null,
    topicId: number | null,
    author: string,
    publishedAt: string | null,
    isReply: boolean,
    bodyExcerpt: string,      // first ~240 chars, plain text
    cipRefs: number[],
  }[]
}
```

`/api/forum-message?url=…` response:

```ts
{
  url: string,
  bodyText: string,           // full plain text, line-broken
  fetchedAt: string,
}
```

## Caching strategy

| Layer | Where | TTL |
|---|---|---|
| Edge CDN | Vercel's edge cache, keyed on URL | `s-maxage=21600` (6h fresh) + `stale-while-revalidate=86400` |
| Client (snapshot) | `localStorage["cip-explorer.forum.v1"]` | Hydrate instantly on mount, refresh in background, swap when ready |
| Client (message) | In-memory `Map<url, bodyText>` per session | Cleared on hard refresh; cheap to re-fetch (edge-cached) |

**Why localStorage for the snapshot specifically**: mirror the existing CIP fetcher pattern (`cip-explorer.cache.v5`). Instant warm-load, network is the *refresh* path not the *load* path. The edge function still gets called once per session for the background refresh — that's a single sub-50ms request when warm.

## Development story

`vite-plugins/api-middleware.ts` is a ~50 LoC plugin that:

1. Glob-imports the `api/*.ts` files on Vite dev startup.
2. For each, registers a middleware that converts Node `req` → Web `Request`, calls the handler, drains the `Response` body, and pipes it back to `res`.
3. Same handler files run unchanged in Vercel prod.

No need for `vercel dev`. No need for Vercel CLI installed. `pnpm dev` Just Works™.

## Side-panel reader

New state in `App.tsx`: `forumPostUrl: string | null`. When set:

- **Desktop**: the side panel (where DetailPanel renders) switches mode. Top of the panel shows a back chip ("← cip-0056" when there was a selected CIP, or "← Forum" when coming from the Forum view). Body shows plain-text rendered post with author/date header. "Open on groups.io ↗" link as a footer escape hatch.
- **Mobile**: the bottom sheet content swaps. Same back chip pattern. The sheet stays at half-snap on entry.
- **Forum view + open post**: layout changes from `[main: forum list]` to `[main: forum list | side: post reader]`. On mobile, the bottom sheet covers the post.

Closing the reader (✕ or back-chip) restores the previous mode. The state is layered: a CIP can still be "selected" beneath an open post; closing the post returns you to the CIP detail.

## File touch-list

**New (this branch only):**

- `api/_scrape.ts` — shared parsing (CIP regex, balanced-div extract, htmlToText, parseMessage)
- `api/forum-snapshot.ts` — edge function, scrapes both groups, returns index
- `api/forum-message.ts` — edge function, proxies one URL
- `vite-plugins/api-middleware.ts` — Vite dev adapter for `/api/*`
- `vercel.json` — runtime config + cache headers fallback
- `src/utils/forum.ts` — async loader + localStorage cache (NOT the static-import version)
- `src/hooks/useForum.ts` — React hook: snapshot + per-CIP mentions + mentions index
- `src/components/ForumPostReader.tsx` — side-panel reader
- `src/styles/forum.css` — shared styles for Discussions, chips, reader
- `docs/forum-enrichment.md` — subsystem doc
- `docs/superpowers/specs/2026-05-11-forum-edge-function-design.md` — this file

**Brought over from feat/forum-enrichment (UI vocabulary, modified for async/click-behavior):**

- `src/utils/forumMentions.ts` + `.test.ts`
- `src/DetailPanel/ForumDiscussions.tsx`
- `src/components/ForumView.tsx`

**Modified in main:**

- `src/App.tsx` — async snapshot loading, `forumPostUrl` state, side-pane mode swap
- `src/components/CIPCard.tsx` — mention pill (via hook, not static module)
- `src/components/MobileOverlays.tsx` — wider `view` type + reader rendering in sheet
- `src/components/Topbar.tsx` — "💬 Forum" segmented button
- `src/styles/index.css` — `@import` forum.css
- `src/DetailPanel/index.tsx` — render ForumDiscussions
- `architecture.md`, `CLAUDE.md` — reflect edge-function tier
- `vite.config.js` — register the dev middleware
- `package.json` — `dev` script unchanged; no new `extract:*` script

## Failure modes

| Scenario | What happens |
|---|---|
| `/api/forum-snapshot` 5xx or network error | Hook returns `{snapshot: null, loading: false, error}`. UI degrades: no Discussions section, no pills, no Forum view rows ("snapshot unavailable" banner). Static views unaffected. |
| Edge cold start mid-scrape, hits 30s timeout | The scrape is capped at 25s wall-clock; on timeout we return what we have with `partial: true` in the response and a shorter `s-maxage` so the next request re-tries. |
| `/api/forum-message?url=…` returns 404 (post deleted on groups.io) | Reader shows "Post unavailable" + link to the original URL. |
| `bodyText` exceeds reasonable size | Truncated server-side at 50KB. |
| User clicks two forum links quickly | An AbortController cancels the in-flight fetch; latest URL wins. |

## Verification

- `pnpm lint` + `pnpm typecheck` + `pnpm test`
- `pnpm build` succeeds with no warnings beyond chunk-size
- `pnpm dev` → open `http://localhost:5173`, observe network panel:
  - `/api/forum-snapshot` 200 with `Cache-Control` header
  - Click cip-0056 → Discussions appears
  - Click any Discussions row → side panel switches to reader → `/api/forum-message?url=…` fires → body renders
  - Back chip restores cip-0056 detail
  - Forum view: 228 rows render; clicking opens reader
- Vercel preview deploy: same E2E flow against the deployed edge functions.
