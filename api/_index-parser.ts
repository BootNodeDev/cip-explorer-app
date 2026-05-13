// Parses docs.canton.network/overview/reference/cip-index.md — one
// `## <Category> CIPs` heading per section, table rows per CIP.
// Lives under api/ so the Vercel Function can import it without
// crossing into src/ (which isn't bundled into the lambda).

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
