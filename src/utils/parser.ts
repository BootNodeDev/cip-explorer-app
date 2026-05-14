// Pure parsing helpers for Canton Improvement Proposal markdown documents.
// No I/O — given a markdown string, returns a structured CIP object.

import { captureGroups } from "./regex";
import type { Cip, CipRefs } from "./types";

// Heterogenous because YAML/`<pre>` front-matter mixes scalars and lists for
// the same key across the corpus; normalization happens at the
// `parseCIPMarkdown` boundary.
type MetaValue = string | string[];
type Meta = Record<string, MetaValue>;

interface FrontMatter {
  meta: Meta;
  body: string;
  preHeading?: string;
}

// Optional parenthesised suffix lets "Author(s):" parse as its own key.
const KEY_LINE_RE = /^\s*([A-Za-z][A-Za-z0-9_-]*(?:\([^)]*\))?)\s*:\s*(.*)$/;
const HEADING_LINE_RE = /^#{1,6}\s+(.+?)\s*$/m;
const CIP_TITLE_PREFIX_RE = /^CIP[\s-]*\d+\s*[:\-—]?\s*/i;
const CIP_REF_RE = /\bcip[-_\s]?0*(\d{1,4})\b/gi;
const PRE_BLOCK_MAX_OFFSET = 2000;

// Canton CIPs lead with a `<pre>` block of "Key: value" lines; legacy ones
// use YAML `---` fences instead. A handful (e.g. cip-0090) write the
// front-matter as a run of bold-markdown key lines (`**Key:** value`),
// handled by the last fallback.
function parseFrontMatter(markdown: string): FrontMatter {
  const source = markdown.replace(/^﻿/, "").replace(/^\s+/, "");

  return (
    tryPreBlock(source) ??
    tryYamlFrontMatter(source) ??
    tryOrphanedPreClose(source) ??
    tryBoldKeyBlock(source) ?? { meta: {}, body: source }
  );
}

function tryPreBlock(source: string): FrontMatter | null {
  const preMatch = source.match(/<pre>([\s\S]*?)<\/pre>/i);
  if (
    !preMatch ||
    preMatch.index === undefined ||
    preMatch.index >= PRE_BLOCK_MAX_OFFSET
  ) {
    return null;
  }

  const block = preMatch[1] ?? "";
  const body = source
    .slice(preMatch.index + preMatch[0].length)
    .replace(/^\s*\n+/, "");

  return {
    meta: parseKVBlock(block),
    body,
    preHeading: source.slice(0, preMatch.index),
  };
}

// Fallback for upstream CIPs (e.g. cip-0095) that ship a closing `</pre>`
// without a matching open; treat the slice between the orphaned close and
// the next `</pre>` as the K:V block.
function tryOrphanedPreClose(source: string): FrontMatter | null {
  const firstClose = source.search(/<\/pre>/i);
  if (firstClose === -1 || firstClose >= PRE_BLOCK_MAX_OFFSET) return null;
  if (source.slice(0, firstClose).search(/<pre>/i) !== -1) return null;

  const afterClose = firstClose + "</pre>".length;
  const tail = source.slice(afterClose);
  const secondCloseInTail = tail.search(/<\/pre>/i);
  const blockText =
    secondCloseInTail === -1 ? tail : tail.slice(0, secondCloseInTail);

  if (!/^[A-Za-z][A-Za-z0-9_-]*\s*:/m.test(blockText.trim())) return null;

  const meta = parseKVBlock(blockText);
  if (Object.keys(meta).length === 0) return null;

  const bodyStart =
    secondCloseInTail === -1
      ? source.length
      : afterClose + secondCloseInTail + "</pre>".length;
  const body = source.slice(bodyStart).replace(/^\s*\n+/, "");

  return { meta, body };
}

// Bold-markdown front-matter (cip-0090 shape: `**Key:** value` lines,
// with the colon optionally outside the bold). Bounded by the next
// heading or non-matching line so bold prose can't masquerade as keys.
const BOLD_KEY_INSIDE_RE =
  /^\*\*([A-Za-z][A-Za-z0-9_-]*(?:\([^)]*\))?)\s*:\*\*\s*(.*?)\s*$/;
