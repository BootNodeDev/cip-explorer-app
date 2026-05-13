# Graph View

Force-directed network of CIPs and their relationships. Built on `d3-force` (the simulation engine only — no `d3-selection`, no `d3-drag`); rendering is plain SVG produced by React on each tick.

## Nodes and links

A node represents one CIP. Its radius scales with relationship count: `r = 6 + min(8, totalRefs * 1.4)`.

A link is a relationship between two CIPs. There are three kinds, distinguished by color and dash pattern:

| kind | source → target | color | stroke | source field |
|---|---|---|---|---|
| `requires` | A requires B | cyan `#67e8f9` | solid, arrow | `cip.refs.requires` |
| `replaces` | A replaces (or is replaced by) B | orange `#e8a87c` | dashed, arrow | `cip.refs.replaces` ∪ `cip.refs['replaced-by']` |
| `mentions` | A mentions B in prose | violet `#7a83a8` | dotted, faint arrow | `cip.refs.mentions` |

Edges are deduplicated per pair, keeping the strongest kind: `requires > replaces > mentions`. Without this, a CIP that both requires another and mentions it in prose would draw two stacked edges.

`replaced-by` is rendered as a `replaces` edge with reversed source/target, so the arrow direction always points from the deprecating CIP to the deprecated one.

## Initial layout

Before the simulation starts, nodes are seeded in a group-segregated ring centered at (0,0). Each Layer/Type group gets its own angular slice; nodes within a group sit on a small circle around their group's centroid. Random init produces stubborn tangled clusters — this seed is much faster to settle and produces visually consistent layouts across reloads of the same data.

## Forces

```js
.force('link',     d3.forceLink(links).distance(...).strength(...))
.force('charge',   d3.forceManyBody().strength(-200).distanceMax(400))
.force('x',        d3.forceX(0).strength(0.05))
.force('y',        d3.forceY(0).strength(0.05))
.force('group',    forceGroup)         // custom: pulls each node toward its group centroid
.force('collide',  d3.forceCollide().radius(d => d.r + 4).iterations(2))
.alpha(1).alphaDecay(0.03).velocityDecay(0.45)
```

Per-link distance is `130` for `mentions`, `75` for structural edges. Per-link strength is `0.08` for mentions and `0.4` for structural — soft enough that dragging a node doesn't yank its neighbors along like a chain.

The custom `forceGroup` recomputes per-group centroids each tick and pulls every node a fraction of the distance toward its own group's center (`k = 0.04 * alpha`). Without it, disconnected nodes drift to the edges; with it, groups cluster visibly without flattening into tight blobs.

## Initial fit (single shot)

The simulation re-renders on every tick via a `useState(0)` counter trick — incrementing it forces React to re-run the render function, picking up the new node positions.

When `sim.alpha()` drops below 0.4 (~0.5s after the simulation starts at default `alphaDecay`), the camera does a *non-animated* fit: compute the bbox of visible nodes, set `transform` to center it. `stateRef.current.didInitialFit` flips true; subsequent ticks are no-ops for fitting.

The `sim.on('end')` handler is a fallback for the rare case where the alpha threshold doesn't trip before settling (e.g. the viewport hasn't been measured yet). It's gated by the same `didInitialFit` flag so post-drag cool-downs don't re-fit and yank the camera while the user is still working.

A separate effect re-fits on filter changes (group hide/show, mentions toggle, viewport resize, data refresh) — but only after `didInitialFit` is true. Effect deps are listed explicitly: `[hiddenGroups, showMentions, nodes.length, links.length, size.w, size.h]`. `fitToVisible` is captured intentionally despite Biome's exhaustive-deps complaint; the body deliberately uses the latest closure.

## Pan and zoom

Wheel events are bound via a native `addEventListener('wheel', handler, { passive: false })` rather than React's `onWheel` prop. React 17+ registers `onWheel` as a passive listener at the root, so calling `e.preventDefault()` inside is silently ignored — and on macOS trackpads, that lets pinch gestures zoom the *whole page* (browser-level Ctrl+wheel zoom) instead of the graph. The native non-passive binding fixes that.

Zoom is cursor-anchored (the world point under the cursor stays fixed during scroll). `transform` is React state but a `transformRef` mirror is kept so the wheel handler reads the latest value without re-binding the listener every render.

Two sensitivities feed the wheel handler: `sensitivity = 0.001` for a real mouse wheel (one notch ≈ `deltaY` 100, so ~10 % per notch) and `pinchSensitivity = 0.01` for `event.ctrlKey === true` events — the flag macOS trackpads set during pinch, and what users get from Ctrl+wheel on a regular mouse. The pinch path emits per-event deltas of ~1–5, so it needs the larger multiplier to feel responsive.

Pan starts on mousedown over the SVG background or the transparent grid `<rect>`; the same handler explicitly excludes node groups so dragging a node doesn't pan the canvas.

