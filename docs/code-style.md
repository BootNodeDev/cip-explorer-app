# Code style — readability lens for function internals

Formatter-level rules (semicolons, quotes, trailing commas, indent) live in
[`CLAUDE.md`](../CLAUDE.md) and are enforced by Biome. This doc covers the
shape of code *inside* a function — naming, grouping, and comments — which
no linter checks but which determines whether the code reads cleanly to a
human.

Four principles, in order of how often they're broken:

## 1 · Full-word identifiers, contextually meaningful

Single-letter and abbreviated names force the reader to re-derive what a
value holds from the code around it. Spell things out.

```ts
// Avoid                           Prefer
function (g) { … }                 function (groupName) { … }
const m = re.exec(s);              const match = pattern.exec(input);
const c = byNum.get(n);            const cip = byNum.get(cipNumber);
const v = meta.author;             const authorValue = meta.author;
```

The only acceptable single-letter names are tight loop counters (`i`, `j`)
where the role is unambiguous from a `for` initializer.

## 2 · Blank lines between distinct phases of a function

A vertical scan of a function should reveal its phases. Each visual block
should answer one question or accomplish one step. A wall of consecutive
statements forces the reader to re-derive the structure.

```ts
// Avoid
function cssVar(varName: string): string {
  const cachedValue = resolvedCssVars.get(varName);
  if (cachedValue !== undefined) return cachedValue;
  const resolvedValue = getComputedStyle(document.documentElement)
    .getPropertyValue(varName)
    .trim();
  resolvedCssVars.set(varName, resolvedValue);
  return resolvedValue;
}

// Prefer — three phases visible at a glance
function cssVar(varName: string): string {
  const cachedValue = resolvedCssVars.get(varName);
  if (cachedValue !== undefined) return cachedValue;

  const resolvedValue = getComputedStyle(document.documentElement)
    .getPropertyValue(varName)
    .trim();
  resolvedCssVars.set(varName, resolvedValue);

  return resolvedValue;
}
```

### Control-flow blocks need breathing room

A blank line before an `if` / `for` / `while` block signals "next phase of
the function". A blank line after a multi-line block signals "phase ends
here". Without those signals, control structures bleed into the
surrounding statements and the reader has to re-derive where one phase
ends and the next begins.

Stack consecutive guards together when they share a phase (cluster of
early-returns); separate them as a unit from the work that follows.

```ts
// Avoid — guards, work, and exit all run together
function fetchAndParseDir(dirEntry: { path: string }): Promise<Cip> {
  const num = parseInt(dirEntry.path.slice(4), 10);
  const url = `${BASE}/${dirEntry.path}/${dirEntry.path}.md`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${dirEntry.path}: ${response.status}`);
  const text = await response.text();
  const cip = parseCIPMarkdown(num, text);
  return cip;
}

// Prefer — three phases visible at a glance
function fetchAndParseDir(dirEntry: { path: string }): Promise<Cip> {
  const num = parseInt(dirEntry.path.slice(4), 10);
  const url = `${BASE}/${dirEntry.path}/${dirEntry.path}.md`;

  const response = await fetch(url);
  if (!response.ok) throw new Error(`${dirEntry.path}: ${response.status}`);

  const text = await response.text();
  return parseCIPMarkdown(num, text);
}
```

Loop bodies follow the same rule: when a `for` / `forEach` body has an
internal phase boundary, blank-line it. The wrapping loop already groups
its body visually; an unbroken body suggests "one cohesive operation per
iteration", whereas spaced phases suggest "iteration is a small pipeline".

## 3 · Semantic names that describe what a value IS, not how it was produced

Mechanism-named variables (`memoised`, `cached`, `processed`, `computed`)
make the reader translate from the technique back to what the value
represents. Skip the translation step — name the thing.

```ts
// Avoid                                 Prefer
const memoised = map.get(key);           const previouslyAssigned = map.get(key);
const cached = cache.get(varName);       const cachedValue = cache.get(varName);
const processed = items.map(clean);      const cleanedItems = items.map(clean);
const result = …                         // name it after what it represents
```

## 4 · Comments only earn their keep when documenting the *why*

Restating what the code does is noise — the code already does that. Add a
comment only when the *why* is non-obvious or invisible from the body
(behavioural guarantees, hidden constraints, why a non-obvious choice was
made, references to historical context).

**One idea per comment.** Don't pack schema + behaviour, or what + where,
into the same comment. If you're tempted to write two ideas joined by "and"
or a sentence break, pick the more important one and drop the other (the
information is usually carried by a variable name, type, or another
nearby comment).

**Drop comments whose information is already carried by a name or a
type.** A variable named `paletteAssignments` typed `Map<string, string>`
that's only mutated in one function does not need a header comment to
describe what it stores.

```ts
// Avoid — restates what the function does
// Look up the CSS variable assigned to this group, falling back to the
// hashed palette slot when no curated mapping exists, otherwise return
// the cached assignment.
function resolveGroupVar(groupName) { … }

