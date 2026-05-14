// Shared scraping helpers for the forum edge functions. No jsdom — edge
// runtime has a ~1MB bundle ceiling and a 50ms cold-start budget that
// jsdom blows past on its own. Regex + a hand-rolled balanced-div extractor
// covers every field we need from a groups.io message page.
//
// File starts with `_` so Vercel's filesystem router ignores it as a route.
// Both `api/forum-snapshot.ts` and `api/forum-message.ts` import from here.

export const HOST = "https://lists.sync.global";

export const GROUPS = [
  { slug: "globalSyncForum", label: "Forum" },
  { slug: "cip-announce", label: "Announce" },
] as const;

export type GroupSlug = (typeof GROUPS)[number]["slug"];

const UA =
  "Mozilla/5.0 (compatible; cip-explorer-app/0.1; +https://github.com/canton-foundation/cips)";

// Matches CIP-0056, CIP 56, CIP56, CIP#56, cip-1. Word-boundary anchored so
// "encipher" doesn't match. Captures the number; leading zeros stripped.
// Kept in sync with src/utils/forumMentions.ts — change in both places.
const CIP_REF_RE = /\bCIP[\s#-]*0*(\d+)\b/gi;

export function extractCipRefs(text: string): number[] {
  const found = new Set<number>();
  for (const match of text.matchAll(CIP_REF_RE)) {
    const captured = match[1];
    if (captured === undefined) continue;
    const num = parseInt(captured, 10);
    if (Number.isFinite(num) && num > 0) found.add(num);
  }
  return [...found].sort((a, b) => a - b);
}

export interface ForumMessageIndex {
  id: number;
  group: GroupSlug;
  url: string;
  subject: string;
  topicSlug: string | null;
  topicId: number | null;
  author: string;
  publishedAt: string | null;
  isReply: boolean;
  // Plain-text body. Shipped in the snapshot so the Forum-view search can
  // match against full posts, not just a preview. Bigger response (~5x)
  // but the bodies are already scraped — truncating was a false economy.
  bodyText: string;
  cipRefs: number[];
}

// --- HTTP -----------------------------------------------------------------

export async function fetchText(
  url: string,
  signal?: AbortSignal,
): Promise<{ status: number; body: string | null }> {
  const res = await fetch(url, {
    headers: { "User-Agent": UA },
    signal,
  });
  if (!res.ok) return { status: res.status, body: null };
  const body = await res.text();
  return { status: 200, body };
}

// --- Parsing --------------------------------------------------------------

// Extract a balanced <div>...</div> region starting at `openTagIdx` (the
// index of the opening '<' of the outer div). Returns the *inner* HTML, or
// null if no balanced close is found. Handles nested <div> arbitrarily deep,
// which `String.indexOf('</div>')` alone cannot.
function extractBalancedDiv(html: string, openTagIdx: number): string | null {
  const afterOpen = html.indexOf(">", openTagIdx);
  if (afterOpen === -1) return null;
  const bodyStart = afterOpen + 1;

  let i = bodyStart;
  let depth = 1;
  while (i < html.length && depth > 0) {
    const nextOpen = html.indexOf("<div", i);
    const nextClose = html.indexOf("</div>", i);
    if (nextClose === -1) return null;
    if (nextOpen !== -1 && nextOpen < nextClose) {
      depth++;
      i = nextOpen + 4;
    } else {
      depth--;
      if (depth === 0) return html.slice(bodyStart, nextClose);
      i = nextClose + 6;
    }
  }
  return null;
}

// HTML → readable plain text. Block-level tags become line breaks, inline
// tags collapse to spaces. Aggressive enough that the result is searchable
// and renderable as monospace prose; cheap enough to run on the edge for
// every message without pulling in a markdown converter.
export function htmlToText(html: string): string {
  let s = html;
  s = s.replace(/<style[\s\S]*?<\/style>/gi, "");
  s = s.replace(/<script[\s\S]*?<\/script>/gi, "");
  s = s.replace(/<br\s*\/?>/gi, "\n");
  s = s.replace(/<\/(p|div|li|h[1-6]|blockquote|tr)>/gi, "\n");
  s = s.replace(/<li[^>]*>/gi, "• ");
  s = s.replace(/<[^>]+>/g, "");
  s = s.replace(/&nbsp;/g, " ");
  s = s.replace(/&amp;/g, "&");
  s = s.replace(/&lt;/g, "<");
  s = s.replace(/&gt;/g, ">");
  s = s.replace(/&quot;/g, '"');
  s = s.replace(/&#39;|&apos;/g, "'");
  s = s.replace(/&#x([0-9a-f]+);/gi, (_, h: string) =>
    String.fromCodePoint(parseInt(h, 16)),
  );
  s = s.replace(/&#(\d+);/g, (_, n: string) =>
    String.fromCodePoint(parseInt(n, 10)),
  );
  s = s.replace(/[ \t]+\n/g, "\n");
  s = s.replace(/[ \t]{2,}/g, " ");
  s = s.replace(/\n{3,}/g, "\n\n");
  return s.trim();
}

function decodeEntities(s: string): string {
  // For the few fields we read out of inline attributes / tag text without
  // going through htmlToText (subject, author, etc.).
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

export interface ParsedMessage {
  index: ForumMessageIndex;
}

export function parseMessage(
  group: GroupSlug,
  id: number,
  html: string,
): ParsedMessage | null {
  const subjectMatch = html.match(/<title>([\s\S]*?)<\/title>/);
  const subjectCapture = subjectMatch?.[1];
  const subject = subjectCapture ? decodeEntities(subjectCapture.trim()) : "";
  if (!subject) return null;
  // groups.io serves deleted/moderated posts with a 200 status and a page
  // titled "Message Not Found" — not a 404. Without this check the snapshot
  // would carry placeholder entries that 404 when the reader tries to fetch
  // them (message 135 in globalSyncForum is the canonical example).
  if (/^message not found$/i.test(subject)) return null;

  const authorMatch = html.match(
    /<span class="user-chip-name">\s*([\s\S]*?)\s*<\/span>/,
  );
  const authorCapture = authorMatch?.[1];
  const author = authorCapture
    ? decodeEntities(authorCapture.replace(/\s+/g, " ").trim())
    : "(unknown)";

  // The slug + topicId live on <link rel="canonical">. Fallback to any
  // /topic/<topicId> anchor for edge cases where canonical is absent.
  let topicSlug: string | null = null;
  let topicId: number | null = null;
  const canonicalMatch = html.match(
    /<link\s+rel="canonical"\s+href="([^"]+)"/i,
  );
  const canonicalHref = canonicalMatch?.[1];
  if (canonicalHref) {
    const slugMatch = canonicalHref.match(/\/topic\/([a-z0-9_]+)\/(\d+)/i);
    if (slugMatch?.[1] && slugMatch[2]) {
      topicSlug = slugMatch[1];
      topicId = parseInt(slugMatch[2], 10);
    }
  }
  if (topicId === null) {
    const anchorMatch = html.match(/href="[^"]*\/topic\/(\d+)(?:#|"|\?)/);
    if (anchorMatch?.[1]) topicId = parseInt(anchorMatch[1], 10);
  }

  // groups.io identifies messages by an internal wide numeric DB id that's
  // independent of the URL id. The page surfaces it as id="msgbody<dbId>"
  // and id="timedispmsg<dbId>". The opening msgbody tag is the only place
  // where the dbId is unambiguous on the page.
  const dbIdMatch = html.match(/id="msgbody(\d+)"/);
  const dbId = dbIdMatch ? dbIdMatch[1] : null;

  let publishedAt: string | null = null;
  if (dbId) {
    const timeRe = new RegExp(
      `timedispmsg${dbId}[\\s\\S]*?DisplayShortTime\\((\\d+)`,
    );
    const timeMatch = html.match(timeRe);
    if (timeMatch?.[1]) {
      publishedAt = new Date(
        Math.floor(parseInt(timeMatch[1], 10) / 1e6),
      ).toISOString();
    }
  }

  // Body: <div id="msgbody<dbId>" class="user-content"> ... </div>
  // We need the balanced extractor — the inner content contains nested divs.
  let bodyText = "";
  if (dbId) {
    const openIdx = html.indexOf(`id="msgbody${dbId}"`);
    if (openIdx !== -1) {
      const tagStart = html.lastIndexOf("<div", openIdx);
      if (tagStart !== -1) {
        const inner = extractBalancedDiv(html, tagStart);
        if (inner) bodyText = htmlToText(inner);
      }
    }
  }

  const isReply = /^re:\s/i.test(subject);
  const cipRefs = extractCipRefs(`${subject}\n${bodyText}`);

  return {
    index: {
      id,
      group,
      url: `${HOST}/g/${group}/message/${id}`,
      subject,
      topicSlug,
      topicId,
      author,
      publishedAt,
      isReply,
      bodyText,
      cipRefs,
    },
  };
}

// --- Discovery & scrape ---------------------------------------------------

export async function discoverMaxMessageId(
  groupBase: string,
  signal?: AbortSignal,
): Promise<number> {
  const { body } = await fetchText(`${groupBase}/rss`, signal);
  if (!body) throw new Error(`${groupBase}: RSS unreachable`);
  const ids = [...body.matchAll(/\/message\/(\d+)/g)]
    .map((m) => (m[1] ? parseInt(m[1], 10) : NaN))
    .filter((n) => Number.isFinite(n));
  const max = Math.max(...ids);
  if (!Number.isFinite(max)) {
    throw new Error(`${groupBase}: no message ids in RSS`);
  }
  return max;
}

// Concurrency-bounded scrape of a single group. Concurrency higher than the
// script's 1-at-a-time + delay because we're on the edge with a wall-clock
// budget; we trade politeness for latency. 12 in flight is well below what
// any sane public web server treats as abusive for short bursts.
const SCRAPE_CONCURRENCY = 12;

export async function scrapeGroup(
  group: { slug: GroupSlug; label: string },
  signal?: AbortSignal,
): Promise<ForumMessageIndex[]> {
  const base = `${HOST}/g/${group.slug}`;
  const maxId = await discoverMaxMessageId(base, signal);

  const out: ForumMessageIndex[] = new Array(maxId);
  let cursor = 1;

  async function worker() {
    while (cursor <= maxId) {
      const id = cursor++;
      if (signal?.aborted) return;
      const { status, body } = await fetchText(`${base}/message/${id}`, signal);
      if (status !== 200 || !body) continue;
      const parsed = parseMessage(group.slug, id, body);
      if (parsed) out[id - 1] = parsed.index;
    }
  }

  await Promise.all(Array.from({ length: SCRAPE_CONCURRENCY }, () => worker()));

  return out.filter((m): m is ForumMessageIndex => m != null);
}

export async function scrapeAllGroups(
  signal?: AbortSignal,
): Promise<ForumMessageIndex[]> {
  const collected: ForumMessageIndex[] = [];
  // Sequential per-group (each group's RSS lookup must precede its scrape)
  // but each group's scrape is internally concurrent.
  for (const group of GROUPS) {
    const groupMessages = await scrapeGroup(group, signal);
    collected.push(...groupMessages);
  }
  collected.sort((a, b) => {
    const aTime = a.publishedAt ? Date.parse(a.publishedAt) : 0;
    const bTime = b.publishedAt ? Date.parse(b.publishedAt) : 0;
    if (aTime !== bTime) return bTime - aTime;
    if (a.group !== b.group) return a.group.localeCompare(b.group);
    return b.id - a.id;
  });
  return collected;
}