Touch pinch-to-zoom lives in `useGraphInteraction`, not the wheel handler. An `activePointersRef` map tracks live pointers across pointerdown/move/up. The second pointerdown crosses the size-2 threshold and enters pinch mode: the world point under the starting midpoint is captured in `pinchRef`, then on every move the same world point is re-anchored under the current midpoint with `scale = startScale * (newDistance / startDistance)`. The math is equivalent to wheel-zoom's cursor anchor, generalised to a moving anchor point so the canvas tracks the fingers as they move *and* spread. Entering pinch cancels any active pan or drag (the drag's reheat is also cooled) so a yielded gesture doesn't write a stray pin on the next pointerup. Pinch ends when the active-pointer count drops below 2; if a third finger lifts while two remain, the pinch is re-baselined on the new pair to avoid a snap. CSS sets `touch-action: none` on `.graph-svg` so the browser doesn't preempt with page-zoom.

The node's `onPointerDown` deliberately does *not* stop propagation: the SVG-level handler must see every pointer to count toward the pinch threshold. The SVG handler filters pan-start by `event.target` (svg or rect only), so a node tap still doesn't start a pan.

On non-desktop breakpoints the +/- toolbar buttons are hidden — pinch is the primary zoom gesture there. The Fit button stays everywhere because it does a different thing (auto-fit visible content).

## Drag and pin

Two refs cooperate to distinguish a click from a drag:

- `dragRef.current = { id, startX, startY }` — set on mousedown over a node.
- `didDragRef.current` — flipped to `true` on mousemove if the cursor moves more than ~3 px (Manhattan) from the start.

On mouseup, `didDragRef` is read by the node's `onClick` to decide whether to fire `onSelect`. A click that moved less than the threshold counts as a real click (selection). A click that moved more counts as a drag (no selection — the camera and pin position are the user's intent).

While dragging, the node is pinned via d3-force's `fx`/`fy`. The simulation is re-heated softly with `alphaTarget(0.12)` (rather than the default 0.3) so neighbors *drift* toward the new layout instead of *snapping* to follow. On mouseup of a drag, `alphaTarget(0)` lets the simulation cool naturally but `fx`/`fy` are kept — the released node stays where it was dropped, acting as an anchor that other nodes orbit around.

Pin state lives in `GraphView/index.tsx` as `Map<id, {x, y}>` and is persisted to sessionStorage under `cip-explorer.graph.pins` (see `pins.ts`). On reload, `useGraphSimulation` applies the stored positions and `fx`/`fy` to matching nodes before the simulation runs, so pins survive reload. Pin/unpin during the session mutates `node.fx/fy` directly without rebuilding the simulation.

Unpinning works two ways:

- A 📌 badge appears at the top-right of every pinned node. Tapping it clears `fx/fy` on that node and removes its entry from the map. A transparent 16 px-radius hit ring around the badge gives it a touch-friendly tap target without enlarging the visible disc.
- The legend grows an "unpin all (N)" row whenever the map is non-empty. Tapping it clears every `fx/fy` and empties the map.

## Selection visuals

When a CIP is selected:
- The selected node's circle gains a 4 px radius bump and a white outline.
- Edges incident to the selection keep their kind-specific color but render at `width * 1.6` (min 2.2) and full opacity.
- Non-incident nodes and edges fade to ~25 % opacity.

When a search is active:
- Matching nodes stay at full opacity; non-matching nodes fade.
- Edges fade if neither endpoint matches.
- The node-selection dim and the search dim compose: a non-matching node that's also outside the selected neighborhood is dimmed.

## Legend interactions

Each Layer/Type swatch in the bottom-left legend is clickable. Click hides that group; click again to show it. The "only" button on hover hides every other group. The "all" / "none" buttons at the top do the obvious thing.

Mentions edges have a separate toggle below the group list — clicking it flips `showMentions`, hiding/showing all dotted edges.

`hiddenGroups` is purely a render-time filter — hidden nodes still participate in the force simulation. We don't rebuild the graph on toggle, just suppress rendering. This keeps the layout stable when the user toggles a filter to peek at structure.

## Render order inside the SVG

```
<svg role="img" aria-label="CIP relationship graph">
  <defs>...arrow markers, one per edge kind...</defs>
  <rect>...transparent pan-target...</rect>
  <g transform={pan + zoom}>
    {links.map(...)}     ← drawn first so they appear under the nodes
    {nodes.map(...)}     ← drawn last so labels read on top
  </g>
</svg>
```

The SVG has no `<title>` child. We rely on `aria-label` for accessible naming because a `<title>` element would render as a native browser tooltip on hover and collide with the custom `.tip` shown when hovering nodes.

## Why custom rendering and not `react-force-graph`

Considered. The library would replace the manual pan/zoom/drag/fit logic (~150 lines) and bundle d3-force itself. But:

- Custom rendering lets us draw three distinct edge styles (solid + dashed + dotted) with per-kind arrow markers as declarative SVG. Replicating in canvas (which `react-force-graph-2d` requires) means imperative drawing routines for each edge kind — claws back most of the saved lines.
- SVG nodes can carry `role`/`aria-label`; canvas nodes can't.
- At ~100 CIPs, SVG performance is fine. Canvas only wins past ~1000 nodes.

The current implementation is intentionally minimal: d3-force does the math, React does the rendering, no abstraction layer in between.
