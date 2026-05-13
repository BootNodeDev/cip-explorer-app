// Shared types for CIP data and UI state.

export type RefKind =
  | "requires"
  | "replaces"
  | "replaced-by"
  | "obsoletes"
  | "mentions";

export interface CipRefs {
  requires: number[];
  replaces: number[];
  "replaced-by": number[];
  obsoletes: number[];
  mentions: number[];
}

export interface SourceLink {
  // Human-readable label as written in the original markdown bullet, e.g.
  // "CIP text", "Vote".
  label: string;
  // Absolute URL the link points to. Relative paths in the markdown
  // (e.g. /cip-0001/...) are resolved to GitHub blob URLs by fetcher.ts
  // so opening them shows the file in the browser instead of forcing
  // a download.
  href: string;
}

export interface Cip {
  num: number;
  id: string;
  title: string;
  author: string;
  type: string;
  status: string;
  layer: string;
  category: string;
  group: string;
  created: string;
  body: string;
  refs: CipRefs;
  raw: string;
  // Bullet links from the original stub markdown (legacy CIPs that
  // ship as a thin pointer-to-PDF). Empty for structured CIPs.
  sourceLinks: SourceLink[];
  // Present when the CIP is in the docs.canton.network catalogue;
  // status/type/group on the parent Cip already reflect those values.
  officialIndex?: OfficialIndexInfo;
}

export interface OfficialIndexInfo {
  section: string;
  status: string;
}

export interface FetchError {
  path: string;
  error: string;
}

export interface FetchResult {
  cips: Cip[];
  errors: FetchError[];
  fetchedAt: string;
}

export type FetchPhase = "init" | "listing" | "fetching";

export interface FetchProgress {
  phase: FetchPhase;
  total: number;
  done: number;
}

export type FetchProgressCallback = (progress: FetchProgress) => void;
