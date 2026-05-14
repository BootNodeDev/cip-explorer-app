# Forum Enrichment

Pulls in three forum sources at runtime via Vercel Functions (Node / Fluid Compute) and serves them as per-CIP discussion context, mention pills, and an in-app post reader. No forum data ships in git.

## Data sources

| Source | URL | Refresh strategy | Character |
|---|---|---|---|
| `globalSyncForum` (groups.io) | [lists.sync.global/g/globalSyncForum](https://lists.sync.global/g/globalSyncForum) | Bulk HTML scrape on every snapshot request, ~25s walk, cached 6h at edge | General community discussion |
| `cip-announce` (groups.io) | [lists.sync.global/g/cip-announce](https://lists.sync.global/g/cip-announce) | Same as above (one walk covers both groups.io groups) | Formal CIP announcements (~94% of posts name a CIP-NNNN) |
| `canton-forum` (Discourse) | [forum.canton.network](https://forum.canton.network) | Maintained by a Vercel Cron at `/api/cron/canton-index`; persisted to Vercel Blob; snapshot reads from storage | Developer Q&A / technical implementation discussion |

The two groups.io lists share a common HTML structure and live behind a single bulk-scrape in the snapshot endpoint. The Canton Network Forum (Discourse, ~4000 topics) is **decoupled from request handling**: a daily cron walks the Discourse archive incrementally, builds a topic-keyed index, and writes it to Vercel Blob. The snapshot endpoint reads from that storage in parallel with the groups.io scrape — Canton never touches the cold request path once the cron has run.

None of the upstream sites send CORS headers; the API handlers in `api/` proxy and parse on the SPA's behalf.

Adding another groups.io group is a one-liner: append `{ slug, label }` to the `GROUPS` array in `api/_scrape.ts`. Adding another Discourse instance would mean a sibling cron + storage tier alongside `_canton.ts`.

## Architecture

```
              Vercel Cron (daily 05:00 UTC)
                          │
                          ▼
        ┌─────────────────────────────────────────┐
        │ POST /api/cron/canton-index             │
        │   Auth: Bearer ${CRON_SECRET}           │
        │   Walks /latest.json across N pages,    │
        │   fetches each topic's first post,      │
        │   computes cipRefs, merges into the     │
        │   topic-keyed index, persists to        │
        │   Vercel Blob (or local file in dev).   │
        │   Idempotent + incremental.             │
        └────────────────┬────────────────────────┘
                         │ writes
                         ▼
                ┌──────────────────┐
                │ Vercel Blob      │
                │ canton-index.json│  ← single source of truth
                └────────┬─────────┘  ← for Canton mentions
                         │ reads
                         ▼
                Vercel Edge Network
        ┌─────────────────────────────────────────┐
        │ GET /api/forum-snapshot                 │
        │   Promise.allSettled([                  │
        │     scrapeAllGroups(),     // groups.io │
        │     getCantonMentions(),   // from Blob │
        │   ])                                    │
        │   Merge newest-first; serve.            │
        │   Cache: 6h fresh / 24h SWR             │
        │                                         │
        │ GET /api/forum-message?url=…            │
        │   polymorphic by host — groups.io HTML  │
        │   scrape OR Discourse JSON for a single │
        │   post; returns uniform plain-text body │
        │   Cache: 24h fresh / 7d SWR per URL     │
        └────────────────┬────────────────────────┘
                         │
                         ▼
        ┌─────────────────────────────────────────┐
        │ Static SPA                              │
        │ ┌─ ForumProvider (mount):               │
        │ │  1. hydrate from localStorage         │
        │ │     (cip-explorer.forum.v2)           │
        │ │  2. background-fetch /api/forum-      │
        │ │     snapshot, swap state when it      │
        │ │     arrives                           │
        │ │                                       │
        │ ├─ CIPCard pill: O(1) lookup in         │
        │ │  mentionsIndex covering all three     │
        │ │  sources (Canton included now)        │
        │ │                                       │
        │ ├─ DetailPanel Discovery tab:           │
        │ │  reads merged mentions for the        │
        │ │  selected CIP from useForum() —       │
        │ │  one synchronous call, no per-CIP    │
        │ │  fetches anywhere                     │
        │ │                                       │
        │ ├─ Forum view: top-level reverse-       │
        │ │  chronological list of all three      │
        │ │  sources                              │
        │ │                                       │
        │ └─ ForumPostReader: lazy GET /api/      │
        │    forum-message?url=…; the endpoint    │
        │    routes by host so reading any source │
        │    uses one client interface            │
        └─────────────────────────────────────────┘
```

## Endpoints

### `POST /api/cron/canton-index` (Vercel Cron, not user-facing)

Walks `/latest.json` on forum.canton.network across up to 25 pages per run, fetches each topic's first post (concurrency 10), extracts `cipRefs` from `title + body`, and merges into the persistent index keyed by topic id. Each run respects two budgets:

- Page-walk phase: 10s soft cap. Bails early so the per-topic body fetch has time to run.
- Total wall-clock: 60s. The per-topic worker checks this on every iteration and stops gracefully. Vercel's default function timeout is 300s, but the cron self-caps so a stuck upstream can't drain the function budget.

The index is **idempotent under re-runs**: rerunning the cron yields the same data. Topics already in the index get refreshed (catches edits to recent posts); new topics get added. Failed body fetches (typically Discourse rate-limit) are counted in the response summary; the next cron run picks them up.

Authentication: `Authorization: Bearer ${CRON_SECRET}`. Vercel sets this header on cron-triggered requests; the endpoint rejects calls without it when `CRON_SECRET` is configured. In local dev (`CRON_SECRET` unset) the endpoint accepts unauthenticated calls so `curl localhost:5173/api/cron/canton-index` works without ceremony.

Schedule (in `vercel.ts`): `0 5 * * *` — daily at 05:00 UTC. The schedule is configurable; the index file is small enough (~tens of KB to a few hundred KB) that more aggressive cadences are also fine.

Response shape:

```ts
{
  ok: true,
  pagesScanned, topicsConsidered, topicsAdded,
  topicsRefreshed, topicsFailed,
  totalTopicsIndexed, highWaterTopicId, elapsedMs,
}
```

### `GET /api/forum-snapshot`

Assembles the unified forum payload by running the groups.io scrape and the Canton-index load **in parallel** via `Promise.allSettled`. One source failing (rate-limit, network blip, missing Blob token) doesn't kill the other — the response ships with `partial: true` so clients can surface that if they want.

- groups.io path: bulk-scrape both mailing lists (`scrapeAllGroups`), ~25s sequential walk per group at concurrency 12.
- Canton path: `getCantonMentions()` reads from Vercel Blob (or the local file fallback in dev), ~50ms. If the storage is empty (first deploy, before the cron has run for the first time, or local dev without a triggered cron), falls back to a live `scrapeCantonLatest` — ~3s — so users always see something.

Total wall-clock ≈ `max(groups.io, canton-load)` ≈ 25s. Memoized for 60s at module scope so dev reloads stay snappy.

Returns:

```ts
{
  generatedAt: string,
  source: string,             // "https://lists.sync.global"
  groups: { slug, label, url }[],
  partial: boolean,           // true if any leg failed
  messages: ForumMessage[],   // merged across all sources, newest-first
}
```

Approximate cold-start latency: 20–30s. With the `s-maxage=21600` (6h) edge cache, only the first user per region pays that cost. Subsequent requests served from CDN.

### `GET /api/forum-message?url=…`

Proxies one forum post — either groups.io or Canton Forum — and returns a uniform `bodyText` payload. Routes by host:

- `lists.sync.global/g/<group>/message/<id>` → HTML scrape via `parseMessage`
- `forum.canton.network/t/<slug>/<topic>/<post>` → Discourse JSON via `fetchCantonPost` (parallel fetch of the single post + topic title)

Accepts:

- Full URL (either host)
- groups.io shorthand: `<group>/<id>`

Returns:

```ts
{
  url, group, id,
  subject, author, publishedAt, isReply,
  bodyText: string,           // plain text, possibly truncated
  truncated: boolean,
  fetchedAt: string,
}
```

Cached per-URL at the edge for 24h.

## Mention matching

`src/utils/forumMentions.ts` and `api/_scrape.ts` carry an identical regex:

```js
/\bCIP[\s#-]*0*(\d+)\b/gi
```

Matches `CIP-0056`, `CIP 56`, `CIP56`, `CIP#56`, `cip-1`. Word-boundary anchored on both sides. Leading zeros stripped so `CIP-0001`, `CIP-01`, `CIP-1` collapse to `1`. The API handler runs it once at scrape time per message; the client never re-runs over the same data.

## Discovery [beta] tab

Forum data is exposed in a dedicated **Discovery [beta]** tab in the detail panel — not in Overview. The detail tab strip is `Overview · Full Text · Discovery [beta] · N` where `N` is the badge count of merged items across all sources.

**The Overview tab carries no forum content.** Trust gradient: Overview = canonical CIP data parsed from the source; Discovery = scraped third-party signal, may include false positives, marked `beta`. Mixing them would muddy "which of these does the proposal actually say?". The tab badge does the affordance work — your eye sees `14` next to `Discovery [beta]` and knows there's something there without dragging that content into a view about something else.

**Inside Discovery:**

- A row list sorted newest-first across all sources. Each row carries a source chip (`FORUM` / `ANNOUNCE` / `CANTON FORUM`).
- A filter chip strip at the top: `All N · Forum N · Announce N · Canton Forum N`. Clicking a chip filters to that source; `All` is the default.
- Disabled chips for sources that returned 0 results.
- "…" count placeholder for sources still loading.
- Honest empty state when nothing was found anywhere: "No discovery results for cip-NNNN. Nothing in {sources} references this CIP yet."

**Where new sources land.** Adding a new source to Discovery means: a new API handler or extension to an existing one, a new client hook that returns `{messages, loading}` in the `ForumMessage` shape, and wiring it into `DetailPanel/index.tsx`'s merge + loading-set computation. The DiscoveryTab component renders any source uniformly — it doesn't care where rows came from beyond the `m.group` slug used for chip styling. The roadmap covers GitHub conversations, vote outcomes from already-extracted PDFs, related-CIP cross-refs by shared author, and Splice release-note mentions.

**Loading semantics.** groups.io data is bulk — present after the snapshot loads (instant from localStorage on warm visits; ~25-30s cold). Canton data is per-CIP — fires the moment a CIP is selected (NOT when Discovery is opened) so by the time the user clicks the tab the data is usually ready. The tab badge updates live as results land.

## Side-panel reader

Clicking a forum row anywhere in the app (the Discovery tab or the top-level Forum view) sets `App.forumPostUrl` instead of opening groups.io. The side pane swaps `DetailPanel` for `ForumPostReader`:

- **Desktop**: reader replaces the CIP detail in `.side`. Back chip restores the underlying CIP.
- **Mobile (grouped/forum view)**: reader replaces the CIP bottom sheet.
- **Mobile (graph view)**: the graph-split layout is suppressed while the reader is open; the reader takes the full bottom sheet.

The reader fetches the full plain-text body lazily, renders it monospace-y, and offers a footer link to open the post on groups.io (for replies, attachments, the full HTML view).

**Plain text, by design.** Rendering rich HTML from a third-party source would require DOMPurify + sanitizer config. Plain text dodges XSS without the bundle weight.

## Development

`vite-plugins/api-middleware.ts` is a small Vite plugin that wires `/api/*` to the same handler files Vercel runs in production:

1. Maps `/api/<route>` to `api/<route>.ts`.
2. Returns a clean 404 (with a one-line referer + UA breadcrumb) if the handler file does not exist on this branch.
3. Loads the module via `server.ssrLoadModule` and dispatches Node's `req`/`res` directly — the handler signature matches Vercel Functions' Node runtime exactly.

No `vercel dev`, no Vercel CLI install, no parallel server.

The first `pnpm dev` page-load triggers a full scrape — ~20-30s blocking until the snapshot arrives. The 1-minute module cache in `forum-snapshot.ts` makes subsequent reloads instant within the same dev session.

## Deployment

Vercel auto-detects:

- Vite as the frontend (build → `dist/`)
- Files in `api/` (excluding `_*`) as Vercel Functions on the Node runtime (Fluid Compute is the default; Edge Functions are not used).
- `crons` in `vercel.ts` registers the daily Canton index job.

Two server-only env vars are needed in production:

- `CRON_SECRET` — shared bearer token for the cron endpoint. Generate a random value; set it both in the Vercel dashboard and as the bearer Vercel sends. Cron runs reject calls without it.
- `BLOB_READ_WRITE_TOKEN` — auto-injected when the Vercel Blob integration is enabled on the project. The cron writes to and the snapshot reads from a single blob keyed `canton-index.json`. Without the token, the storage layer falls back to a local file (intended for dev only).

The static SPA fetches `/api/...` as same-origin, so the app continues to work under any deploy URL without configuration.

### First-deploy bootstrap

The first `/api/forum-snapshot` request after deploy sees an empty Canton index (the cron hasn't run yet). The snapshot endpoint falls back to a live `scrapeCantonLatest` — same code path the inline pre-index v1 used — so users get the latest ~120 Canton topics immediately. The cron fills out the deeper archive on its schedule; subsequent snapshot requests read the richer index from Blob.

You can also trigger the cron manually after deploy (`curl -H "Authorization: Bearer $CRON_SECRET" https://your-app.vercel.app/api/cron/canton-index`) to seed the index without waiting for the schedule.

## Trade-offs vs the static-snapshot branch

| | `feat/forum-enrichment` (static) | `forum` (this branch) |
|---|---|---|
| Data location | `src/data/forum-snapshot.json` (committed) | Vercel Function + Vercel Blob + CDN cache + localStorage |
| Refresh cadence | Manual `pnpm extract:forum` + git commit | groups.io: 6h CDN; Canton: daily cron |
| Cold start | Instant — JSON bundled | ~20-30s for the first user per region |
| Bundle size | +173KB raw / +30KB gzipped | No forum data in bundle |
| Prod infra | None — fully static | 3 functions + 1 cron + 1 Blob (free tier) |
| Local dev | No network needed | First load fetches; cron + blob mocked to a local file |
| Body reading | Opens groups.io in new tab | In-app side-panel reader |
| Canton coverage | What the last manual scrape captured | Grows daily, eventually covers the full archive |

Pick the branch that fits the deploy target. The UI surfaces are intentionally identical between branches so end-users can't tell them apart.

## Files

| Path | Purpose |
|---|---|
| `api/_scrape.ts` | Shared parsing for groups.io (regex, balanced-div, htmlToText, scrapeAllGroups) |
| `api/_canton.ts` | Shared parsing for Canton Forum (Discourse JSON, latest-page walker, per-topic fetcher, fallback `scrapeCantonLatest`) |
| `api/_storage.ts` | Canton archive storage abstraction — Vercel Blob in prod, local file fallback in dev |
| `api/forum-snapshot.ts` | Node handler — merges groups.io live scrape with the Canton index from storage |
| `api/cron/canton-index.ts` | Cron handler — incremental Discourse walk, persists topic-keyed index |
| `api/forum-message.ts` | Node handler, polymorphic single-post fetch |
| `vite-plugins/api-middleware.ts` | Vite dev plugin that wires `/api/*` to the handlers |
| `src/utils/forum.ts` | Runtime loader + localStorage cache |
| `src/utils/forumMentions.ts` | Pure regex matcher (kept in sync with `_scrape.ts`) |
| `src/utils/forumMentions.test.ts` | Vitest unit tests |
| `src/hooks/useForum.tsx` | ForumProvider + useForum() — context + state |
| `src/DetailPanel/DiscoveryTab.tsx` | Discovery [beta] tab — merged sources, filter chips, empty state |
| `src/components/ForumView.tsx` | Top-level Forum tab |
| `src/components/ForumPostReader.tsx` | Side-panel post reader |
| `src/styles/forum.css` | All forum styles |
| `vercel.json` | Cron schedule registration (`0 5 * * *`) |
| `.vercel-blob-mock/` | Gitignored — local-dev mirror of the Blob storage |
