// Valibot schemas for boundaries where untrusted JSON enters the app:
//   1. GitHub trees API response (fetcher.ts)
//   2. localStorage cache hydration (App.tsx)
// Internal types are TS-only — no runtime check is needed for data we
// constructed ourselves.

import * as v from "valibot";

// GitHub `git/trees` returns many fields beyond what we use; the schema
// keeps only what we read. Unknown keys are stripped by Valibot's object
// behaviour, which is fine — we don't want stray fields propagating.
export const TreeEntrySchema = v.object({
  path: v.string(),
  type: v.string(),
});

export const TreeResponseSchema = v.object({
  tree: v.optional(v.array(TreeEntrySchema), []),
});

// Cache shape. Defaults are generous on purpose: older serialised caches
// may lack `mentions`, `errors`, etc. — fill in empties rather than rejecting
// the whole cache and forcing a refetch on every minor schema bump.
const CipRefsSchema = v.object({
  requires: v.optional(v.array(v.number()), []),
  replaces: v.optional(v.array(v.number()), []),
  "replaced-by": v.optional(v.array(v.number()), []),
  obsoletes: v.optional(v.array(v.number()), []),
  mentions: v.optional(v.array(v.number()), []),
});

const EMPTY_REFS = {
  requires: [],
  replaces: [],
  "replaced-by": [],
  obsoletes: [],
  mentions: [],
} as const;

const SourceLinkSchema = v.object({
  label: v.string(),
  href: v.string(),
});

const OfficialIndexInfoSchema = v.object({
  section: v.string(),
  status: v.string(),
});

const CipSchema = v.object({
  num: v.number(),
  id: v.string(),
  title: v.string(),
  author: v.optional(v.string(), ""),
  type: v.optional(v.string(), ""),
  status: v.optional(v.string(), ""),
  layer: v.optional(v.string(), ""),
  category: v.optional(v.string(), ""),
  group: v.optional(v.string(), ""),
  created: v.optional(v.string(), ""),
  body: v.optional(v.string(), ""),
  refs: v.optional(CipRefsSchema, () => ({ ...EMPTY_REFS })),
  raw: v.optional(v.string(), ""),
  sourceLinks: v.optional(v.array(SourceLinkSchema), []),
  officialIndex: v.optional(OfficialIndexInfoSchema),
});

const FetchErrorSchema = v.object({
  path: v.string(),
  error: v.string(),
});

export const FetchResultSchema = v.object({
  cips: v.array(CipSchema),
  errors: v.optional(v.array(FetchErrorSchema), []),
  fetchedAt: v.optional(v.string(), ""),
});

export type TreeResponse = v.InferOutput<typeof TreeResponseSchema>;
export type ValidatedFetchResult = v.InferOutput<typeof FetchResultSchema>;