// Prefer — documents the non-obvious behaviour
// Hash-based assignment is deterministic, so an unknown group keeps the
// same palette slot across reloads — useful when users share screenshots.
function resolveGroupVar(groupName) { … }
```

## 5 · Immutable values, functional iteration

Prefer `const` and expression-based bindings over `let` with later
reassignment. Prefer `map` / `filter` / `reduce` / `flatMap` over `for`
loops with a mutating accumulator. The reader doesn't need to track how a
value evolves through a loop body when an array operation makes the
transformation explicit.

```ts
// Avoid — mutating accumulator across iterations
function hashString(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

// Prefer — accumulator is a parameter, never reassigned in scope
function hashString(input: string): number {
  const hash = [...input].reduce(
    (accumulator, character) =>
      (accumulator * 31 + character.charCodeAt(0)) | 0,
    0,
  );

  return Math.abs(hash);
}
```

The performance gap between a hand-written `for` loop and `reduce` is
real but typically negligible — measure before optimising. For tight
inner loops measured in millions of iterations per frame, the procedural
form is acceptable and should be flagged with a one-line comment
explaining the choice.

## 6 · Extract bounded responsibilities into named units

When a function or component grows past a single cohesive responsibility,
extract the secondary ones. One thread per scope.

**Components:** any time a component accumulates ≥ 2 related effects, an
imperative effect that owns a long-lived resource (ResizeObserver, native
event listener, `requestAnimationFrame` loop), or imperative helpers
(tween, fit-to-bounds, gesture state machine), pull that slice into a
named hook.

The orchestrating component then reads top-to-bottom as a contract:

```tsx
const { width, height } = useElementSize(wrapRef, { onMeasure });
const { fitToVisible } = useGraphFit({ stateRef, transform, setTransform, … });
const simRef = useGraphSimulation({ nodes, links, stateRef, onInitialFit });
useWheelZoom({ svgRef, viewportRef: stateRef, transform, setTransform });
const { tip, svgHandlers, nodeHandlers } = useGraphInteraction({ … });
```

Each line names one responsibility and shows what it produces. Inline
200-line effects don't.

### Hook contracts

- **Inputs** — a typed options object. Optional fields with sensible
  defaults so callers can tune behaviour without forking the hook
  (`scaleBounds`, `dragThreshold`, `refitDelay`). Don't bake magic
  numbers a downstream caller might want to override.
- **Outputs** — a typed API object named after what it represents
  (`{ tip, svgHandlers, nodeHandlers }`), not the technique. Keep
  imperative handles separate from observable state so the host can
  destructure exactly what it consumes.
- **One concern per hook** — pan, drag, click, and hover share gesture
  state, so they live together. Wheel zoom owns its own transform shadow
  ref; it lives apart. Splitting too finely just relocates the
  prop-drilling problem one layer deeper.

### Audit triggers

- A component file longer than ~150 lines whose `useEffect`s stack on top
  of each other.
- Multiple `useRef`s inside one component that exist only to bridge
  related effects (e.g. `transformRef` shadowing the `transform` state
  for a wheel handler).
- An imperative helper (tween, drag mover, fit-to-bounds) referenced from
  JSX that reads or mutates several refs.

### Generic vs. domain-specific hooks

Generic hooks (`useElementSize`, `useDebouncedValue`, `useEventListener`)
live under `src/hooks/`. Domain-specific hooks (`useGraphSimulation`,
`useGraphInteraction`) live next to the feature they serve under
`src/<Feature>/hooks/`. The split keeps `src/hooks/` curated and
re-usable.

## Worked example

Before/after of a real refactor in this codebase, illustrating all four
principles together:

```ts
// — Before —

// Pick the CSS variable that should color `g`. Curated names beat the
// hashed-palette fallback; results for unknown groups are memoised so the
// same group keeps the same swatch within a session.
function resolveGroupVar(g: string | null | undefined): string {
  if (!g) return FALLBACK_VAR;
  if (NAMED_GROUP_VAR[g]) return NAMED_GROUP_VAR[g];
  const memoised = hashedGroupVar.get(g);
  if (memoised) return memoised;
  const slot = hashStr(g) % PALETTE_SIZE;
  const varName = `--palette-${slot + 1}`;
  hashedGroupVar.set(g, varName);
  return varName;
}
```

```ts
// — After —

// Hash-based assignment is deterministic, so an unknown group keeps the
// same palette slot across reloads — useful when users share screenshots.
function resolveGroupVar(groupName: string | null | undefined): string {
  if (!groupName) return FALLBACK_VAR;

  const curatedVar = NAMED_GROUP_VAR[groupName];
  if (curatedVar) return curatedVar;

  const previouslyAssigned = paletteAssignments.get(groupName);
  if (previouslyAssigned) return previouslyAssigned;

  const paletteSlot = hashString(groupName) % PALETTE_SIZE;
  const newAssignment = `--palette-${paletteSlot + 1}`;
  paletteAssignments.set(groupName, newAssignment);

  return newAssignment;
}
```

What changed:

- `g` → `groupName`, `slot` → `paletteSlot`, `varName` → `newAssignment`,
  `memoised` → `previouslyAssigned`. (Principles 1 + 3.)
- Module-level `hashedGroupVar` → `paletteAssignments`, `hashStr` →
  `hashString`. (Principles 1 + 3.)
- Four phases (empty → curated → cache → assign) separated by blank lines.
  (Principle 2.)
- Header comment cut from "what it does" to "the deterministic guarantee".
  (Principle 4.)

## When to apply

Always. Every function written or refactored in this codebase should pass
this lens before being declared done. Common audit triggers in a diff:

- Single/double-letter parameter or local names (`g`, `s`, `m`, `c`, `n`,
  `v`, `r`).
- Runs of more than ~5 statements without a blank line.
- Header comments that paraphrase the function body.
- "Technique" names (`memoised`, `cached`, `temp`, `processed`).

The complementary global preferences in [`CLAUDE.md`](../CLAUDE.md) — no
one-liner `if` bodies, no abbreviations in non-trivial logic, explicit
guards over clever idioms — reinforce the same goals.
