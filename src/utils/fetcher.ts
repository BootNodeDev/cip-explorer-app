// GitHub fetcher for the configured CIP repository (see src/utils/config.ts).
// Lists CIP directories at the repo root, fetches each .md, and parses it.

import * as v from "valibot";
import legacyData from "../data/legacy-bodies.json";
import { REPO_API_BASE, REPO_HTML_URL, REPO_RAW_BASE } from "./config";
import { parseCIPMarkdown } from "./parser";
import { TreeResponseSchema } from "./schemas";
import type {
  Cip,
  FetchError,
  FetchProgressCallback,
  FetchResult,
  SourceLink,
} from "./types";

// Chunked fetch keeps us under GitHub's anonymous rate limit while still
// saturating typical broadband.
const FETCH_CHUNK = 8;

// Pre-extracted PDF text for legacy stub CIPs (cip-0001…cip-0042 mostly).
// Their `.md` files have full structured front-matter but the proposal body
// lives in a companion PDF; `pnpm extract:legacy` runs pdf-parse offline,
// the result ships as static JSON deduped by content SHA.
interface LegacyPdf {
  body: string;
  pages: number;
}
interface LegacyStub {
  pdf: string;
  bundle: number[];
}
const LEGACY = legacyData as {
  pdfs: Record<string, LegacyPdf>;
  stubs: Record<string, LegacyStub>;
};

// Stub markdown bodies in the corpus are 159–505 bytes; anything larger we
// treat as authored content and don't augment.
const STUB_BYTES = 600;

function augmentWithLegacyBody(num: number, source: string): string {
  if (source.length >= STUB_BYTES) return source;

  const stub = LEGACY.stubs[String(num)];
  if (!stub) return source;

  const pdf = LEGACY.pdfs[stub.pdf];
  if (!pdf) return source;

  return `${source}\n\n---\n\n${pdf.body}\n`;
}

const BULLET_LINK_RE = /^\*[ \t]+\[([^\]]+)\]\((\S+)\)/gm;

// Surfaces stub-page bullet links above the tabs in the detail panel.
// Relative paths are resolved against the GitHub blob URL so a click opens
// the file in the browser instead of forcing a download from
// raw.githubusercontent.com.
function extractSourceLinks(source: string): SourceLink[] {
  return Array.from(source.matchAll(BULLET_LINK_RE))
    .map((match): SourceLink | null => {
      const label = (match[1] ?? "").trim();
      const rawHref = (match[2] ?? "").trim();
      if (!label || !rawHref) return null;
      const href = rawHref.startsWith("/")
        ? `${REPO_HTML_URL}/blob/main${rawHref}`
        : rawHref;
      return { label, href };
    })
    .filter((link): link is SourceLink => link !== null);
}

// Postcondition: returned cips are sorted by num; partial failures surface
// in `errors` rather than throwing.
export async function fetchAllCIPs(
  onProgress?: FetchProgressCallback,
): Promise<FetchResult> {
  if (onProgress != null && typeof onProgress !== "function") {
    throw new TypeError(
      `fetchAllCIPs: onProgress must be a function or omitted, got ${typeof onProgress}`,
    );
  }

  const treeResponse = await fetch(
    `${REPO_API_BASE}/git/trees/main?recursive=0`,
  );

  if (!treeResponse.ok) {
    throw new Error(
      `GitHub API: ${treeResponse.status} ${treeResponse.statusText}`,
    );
  }

  const tree = v.parse(TreeResponseSchema, await treeResponse.json());
  const cipDirs = tree.tree
    .filter((entry) => entry.type === "tree" && /^cip-\d{4}$/.test(entry.path))
    .sort((a, b) => a.path.localeCompare(b.path));

  if (onProgress) {
    onProgress({ phase: "listing", total: cipDirs.length, done: 0 });
  }

  const results: Cip[] = [];
  const errors: FetchError[] = [];
  let done = 0;

  for (
    let chunkStart = 0;
    chunkStart < cipDirs.length;
    chunkStart += FETCH_CHUNK
  ) {
    const batch = cipDirs.slice(chunkStart, chunkStart + FETCH_CHUNK);
    const settled = await Promise.allSettled(batch.map(fetchAndParseDir));

    settled.forEach((result, indexInBatch) => {
      done++;

      if (result.status === "fulfilled") {
        results.push(result.value);
        return;
      }

      const dirEntry = batch[indexInBatch];
      if (!dirEntry) return;

      const reason = result.reason as { message?: string } | undefined;
      errors.push({
        path: dirEntry.path,
        error: reason?.message || String(result.reason),
      });
    });

    if (onProgress) {
      onProgress({ phase: "fetching", total: cipDirs.length, done });
    }
  }

  results.sort((a, b) => a.num - b.num);
  return { cips: results, errors, fetchedAt: new Date().toISOString() };
}

async function fetchAndParseDir(dirEntry: { path: string }): Promise<Cip> {
  const num = parseInt(dirEntry.path.slice(4), 10);
  const url = `${REPO_RAW_BASE}/${dirEntry.path}/${dirEntry.path}.md`;

  const response = await fetch(url);
  if (!response.ok) throw new Error(`${dirEntry.path}: ${response.status}`);

  const original = await response.text();
  // Source links are extracted from the original stub only; running it
  // after augmentation would also pick up bullet links inside the PDF text.
  const sourceLinks =
    original.length < STUB_BYTES ? extractSourceLinks(original) : [];
  const augmented = augmentWithLegacyBody(num, original);
  const cip = parseCIPMarkdown(num, augmented);
  return { ...cip, sourceLinks };
}
