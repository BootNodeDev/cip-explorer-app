// Storage abstraction for the Canton archive index. Two backends:
//
//   • Vercel Blob (when BLOB_READ_WRITE_TOKEN is set — i.e. deployed
//     to Vercel with the Blob integration enabled). One JSON object,
//     overwritten on every cron run.
//   • Local filesystem (everywhere else, including `pnpm dev`). Writes
//     to .vercel-blob-mock/canton-index.json so a fresh `vercel link`
//     hooking up real Blob in prod doesn't conflict.
//
// The two backends share one interface: getCantonIndex / putCantonIndex.
// Callers don't care which one is active.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { CantonForumMention } from "./_canton.js";

export interface CantonIndex {
  generatedAt: string;
  // Highest topic id the walker has confirmed against the upstream
  // archive in the past. Subsequent cron runs use this as the anchor
  // to backfill older topics + pick up new ones since.
  highWaterTopicId: number;
  // Topics we've indexed, keyed by topic id so re-indexing the same
  // topic (e.g. it grew a new reply) overwrites cleanly.
  topics: Record<number, CantonForumMention>;
}

const BLOB_KEY = "canton-index.json";
const LOCAL_FALLBACK = ".vercel-blob-mock/canton-index.json";

// Use Vercel Blob only when the env vars are present. The token is
// auto-injected by Vercel when the Blob integration is enabled; if it
// isn't there we treat it as a local-dev session and fall back to disk.
// Not a hook — name avoids the `use*` prefix to keep Biome's
// react/rules-of-hooks check from misfiring on us.
function isBlobBackend(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

function localPath(): string {
  return resolve(process.cwd(), LOCAL_FALLBACK);
}

async function getFromBlob(): Promise<CantonIndex | null> {
  const { list } = await import("@vercel/blob");
  const result = await list({ prefix: BLOB_KEY });
  const match = result.blobs.find((b) => b.pathname === BLOB_KEY);
  if (!match) return null;
  const res = await fetch(match.url);
  if (!res.ok) return null;
  return (await res.json()) as CantonIndex;
}

async function putToBlob(index: CantonIndex): Promise<void> {
  const { put } = await import("@vercel/blob");
  await put(BLOB_KEY, JSON.stringify(index), {
    access: "public",
    addRandomSuffix: false,
    contentType: "application/json",
  });
}

function getFromFile(): CantonIndex | null {
  const path = localPath();
  if (!existsSync(path)) return null;
  try {
    const raw = readFileSync(path, "utf-8");
    return JSON.parse(raw) as CantonIndex;
  } catch {
    return null;
  }
}

function putToFile(index: CantonIndex): void {
  const path = localPath();
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(index, null, 2)}\n`);
}

export async function getCantonIndex(): Promise<CantonIndex | null> {
  if (isBlobBackend()) return getFromBlob();
  return getFromFile();
}

export async function putCantonIndex(index: CantonIndex): Promise<void> {
  if (isBlobBackend()) {
    await putToBlob(index);
    return;
  }
  putToFile(index);
}

// Helper: return just the array of mentions, used by /api/forum-snapshot.
// Returns [] when no index exists yet so the snapshot endpoint can still
// ship the groups.io sources without blowing up.
export async function getCantonMentions(): Promise<CantonForumMention[]> {
  const index = await getCantonIndex();
  if (!index) return [];
  return Object.values(index.topics);
}