const BOLD_KEY_OUTSIDE_RE =
  /^\*\*([A-Za-z][A-Za-z0-9_-]*(?:\([^)]*\))?)\*\*\s*:\s*(.*?)\s*$/;

function stripBoldKey(line: string): string | null {
  const inside = line.match(BOLD_KEY_INSIDE_RE);
  if (inside?.[1] !== undefined && inside[2] !== undefined) {
    return `${inside[1]}: ${inside[2]}`;
  }
  const outside = line.match(BOLD_KEY_OUTSIDE_RE);
  if (outside?.[1] !== undefined && outside[2] !== undefined) {
    return `${outside[1]}: ${outside[2]}`;
  }
  return null;
}

function tryBoldKeyBlock(source: string): FrontMatter | null {
  const lines = source.split("\n");
  let cursor = 0;
  const skipBlank = (): void => {
    while (cursor < lines.length && (lines[cursor] ?? "").trim() === "") {
      cursor++;
    }
  };

  skipBlank();
  let preHeading: string | undefined;
  if (cursor < lines.length && /^#\s+/.test(lines[cursor] ?? "")) {
    preHeading = lines[cursor];
    cursor++;
  }
  skipBlank();

  if (
    cursor >= lines.length ||
    stripBoldKey((lines[cursor] ?? "").trim()) === null
  ) {
    return null;
  }

  const stripped: string[] = [];
  let lastWasKey = false;
  while (cursor < lines.length) {
    const rawLine = (lines[cursor] ?? "").trim();

    if (rawLine === "") {
      // Blank line is OK iff the next non-blank is another bold-key.
      let probeIndex = cursor + 1;
      while (
        probeIndex < lines.length &&
        (lines[probeIndex] ?? "").trim() === ""
      ) {
        probeIndex++;
      }
      if (probeIndex >= lines.length) {
        break;
      }

      const nextLine = (lines[probeIndex] ?? "").trim();
      if (/^#{1,6}\s+/.test(nextLine) || stripBoldKey(nextLine) === null) {
        break;
      }

      stripped.push("");
      cursor++;
      continue;
    }

    if (/^#{1,6}\s+/.test(rawLine)) {
      break;
    }

    const keyValueLine = stripBoldKey(rawLine);
    if (keyValueLine !== null) {
      stripped.push(keyValueLine);
      lastWasKey = true;
      cursor++;
      continue;
    }

    // Continuation of the previous key; without one, we've left the block.
    if (!lastWasKey) {
      break;
    }
    stripped.push(rawLine);
    cursor++;
  }

  const meta = parseKVBlock(stripped.join("\n"));
  if (Object.keys(meta).length === 0) {
    return null;
  }

  const body = lines
    .slice(cursor)
    .join("\n")
    .replace(/^\s*\n+/, "");
  return { meta, body, preHeading };
}

function tryYamlFrontMatter(source: string): FrontMatter | null {
  if (!source.startsWith("---")) return null;

  const end = source.indexOf("\n---", 3);
  if (end === -1) return null;

  const yaml = source.slice(3, end).trim();
  const body = source.slice(end + 4).replace(/^\s*\n/, "");

  return { meta: parseKVBlock(yaml), body };
}

// A line is a NEW key when it matches `key:`; anything else is a continuation
// of the previous key (Canton's multi-line author lists rely on this).
// Stateful iteration with a mutating Meta accumulator: a spread-per-line
// reduce would be quadratic in the number of keys.
function parseKVBlock(text: string): Meta {
  const meta: Meta = {};
  let currentKey: string | null = null;

  for (const rawLine of text.split("\n")) {
    const line = rawLine.replace(/\r$/, "").replace(/\t/g, "  ");

    if (!line.trim()) {
      currentKey = null;
      continue;
    }
    if (line.trim().startsWith("#")) continue;

    const captures = captureGroups(KEY_LINE_RE, line, 2);
    if (captures) {
      const [key, value] = captures;
      currentKey = key.toLowerCase().trim();
      meta[currentKey] = parseValue(value.trim());
    } else if (currentKey) {
      appendContinuation(meta, currentKey, line);
    }
  }

  return flattenSingleValueArrays(meta);
}

