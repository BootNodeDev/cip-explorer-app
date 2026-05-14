// Pure mention-matching for forum posts. The scrape script precomputes
// `cipRefs` for each message; this module is the single source of truth for
// the regex shape and the higher-level lookups (per-CIP filter, global
// count index).

export interface ForumMessage {
  id: number;
  group: string; // groups.io group slug (e.g. "globalSyncForum", "cip-announce")
  url: string;
  subject: string;
  topicSlug: string | null;
  topicId: number | null;
  author: string;
  publishedAt: string | null;
  isReply: boolean;
  // Full plain-text body (for groups.io). The Forum view's search runs
  // over this, so partial bodies would silently lose hits. Bigger snapshot
  // payload than necessary for purely-preview UI, but the cost is in the
  // tens of KB.
  bodyText: string;
  cipRefs: number[];
}

// Matches CIP-0056, CIP 56, CIP56, CIP#56, cip-1. Word-boundary anchored so
// "encipher" doesn't match. Captures the number; leading zeros are stripped.
// Kept in sync with scripts/extract-forum.mjs — change both together.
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

export function findMentions(
  messages: readonly ForumMessage[],
  cipNum: number,
): ForumMessage[] {
  return messages.filter((m) => m.cipRefs.includes(cipNum));
}

// Map<cipNum, mentionCount>. Built once per snapshot so card renders are O(1).
export function buildMentionsIndex(
  messages: readonly ForumMessage[],
): Map<number, number> {
  const counts = new Map<number, number>();
  for (const m of messages) {
    for (const ref of m.cipRefs) {
      counts.set(ref, (counts.get(ref) ?? 0) + 1);
    }
  }
  return counts;
}

// --- Search normalization -----------------------------------------------

// Collapse separators ONLY at an alpha→digit boundary so "ERC-20", "ERC 20",
// "ERC#20", "ERC_20" and "ERC20" all hash to the same searchable form.
// Lowercases the whole thing so case-insensitivity is implicit. CIP refs
// get a second pass that pads to the canonical 4-digit form, so "cip56",
// "cip-56", "cip 56", "CIP-0056" all hash to "cip0056".
//
// Deliberately one-directional on the separator collapse. The reverse
// (digit→alpha) would eat real word boundaries — "20 tokens" would become
// "20tokens", which then fails to match a search for "tokens". Token
// references in this corpus always have the alpha part first (CIP-0042,
// ERC-20, EIP-1559, Splice-0.5.16), so collapsing one way covers every
// observed case without false unions. Multi-letter words with hyphens
// like "high-level" stay intact because the rule requires a digit on
// one side.
//
// Why CIP gets special padding but ERC-20 doesn't: in this corpus CIP
// numbers are zero-padded to 4 digits canonically, so "cip-56" and
// "CIP-0056" are the same proposal — collapsing them is a feature, not
// a bug. ERC-20 has no such canonical form; the spec is "ERC-20" and the
// number itself doesn't grow zeros.
export function normalizeForSearch(s: string): string {
  return s
    .toLowerCase()
    .replace(/([a-z])[\s\-_#]+(\d)/g, "$1$2")
    .replace(
      /\bcip0*(\d{1,4})\b/g,
      (_, n: string) => `cip${n.padStart(4, "0")}`,
    );
}

// Split a query into AND-ed tokens. Empty needle → empty list (match all).
// Each token is normalized the same way the haystack will be, so the
// caller doesn't have to think about it. A pre-pass joins "cip <digits>"
// into a single token before splitting so "cip 56" tokenises as one
// canonical reference rather than two unrelated tokens.
export function tokenizeQuery(query: string): string[] {
  const preCollapsed = query.replace(/\b(cip)\s+(\d)/gi, "$1$2");
  return preCollapsed
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(normalizeForSearch);
}

// Does the (already-normalized) haystack contain every token? Used by the
// Forum view's filter; "erc20 audit" finds posts mentioning both "ERC-20"
// and "audit" somewhere, in any order, without requiring exact phrasing.
export function matchesAllTokens(
  normalizedHaystack: string,
  tokens: readonly string[],
): boolean {
  for (const token of tokens) {
    if (!normalizedHaystack.includes(token)) return false;
  }
  return true;
}
