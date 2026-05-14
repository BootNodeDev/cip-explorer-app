// Runtime loader for the forum snapshot. The bundle ships with no forum
// data; the snapshot is fetched from /api/forum-snapshot on mount, cached
// in localStorage for instant warm-loads on subsequent visits, and revalidated
// in the background. Mirrors the existing CIP fetcher's cache pattern.
//
// This module also exposes a per-CIP Canton-forum search helper. The Canton
// forum is too large to bulk-snapshot, so its mentions are fetched lazily
// when the user opens a CIP detail and cached in-memory for the session.

import type { ForumMessage } from "./forumMentions";
import { buildMentionsIndex, findMentions } from "./forumMentions";

export const CANTON_FORUM_GROUP = "canton-forum";

export interface ForumGroup {
  slug: string;
  label: string;
  url: string;
}

export interface ForumSnapshot {
  generatedAt: string;
  source: string;
  groups: ForumGroup[];
  partial?: boolean;
  messages: ForumMessage[];
}

// v2: bodyExcerpt → bodyText (full body shipped in snapshot for searchable
// prose). Old v1 caches don't have the field; bumping invalidates them so
// the loader doesn't read stale shape.
const SNAPSHOT_KEY = "cip-explorer.forum.v2";
const SNAPSHOT_ENDPOINT = "/api/forum-snapshot";

// localStorage hydration — defensive: any shape drift falls through to a
// fresh fetch instead of corrupting render with bad data.
export function readCachedSnapshot(): ForumSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!isForumSnapshot(parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeCachedSnapshot(snap: ForumSnapshot): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snap));
  } catch {
    /* quota / private mode — ignore */
  }
}

export async function fetchForumSnapshot(
  signal?: AbortSignal,
): Promise<ForumSnapshot> {
  const res = await fetch(SNAPSHOT_ENDPOINT, { signal });
  if (!res.ok) {
    throw new Error(`forum snapshot: ${res.status} ${res.statusText}`);
  }
  const payload = (await res.json()) as unknown;
  if (!isForumSnapshot(payload)) {
    throw new Error("forum snapshot: malformed response");
  }
  return payload;
}

export interface ForumPostBody {
  url: string;
  group: string;
  id: number;
  subject: string;
  author: string;
  publishedAt: string | null;
  isReply: boolean;
  bodyText: string;
  truncated: boolean;
  fetchedAt: string;
}

export async function fetchForumMessage(
  messageUrl: string,
  signal?: AbortSignal,
): Promise<ForumPostBody> {
  const endpoint = `/api/forum-message?url=${encodeURIComponent(messageUrl)}`;
  const res = await fetch(endpoint, { signal });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`forum message ${res.status}: ${text || res.statusText}`);
  }
  return (await res.json()) as ForumPostBody;
}

// --- Pure helpers exposed for consumers --------------------------------

export function getMentionsForCip(
  snapshot: ForumSnapshot | null,
  cipNum: number,
): ForumMessage[] {
  if (!snapshot) return [];
  return findMentions(snapshot.messages, cipNum);
}

// Caller responsibility: memoise per snapshot identity. The hook does this
// for the whole tree so individual cards don't re-compute.
export function buildSnapshotMentionsIndex(
  snapshot: ForumSnapshot | null,
): Map<number, number> {
  if (!snapshot) return new Map();
  return buildMentionsIndex(snapshot.messages);
}

// Non-snapshot groups (e.g. Canton forum, which has its own endpoint and
// isn't in `snapshot.groups`) get a hardcoded fallback label so the chip
// renders coherently no matter where the mention came from.
const EXTRA_GROUP_LABELS: Record<string, string> = {
  [CANTON_FORUM_GROUP]: "Canton Forum",
};

export function getGroupLabel(
  snapshot: ForumSnapshot | null,
  slug: string,
): string {
  const group = snapshot?.groups.find((g) => g.slug === slug);
  if (group) return group.label;
  return EXTRA_GROUP_LABELS[slug] ?? slug;
}

// --- Shape validator ---------------------------------------------------

function isForumSnapshot(value: unknown): value is ForumSnapshot {
  if (!value || typeof value !== "object") return false;
  const obj = value as Record<string, unknown>;
  return (
    typeof obj.generatedAt === "string" &&
    typeof obj.source === "string" &&
    Array.isArray(obj.groups) &&
    Array.isArray(obj.messages)
  );
}

export type { ForumMessage };
