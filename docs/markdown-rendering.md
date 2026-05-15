# Markdown Rendering Pipeline

CIP body markdown is rendered inside the `DetailPanel`. The pipeline is `marked` v12 with custom renderers for code, links, images, and headings, plus a delegated click handler that intercepts cross-CIP navigation, image clicks (lightbox), and PDF clicks (modal iframe).

## Render entry point

`DetailPanel.jsx` builds two HTML strings inside a single `useMemo` keyed on the selected CIP:

- `html` — the full body (used in the **Full Text** tab)
- `excerptHtml` — same renderers, but applied to a markdown slice cut at the nearest paragraph boundary before ~2400 chars (used in the **Overview** tab's excerpt section)

Slicing the *source markdown* (not the rendered HTML) guarantees the excerpt can never end mid-tag. Both strings are injected via `dangerouslySetInnerHTML`. Output safety relies on us controlling every renderer end-to-end.

## Custom renderers

### Code blocks

Maps short fence aliases (`ts`, `js`, `sh`, `daml`) to their highlight.js language ids, then runs `hljs.highlight()` with `ignoreIllegals: true`. If no fence language is given, falls back to `highlightAuto` against a curated whitelist (typescript, javascript, bash, json, yaml, rust, python, java, scala, haskell, protobuf, sql, xml, css). On any failure, falls through to plain HTML-escaped text.

`highlight.js` is **lazy-loaded** in a `useEffect` at panel mount: `import("highlight.js/lib/core")` pulls the engine, then a `LANGUAGE_LOADERS` map of static `import("highlight.js/lib/languages/<lang>")` calls (one entry per whitelisted language) registers each language. Static `import()` per branch is required so Vite/Rollup can analyse the import graph and emit one content-hashed chunk per language — an earlier `@vite-ignore` + template-string version left bare specifiers in the bundle that browsers couldn't resolve. Until the core chunk resolves, the renderer falls through to its escape-only branch — code blocks render as plain `<pre><code>` text, and the markdown re-renders with syntax colors once `setHljs(core)` fires. That's why the memo's deps are `[cip, hljs]`: when the highlighter arrives, the second render produces the colored HTML.

### Why not Shiki?

Shiki produces visually richer output (TextMate grammars, VS Code-grade tokenization, much better TypeScript/JSX) — but it's async and would require either marked's `{ async: true }` mode or a post-processing pass over the rendered HTML. That structural change isn't worth it at the current scale: code blocks are a side-show in CIP bodies, not the main reading experience. If the rendered-content surface grows (e.g. a CIP-version diff view, rendering arbitrary docs from other repos), revisit. See the [comparison thread in the project history](#) for the full trade-off matrix.

### Links

Five cases, in priority order:

1. **Same-doc anchors** (`#section`) — left untouched but tagged with `data-md-anchor` so the click handler can scroll within the panel instead of triggering a browser hash-jump that would bash the app's selection hash.
2. **GitHub blob URLs** to a CIP markdown in the canton-foundation/cips repo — rewritten to `/cip/NNNN`, tagged with `data-md-cip`, intercepted on click for in-app navigation.
3. **Relative `cip-NNNN.md` paths** — same treatment as #2.
4. **Bare `/cip/NNNN`** — same treatment.
5. **PDF links** (any `.pdf` URL on canton-foundation/cips) — rewritten so the visible `href` is the github.com blob URL (cmd-click opens GitHub's PDF viewer in a new tab), but a `data-md-pdf` attribute carries the jsDelivr URL used by the in-app modal.
6. **Everything else** — passes through with `target="_blank" rel="noopener noreferrer"`.

The marked v12 link/image renderers are invoked positionally as `(href, title, text)`, **not** with a token object — different shape than `code`/`heading`. This is a documented gotcha: see `node_modules/marked/lib/marked.cjs` line ~1980 for the call site.

### Images

Resolves relative URLs against the CIP's directory on `raw.githubusercontent.com` (e.g. `./images/foo.png` from CIP-0042's body becomes `https://raw.githubusercontent.com/canton-foundation/cips/main/cip-0042/images/foo.png`). Handles four shapes:

- absolute scheme (`https:`, `data:`, `mailto:`) — unchanged
- protocol-relative (`//host/path`) — https-prefixed
- repo-rooted (`/cip-0042/foo.pdf`) — joined to the raw GitHub root
- relative (`./foo.png`, `../shared/bar.svg`) — resolved via `new URL(href, cipDirBase)`

Output `<img>` carries `loading="lazy"` so off-screen images don't block the initial paint.

### Headings

Slugifies the heading text and emits `<hN id="slug">`. Same-doc anchor links land on these.

## URL resolver

Both the link and image renderers share `resolveAgainstCip(href)` — a small helper local to the rendering memo. Same routing logic, single source of truth.

## Click delegation

`DetailPanel` attaches a single click listener to its outer wrapper (the `.detail` div, via `detailRef`). The handler:

1. Bails on modifier-clicks (cmd/ctrl/middle pass through to default browser behavior).
2. Scopes to clicks inside any `.md` container (covers both the Overview excerpt and the Full Text body).
3. Image click → `setLightbox({ src, alt })` → `<ImageLightbox>` opens with the natural-resolution image.
4. PDF link click (`data-md-pdf` present) → `setPdf({ src, sourceUrl, title })` → `<PdfLightbox>` opens the iframe.
5. Cross-CIP link click (`data-md-cip` present) → `onSelect(target)` → app navigates internally; if `data-md-anchor` was also present, scrolls to that heading after the new CIP renders.
6. Same-doc anchor click → smooth-scroll within the panel.

The effect that binds this listener has `[byNum, onSelect, cip]` as deps. `cip` is a *structural* dependency — the `.detail` wrapper only mounts when `cip` is truthy, so the listener has to rebind on the null↔selected transition. Biome's `useExhaustiveDependencies` doesn't see this, hence the `biome-ignore`.

## Lightboxes

### `ImageLightbox` (`components/ImageLightbox.jsx`)

Full-viewport translucent backdrop. Click backdrop or press Esc to close (the close button is also a real `<button>` for keyboard users). Locks `document.body.style.overflow = 'hidden'` while open. Cursor is `zoom-out` over the backdrop and `default` over the image so the affordance reads.

### `PdfLightbox` (`components/PdfLightbox.jsx`)

Frames an `<iframe src={jsDelivrURL}>`. Why jsDelivr instead of `raw.githubusercontent.com`?

- `raw.githubusercontent.com` serves binary files with `Content-Type: application/octet-stream` (forces download, not inline) and `X-Frame-Options: deny` (blocks iframes entirely).
- `cdn.jsdelivr.net/gh/<org>/<repo>@<ref>/<path>` mirrors the same file with `Content-Type: application/pdf` and no frame-blocking headers.

The toolbar surfaces an **Open in new tab ↗** link pointing at the github.com blob URL — graceful fallback if the iframe ever fails to render. Cmd-click on the original PDF link does the same thing because the visible `href` IS the blob URL; the modal-open behavior is the JS-handled default-click case.

## Why two render passes per CIP

Calling `m.parse()` twice (full body + excerpt) is intentional. The alternative — render once and slice the resulting HTML — risks cutting inside a tag. `marked` is fast enough that the cost is invisible. Both calls share the same renderer registration via `m.use({ renderer: { ... } })` immediately above them.

A subtle property: `m.use()` mutates the marked module-level singleton. Each `useMemo` re-run re-registers, so renderers stay coherent per-CIP. If two `DetailPanel` instances ever rendered concurrently (they don't today), the renderers would race; that's a known constraint of `marked`'s API.

## Sanitization

After `marked.parse()` produces the rendered HTML, the output is passed through `DOMPurify.sanitize()` (configured with `ADD_ATTR: ["target", "loading"]`) before being inserted into the DOM. This removes any XSS vectors while preserving the extra attributes set by our custom renderers. Coverage lives in `useMarkdownHtml.test.ts` — assertions confirm that `<script>`, `javascript:` URLs, and other XSS vectors are stripped, and that `target="_blank"` survives.

The heading renderer in `markdownRenderers.ts` clamps depth to `>= 2`. Source `# Heading` becomes `<h2>` in the rendered output, never `<h1>` — that prevents collision with the chrome `<h1>` in `components/Topbar.tsx` and keeps the page heading hierarchy valid for Lighthouse / axe.

## Security note

`dangerouslySetInnerHTML` bypasses React's XSS protections. We rely on:

1. `marked`'s default escaping for content inside renderers (we don't disable `gfm` or call `setOptions({ sanitize: false })`).
2. Manual `String(x).replace(/"/g, "&quot;")` on every attribute value we inject in renderer output.
3. The data source being a known, low-trust-but-low-risk public repo (canton-foundation/cips). If we ever start rendering user-controlled markdown, run output through DOMPurify before injection.