// `["x"]` collapses to `"x"`; `["x", "y"]` collapses to `"x, y"` so callers
// don't have to branch on both shapes for fields that are usually scalar.
function flattenSingleValueArrays(meta: Meta): Meta {
  return Object.fromEntries(
    Object.entries(meta).map(([key, value]) => {
      if (!Array.isArray(value)) return [key, value];
      if (value.length === 1 && value[0] !== undefined) return [key, value[0]];
      return [key, value.join(", ")];
    }),
  );
}

function parseValue(value: string): MetaValue {
  if (value === "" || value === "|" || value === ">") return "";

  if (value.startsWith("[") && value.endsWith("]")) {
    return value
      .slice(1, -1)
      .split(",")
      .map((token) => stripQuotes(token.trim()))
      .filter(Boolean);
  }

  return stripQuotes(value);
}

function appendContinuation(meta: Meta, key: string, line: string): void {
  const value = stripQuotes(line.trim().replace(/^-\s+/, ""));
  const existing = meta[key];

  if (Array.isArray(existing)) {
    existing.push(value);
  } else if (existing) {
    meta[key] = [existing, value];
  } else {
    meta[key] = [value];
  }
}

function stripQuotes(value: string): string {
  const first = value[0];
  const last = value[value.length - 1];
  if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
    return value.slice(1, -1);
  }
  return value;
}

// Hard refs come from the front-matter, falling back to line-anchored body
// matches (so prose like "the design requires X" doesn't false-match).
// Anything else CIP-shaped in the prose becomes a mention.
function extractRefs(meta: Meta, body: string, selfNum: number): CipRefs {
  const refs = readRefsFromMeta(meta);
  fillEmptyRefsFromBody(refs, body);
  refs.mentions = findProseMentions(body, refs, selfNum);
  return refs;
}

function readRefsFromMeta(meta: Meta): CipRefs {
  return {
    requires: toNumArr(meta.requires),
    replaces: toNumArr(meta.replaces),
    "replaced-by": toNumArr(meta["replaced-by"] || meta["superseded-by"]),
    obsoletes: toNumArr(meta.obsoletes),
    mentions: [],
  };
}

const BODY_REF_PATTERNS: Array<[keyof CipRefs, RegExp]> = [
  ["requires", /^[ \t]*requires:[ \t]*([^\n]+)/im],
  ["replaces", /^[ \t]*replaces:[ \t]*([^\n]+)/im],
  [
    "replaced-by",
    /^[ \t]*(?:replaced[\s-]by|superseded[\s-]by):[ \t]*([^\n]+)/im,
  ],
];

function fillEmptyRefsFromBody(refs: CipRefs, body: string): void {
  for (const [kind, pattern] of BODY_REF_PATTERNS) {
    if (refs[kind].length) continue;

    const captures = captureGroups(pattern, body, 1);
    if (captures) {
      refs[kind] = parseRefList(captures[0]);
    }
  }
}

// Mentions exclude self and anything already typed as a stronger relation,
// so each pair surfaces only at its strongest semantic level.
function findProseMentions(
  body: string,
  refs: CipRefs,
  selfNum: number,
): number[] {
  const stronger = new Set<number>([
    ...refs.requires,
    ...refs.replaces,
    ...refs["replaced-by"],
    ...refs.obsoletes,
  ]);

  const candidates = new Set<number>();
  for (const match of body.matchAll(CIP_REF_RE)) {
    const captured = match[1];
    if (captured === undefined) continue;

    const cipNumber = parseInt(captured, 10);
    if (!Number.isFinite(cipNumber)) continue;

    candidates.add(cipNumber);
  }

  const excluded = stronger.union(new Set([selfNum]));
  return Array.from(candidates.difference(excluded)).sort((a, b) => a - b);
}

function toNumArr(value: MetaValue | undefined | null): number[] {
  if (!value) return [];

  if (Array.isArray(value)) {
    return dedupeSorted(value.flatMap((item) => toNumArr(item)));
  }

  return parseRefList(String(value));
}

