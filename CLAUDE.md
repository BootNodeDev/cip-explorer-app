# Agent Configuration

<!-- This is your project's agent configuration. Claude Code reads this file
     as CLAUDE.md. Other agents (Cursor, Windsurf, etc.) read AGENTS.md, which
     points here. Customize each section for your stack. -->

---

## Stack & Conventions

<!-- Replace with your project's specifics. The table format makes it easy
     to scan and reminds you to be explicit about each category. -->

| Category | Technology | Notes |
|----------|-----------|-------|
| Language | TypeScript (strict mode) | |
| Framework | React | |
| Package manager | pnpm | |
| Linting | Biome | Run `pnpm lint` before committing |
| Naming | camelCase vars/functions, PascalCase components/types, kebab-case files | |

## Code Style

<!-- Agents will guess formatting rules if you don't spell them out.
     Be explicit about the decisions your linter/formatter enforces. -->

- **Semicolons:** yes <!-- pick one -->
- **Quotes:** double <!-- pick one -->
- **Print width:** 80 <!-- pick one -->
- **Trailing commas:** all <!-- pick one -->
- **Indent:** spaces, width 2 <!-- pick one -->
- **Import ordering:** <!-- describe the grouping order or reference the plugin -->
- **Function internals:** see [`docs/code-style.md`](docs/code-style.md) — full-word names, blank lines between phases, semantic naming, comments only for non-obvious why, functional iteration over mutating loops, extract bounded responsibilities (hooks, helpers) once a scope holds more than one concern. **Apply on every function written or refactored.**

## Working Rules

<!-- Project-specific operational constraints the agent must respect.
     These are the "always/never" rules that aren't captured by linting. -->

- Use **pnpm** only (never npm or yarn)
- Treat generated files as **read-only** <!-- e.g., config/generated-config.json -->
- Path alias: `@/*` maps to `src/` (tsconfig `paths`)
- **Hash routing gotcha:** `readHashState` in `src/App.tsx` falls back to defaults on any fragment it can't parse, so writing arbitrary text to `location.hash` (skip links, fragment anchors) wipes selection/filter state. Intercept the click and focus the target directly instead.
- **Biome suppression comments** must use the exact rule name (e.g. `lint/a11y/useValidAnchor`, not the diagnostic message) or they trigger `suppressions/unused`.
- **Vite dynamic imports:** `@vite-ignore` with template strings leaves bare specifiers in the production bundle. For per-language/per-route lazy loading, use a map of static `import()` calls or `import.meta.glob` so Rollup emits each chunk.
- **Build-time env access:** Node scripts run by `pnpm build` (pre/post hooks) don't see `.env*` files on their own. Use `loadEnv` from `vite` to mirror `vite build`'s resolution order.

## Architecture

See [`architecture.md`](architecture.md) for the index: project structure, data flow, key abstractions, scripts, and links into deeper docs under [`docs/`](docs/).

**Doc-maintenance rule (load-bearing):** after any change that affects the items below, re-read the relevant doc and update it in the same commit. The architecture index and its sub-docs must never describe code that no longer exists.

| If you change… | Re-read and update… |
|---|---|
| Project structure (add/move/rename a directory or top-level file) | `architecture.md` → *Project Structure* |
| The tech stack, scripts, env vars, or routing model | `architecture.md` → matching section |
| The markdown rendering pipeline, link/image/PDF interception, or the lightboxes | `docs/markdown-rendering.md` |
| Graph view physics, fit logic, or interaction handlers | `docs/graph-view.md` |
| The official CIP catalogue cross-reference (parser, `/api/cip-index`, reconciliation rules, dev middleware) | `architecture.md` → *Key Abstractions* (Official catalogue cross-reference) |
| Responsive breakpoints, bottom-sheet logic, or mobile graph split-pane | `architecture.md` → *Responsive* |
| Function-style conventions (naming, phase grouping, comments) | `docs/code-style.md` |
| A subsystem documented nowhere yet | Add a new `docs/<topic>.md` and link it from `architecture.md` |

When in doubt, prefer adding a new sub-doc under `docs/` and linking from the index — keep `architecture.md` scannable.

## Testing

<!-- Define what to test, how to test it, and what not to bother with -->

- **Framework:** Vitest + React Testing Library
- **Run tests:** `pnpm test`
- **What to test:** Business logic, API integrations, component behavior
- **What not to test:** Styling, third-party library internals, trivial getters/setters
- **Coverage:** Aim for meaningful coverage, not a number. Cover the paths that matter.

## Commit Standards

Use [Conventional Commits](https://www.conventionalcommits.org/):

**Format:** `type(scope): subject`

- **Scope** is optional: `feat: add login` and `feat(auth): add login` are both valid
- **Subject** uses imperative mood, lowercase after the colon, no trailing period
- **Body** (optional): separated by a blank line, explains *what* and *why*

**Prefixes:**

| Prefix | Purpose |
|--------|---------|
| `feat` | New feature |
| `fix` | Bug fix |
| `chore` | Maintenance, dependencies, config |
| `docs` | Documentation only |
| `refactor` | Code change that neither fixes a bug nor adds a feature |
| `test` | Adding or updating tests |
| `style` | Formatting, whitespace, semicolons |
| `ci` | CI/CD pipeline changes |
| `perf` | Performance improvement |
| `build` | Build system or external dependencies |
| `revert` | Reverts a previous commit |
| `wip` | Work in progress (avoid on main) |
| `release` | Release-related changes |

## PR Workflow

- Every PR must reference an issue (`Closes #`)

  > No related issue? Use `No related issue.` as the first line of the Summary section.

- Mirror the issue's acceptance criteria in the PR
- Self-review your diff before requesting peer review
- Keep PRs small and focused -- one issue, one PR
- PR titles use the same conventional commit format (`feat: add user dashboard`)
- Use `/sdlc:create-pr` to create PRs -- it reads the template and fills every section automatically

## Label Conventions

GitHub form dropdowns (like the Priority field in issue templates) only work through the web UI. When issues are created via `gh` CLI or REST API, dropdown values become unstructured body text -- not queryable, not consistent. **Labels are the API-reliable mechanism for structured metadata.**

**Priority** (bugs, features, and epics):

| Label | Description |
|-------|-------------|
| `priority: critical` | Blocking work, system down, or security issue |
| `priority: high` | Must be addressed in current sprint |
| `priority: medium` | Should be addressed soon |
| `priority: low` | Nice to have, can wait |

Labels are queryable: `gh issue list --label "priority: high"`.

The `/sdlc:issue` skill applies these labels automatically when creating issues via CLI. Bug, feature, and epic templates include a Priority dropdown for web UI users, but labels are the source of truth for programmatic workflows.

## Guardrails

- Do not commit secrets, API keys, or credentials
- Do not modify CI/CD pipelines without team review
- Do not skip tests or linting to make a build pass
- When in doubt, ask -- don't assume

## Change Strategy

- Prefer small, focused diffs over broad refactors
- Preserve existing UX unless the task explicitly changes it
- Avoid introducing new patterns when a project pattern already exists
- Update docs only when behavior or workflow changes

## Validation Checklist

Run before declaring any task done:

- `pnpm lint`
- `pnpm typecheck`
- `pnpm test`
- `pnpm build` (when the change can affect the runtime bundle)
- **Docs check:** if the change touched anything in the *Doc-maintenance rule* table above, the matching doc has been updated.

## References

<!-- Links to external documentation the agent should consult when working
     on this project. Keeps the agent grounded in current APIs rather than
     stale training data. -->

- [Project docs](https://github.com/canton-foundation/cips) <!-- replace URL and description -->
