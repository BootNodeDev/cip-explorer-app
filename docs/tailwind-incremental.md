# Tailwind v4 — Incremental Adoption (deferred)

**Status:** evaluated 2026-05-10, not adopted. Recorded for future reference.

This note captures a concrete plan for adding Tailwind on top of the
current CSS-vars + semantic-classes architecture *without* rewriting any
component. If/when the team wants utility access for new work, this doc
should be sufficient to execute in roughly an hour.

## Why we'd consider it

- Utility access for one-off styling (`mt-0.5`, `flex gap-2`) without
  introducing a new class.
- SVG utilities (`stroke-*`, `fill-*`) eliminate the
  `style={{ stroke: "var(--x)" }}` workaround in `Edges.tsx`,
  `Nodes.tsx`, and the SVG markers in `GraphView/index.tsx` (SVG
  presentation attributes don't resolve `var()`).
- IDE autocomplete on every token name; Tailwind IntelliSense surfaces
  the existing palette without grepping `base.css`.

## Why we deferred

- The current architecture (CSS vars + semantic classes) is already what
  a well-structured Tailwind v4 codebase looks like, just hand-written.
- Migration cost outweighs the marginal wins at current codebase size.
- No team-wide push for utility-first; the project hasn't grown into the
  scale at which Tailwind's enforced consistency starts paying off.

## Incremental plan (when revived)

Goal: gain utilities without touching any existing component class or TSX.

| # | Action |
|---:|---|
| 1 | `pnpm add -D tailwindcss @tailwindcss/vite` (Tailwind v4) |
| 2 | Register the plugin in `vite.config.js` |
| 3 | Create `src/styles/tailwind.css`, import it from `styles/index.css` |
| 4 | In `tailwind.css`: import `theme.css` + `utilities.css` (skip preflight), then `@theme inline { … }` aliases each existing CSS var |
| 5 | Order layers so utilities cascade above components (`@layer theme, base, components, utilities;`) |
| 6 | Smoke test: dev + build are visual no-ops |
| 7 | Update this doc and `DEPLOY-NOTES.md` to reflect the new dep |

## The key file (avoids renaming any existing var)

```css
/* src/styles/tailwind.css */
@layer theme, base, components, utilities;

/* Skip preflight — base.css already resets <button>/<input> in ways
   the topbar/seg/search components depend on. */
@import "tailwindcss/theme.css" layer(theme);
@import "tailwindcss/utilities.css" layer(utilities);

@theme inline {
  --color-bg: var(--bg);
  --color-bg-1: var(--bg-1);
  --color-bg-2: var(--bg-2);
  --color-bg-3: var(--bg-3);
  --color-line: var(--line);
  --color-line-2: var(--line-2);

  --color-fg: var(--fg);
  --color-fg-dim: var(--fg-dim);
  --color-fg-mute: var(--fg-mute);

  --color-accent: var(--accent);
  --color-accent-2: var(--accent-2);
  --color-warn: var(--warn);
  --color-danger: var(--danger);
  --color-good: var(--good);

  --color-tokenomics: var(--c-tokenomics);
  --color-governance: var(--c-governance);
  --color-standards: var(--c-standards);
  --color-process: var(--c-process);
  --color-meta: var(--c-meta);
  --color-other: var(--c-other);

  --color-edge-requires: var(--c-edge-requires);
  --color-edge-replaces: var(--c-edge-replaces);
  --color-edge-mentions: var(--c-edge-mentions);
  --color-edge-mentions-arrow: var(--c-edge-mentions-arrow);

  /* Palette 1-12 (used by groupColor() hash fallback) */
  --color-palette-1: var(--palette-1);
  /* ... through palette-12 ... */

  --radius: var(--radius);
  --radius-lg: var(--radius-lg);
}
```

After this, you get for free: `text-fg`, `bg-bg-1`, `border-line-2`,
`stroke-edge-requires`, `fill-edge-mentions-arrow`, `bg-palette-7`,
`border-accent-2/30` (slash-alpha — natively replaces the `color-mix`
in `.pill-refs`).

## Risks to verify on the way in

1. **Preflight collision.** Importing the default `@import "tailwindcss"`
   pulls in preflight, which resets `<button>`/`<input>` and breaks the
   topbar. Use the split imports above.
2. **Layer-ordering bug.** Get the `@layer` declaration wrong and either
   utilities or components silently lose. Verify with a targeted test:
   add `text-red-500` to a `.detail-section h4` and confirm utilities win
   (assuming the recommended utilities-on-top ordering).
3. **Vite plugin requires Vite ≥ 5.** Project is on 5.4.21 ✓.

## What this does NOT do

- Touch any component class.
- Rewrite any TSX inline style.
- Introduce new tokens (only aliases existing ones).

Future utility usage becomes opt-in: nobody is forced to migrate, and
existing inline styles can be replaced one element at a time as touched
during regular work.

## Bundle impact

v4 generates only utilities the codebase references. Initial overhead
~5–10 KB CSS. As utilities are adopted, growth flattens — most are
single-property atoms.

## When the calculus changes

Revisit this if any of the following hold:

- The team grows and you want enforced consistency on spacing/sizing
  decisions (Tailwind's preset scale forces choices).
- New work routinely reaches for `style={{}}` for one-off layout that a
  utility would handle frictionlessly.
- A second product surface is built that wants to share the design
  language but not the component implementation.