// Accepts three token shapes: CIP-prefixed ("CIP-0042"), pure digits
// ("0042"), and digits-prefix ("0082-Establish a 5% Fund"). Bare digits
// glued to non-digit suffixes ("5%", "v2") are rejected — without a CIP
// prefix, they're more likely unrelated text than a reference.
function parseRefList(text: string): number[] {
  if (!text) return [];

  const seen = new Set<number>();

  // Pass 1: CIP-prefixed references anywhere in the string.
  for (const match of text.matchAll(CIP_REF_RE)) {
    const captured = match[1];
    if (captured === undefined) continue;

    const cipNumber = parseInt(captured, 10);
    if (Number.isFinite(cipNumber)) seen.add(cipNumber);
  }

  // Pass 2: bare digit tokens like "0042" or "0082-Title text".
  for (const token of text.split(/[,\s]+/)) {
    if (!token) continue;

    const captures =
      captureGroups(/^0*(\d{1,4})$/, token, 1) ??
      captureGroups(/^0*(\d{1,4})-\D/, token, 1);
    if (!captures) continue;

    const cipNumber = parseInt(captures[0], 10);
    if (Number.isFinite(cipNumber)) seen.add(cipNumber);
  }

  return dedupeSorted(Array.from(seen));
}

function dedupeSorted(nums: number[]): number[] {
  return Array.from(new Set(nums.filter((n) => Number.isFinite(n)))).sort(
    (a, b) => a - b,
  );
}

// Single-token form retained for the test suite.
function parseRef(input: unknown): number | null {
  if (input == null) return null;

  const captures = captureGroups(/(\d{1,4})/, String(input), 1);
  return captures ? parseInt(captures[0], 10) : null;
}

function deriveTitle(meta: Meta, body: string, preHeading?: string): string {
  const rawTitle = meta.title;
  const metaTitle = (typeof rawTitle === "string" && rawTitle.trim()) || "";

  if (metaTitle && !/^cip[\s-]*\d+\s*$/i.test(metaTitle)) {
    return metaTitle.replace(CIP_TITLE_PREFIX_RE, "").trim();
  }

  for (const source of [preHeading, body]) {
    if (!source) continue;
    const captures = captureGroups(HEADING_LINE_RE, source, 1);
    if (!captures) continue;

    const stripped = captures[0].replace(CIP_TITLE_PREFIX_RE, "").trim();
    if (stripped) return stripped;
  }

  return metaTitle || "(untitled)";
}

// Layer is Canton's primary taxonomy; many CIPs only fill Type, so the
// fallback chain is layer → type → "Other".
function normalizeLayer(
  layer: MetaValue | undefined | null,
  type: MetaValue | undefined | null,
): string {
  const layerString = typeof layer === "string" ? layer.trim() : "";
  if (layerString) return layerString;

  const typeString = typeof type === "string" ? type.trim() : "";
  if (typeString) return typeString;

  return "Other";
}

function metaString(value: MetaValue | undefined): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.join(", ");
  return "";
}

// Every field of the returned Cip is non-undefined, so consumers can
// dot-access freely. Rejects non-integer or negative `num` at runtime.
export function parseCIPMarkdown(num: number, md: string): Cip {
  if (!Number.isInteger(num) || num < 0) {
    throw new TypeError(
      `parseCIPMarkdown: expected non-negative integer num, got ${num}`,
    );
  }

  if (typeof md !== "string") {
    throw new TypeError(
      `parseCIPMarkdown: expected string md, got ${typeof md}`,
    );
  }

  const { meta, body, preHeading } = parseFrontMatter(md);
  const refs = extractRefs(meta, body, num);

  return {
    num,
    id: `cip-${String(num).padStart(4, "0")}`,
    title: deriveTitle(meta, body, preHeading),
    author: metaString(meta.author) || metaString(meta.authors),
    type: metaString(meta.type),
    status: metaString(meta.status),
    layer: metaString(meta.layer),
    category: metaString(meta.category),
    group: normalizeLayer(meta.layer, meta.type),
    sourceLinks: [],
    created: metaString(meta.created),
    body,
    refs,
    raw: md,
  };
}

export {
  deriveTitle,
  extractRefs,
  normalizeLayer,
  parseFrontMatter,
  parseKVBlock,
  parseRef,
  parseRefList,
  toNumArr,
};
