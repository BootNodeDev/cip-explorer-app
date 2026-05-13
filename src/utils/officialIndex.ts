import type { Cip } from "./types";

// Parses docs.canton.network/overview/reference/cip-index.md — one
// `## <Category> CIPs` heading per section, table rows per CIP.

export interface OfficialIndexEntry {
  num: number;
  section: string;
  title: string;
  status: string;
  githubUrl: string;
}

const SECTION_RE = /^##\s+(.+?)\s*$/gm;
const ROW_RE =
  /\|\s*\[CIP-(\d{4})\]\(([^)]+)\)\s*\|\s*([^|]+?)\s*\|\s*([A-Za-z][A-Za-z ]*?)\s*\|/g;

function sectionForOffset(
  markers: ReadonlyArray<{ index: number; name: string }>,
  offset: number,
): string | null {
  let active: string | null = null;
  for (const marker of markers) {
    if (marker.index > offset) break;
    active = marker.name;
  }
  return active;
}

function normalizeSectionName(raw: string): string {
  return raw.replace(/\s+CIPs\s*$/i, "").trim();
}

export function parseOfficialIndexMarkdown(
  source: string,
): OfficialIndexEntry[] {
  if (!source) return [];

  const sectionMarkers: Array<{ index: number; name: string }> = [];
  let sectionMatch: RegExpExecArray | null = SECTION_RE.exec(source);
  while (sectionMatch !== null) {
    sectionMarkers.push({
      index: sectionMatch.index,
      name: normalizeSectionName(sectionMatch[1] ?? ""),
    });
    sectionMatch = SECTION_RE.exec(source);
  }
  SECTION_RE.lastIndex = 0;

  const byNum = new Map<number, OfficialIndexEntry>();
  let rowMatch: RegExpExecArray | null = ROW_RE.exec(source);
  while (rowMatch !== null) {
    const num = parseInt(rowMatch[1] ?? "", 10);
    const githubUrl = (rowMatch[2] ?? "").trim();
    const title = (rowMatch[3] ?? "").trim();
    const status = (rowMatch[4] ?? "").trim();
    const section = sectionForOffset(sectionMarkers, rowMatch.index);

    if (Number.isFinite(num) && section !== null && title && status) {
      byNum.set(num, { num, section, title, status, githubUrl });
    }
    rowMatch = ROW_RE.exec(source);
  }
  ROW_RE.lastIndex = 0;

  return Array.from(byNum.values()).sort((a, b) => a.num - b.num);
}

const STORAGE_KEY = "cip-explorer.official-index.v1";
const ENDPOINT = "/api/cip-index";

export interface OfficialIndex {
  entries: OfficialIndexEntry[];
  fetchedAt: string;
}

interface ApiResponse {
  entries?: OfficialIndexEntry[];
  fetchedAt?: string;
  error?: string;
}

export function loadCachedOfficialIndex(): OfficialIndex | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OfficialIndex>;
    if (
      !Array.isArray(parsed.entries) ||
      typeof parsed.fetchedAt !== "string"
    ) {
      return null;
    }
    return { entries: parsed.entries, fetchedAt: parsed.fetchedAt };
  } catch (_e) {
    return null;
  }
}

function saveCachedOfficialIndex(index: OfficialIndex): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(index));
  } catch (_e) {
    // quota or unavailable storage — index stays in-memory for this session
  }
}

// Never throws; null on any failure so callers don't need try/catch.
export async function fetchOfficialIndex(): Promise<OfficialIndex | null> {
  try {
    const response = await fetch(ENDPOINT);
    if (!response.ok) return null;
    const body = (await response.json()) as ApiResponse;
    if (!body.entries || !body.fetchedAt || body.error) return null;
    const index: OfficialIndex = {
      entries: body.entries,
      fetchedAt: body.fetchedAt,
    };
    saveCachedOfficialIndex(index);
    return index;
  } catch (_e) {
    return null;
  }
}

// Fresh fetch; falls back to cache on network failure.
export async function loadOfficialIndex(): Promise<OfficialIndex | null> {
  const cached = loadCachedOfficialIndex();
  const fresh = await fetchOfficialIndex();
  return fresh ?? cached;
}

export function indexByNum(
  index: OfficialIndex | null,
): Map<number, OfficialIndexEntry> {
  const map = new Map<number, OfficialIndexEntry>();
  if (!index) return map;
  for (const entry of index.entries) map.set(entry.num, entry);
  return map;
}

// Catalogue wins on status/type/group for the CIPs it lists; others pass through.
export function reconcileWithOfficialIndex(
  cips: Cip[],
  index: OfficialIndex | null,
): Cip[] {
  const byNum = indexByNum(index);
  if (byNum.size === 0) return cips;

  return cips.map((cip) => {
    const entry = byNum.get(cip.num);
    if (!entry) return cip;
    return {
      ...cip,
      status: entry.status,
      type: entry.section,
      group: entry.section,
      officialIndex: {
        section: entry.section,
        status: entry.status,
      },
    };
  });
}
