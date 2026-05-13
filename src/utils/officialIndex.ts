import type { Cip } from "./types";

export interface OfficialIndexEntry {
  num: number;
  section: string;
  title: string;
  status: string;
  githubUrl: string;
}

export interface OfficialIndex {
  entries: OfficialIndexEntry[];
  fetchedAt: string;
}

const STORAGE_KEY = "cip-explorer.official-index.v1";
const ENDPOINT = "/api/cip-index";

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
    /* quota */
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
