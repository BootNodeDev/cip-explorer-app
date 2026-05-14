// GET /api/forum-snapshot — groups.io live + cron-indexed Canton,
// merged via Promise.allSettled so one source failing doesn't kill
// the other. 25 s budget keeps users responsive; CDN s-maxage and
// client localStorage carry the rest.

import type { IncomingMessage, ServerResponse } from "node:http";
import {
  CANTON_GROUP_SLUG,
  CANTON_HOST,
  type CantonForumMention,
  scrapeCantonLatest,
} from "./_canton.js";
import { GROUPS, HOST, scrapeAllGroups } from "./_scrape.js";
import { getCantonIndex } from "./_storage.js";

const SCRAPE_BUDGET_MS = 25_000;
const MEMORY_TTL_MS = 60_000;

// If the cron has run inside this window we skip the live scrape —
// it would just re-fetch what storage already has.
const STORAGE_FRESH_TTL_MS = 24 * 60 * 60 * 1000;

// Fluid Compute reuses instances, so this short cache amortises the
// scrape across nearby requests; CDN s-maxage carries the load in prod.
let memCache: { at: number; body: string; status: number } | null = null;

interface StoredCanton {
  topics: CantonForumMention[];
  ageMs: number;
}

async function readStoredCanton(): Promise<StoredCanton> {
  try {
    const index = await getCantonIndex();
    if (!index) {
      return { topics: [], ageMs: Number.POSITIVE_INFINITY };
    }
    return {
      topics: Object.values(index.topics),
      ageMs: Date.now() - Date.parse(index.generatedAt),
    };
  } catch (error) {
    console.warn("canton storage read failed:", error);
    return { topics: [], ageMs: Number.POSITIVE_INFINITY };
  }
}

async function scrapeCantonLatestSafe(
  signal: AbortSignal,
): Promise<CantonForumMention[]> {
  try {
    return await scrapeCantonLatest(signal);
  } catch (error) {
    console.warn("canton live scrape failed:", error);
    return [];
  }
}

function mergeByTopicId(
  stored: CantonForumMention[],
  fresh: CantonForumMention[],
): CantonForumMention[] {
  // Live scrape wins on conflict — catches edits the cron indexed earlier.
  const byTopicId = new Map<number, CantonForumMention>();
  for (const mention of stored) {
    if (mention.topicId == null) {
      continue;
    }
    byTopicId.set(mention.topicId, mention);
  }
  for (const mention of fresh) {
    if (mention.topicId == null) {
      continue;
    }
    byTopicId.set(mention.topicId, mention);
  }
  return [...byTopicId.values()];
}

// Stored index is canonical; live scrape only as a cold-start hedge
// (first deploy, or cron stuck > 24 h). Skipping it when storage is
// fresh is what got Discourse to stop returning 429s.
async function loadCantonMessages(
  signal: AbortSignal,
): Promise<CantonForumMention[]> {
  const stored = await readStoredCanton();
  const storageFresh =
    stored.topics.length > 0 && stored.ageMs < STORAGE_FRESH_TTL_MS;
  if (storageFresh) {
    return stored.topics;
  }

  const fresh = await scrapeCantonLatestSafe(signal);
  return mergeByTopicId(stored.topics, fresh);
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: string,
  cacheControl: string,
  extraHeaders: Record<string, string> = {},
): void {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.setHeader("cache-control", cacheControl);
  res.setHeader("access-control-allow-origin", "*");
  for (const [headerName, headerValue] of Object.entries(extraHeaders)) {
    res.setHeader(headerName, headerValue);
  }
  res.end(body);
}

export default async function handler(
  _req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  if (memCache && Date.now() - memCache.at < MEMORY_TTL_MS) {
    sendJson(
      res,
      memCache.status,
      memCache.body,
      "public, s-maxage=21600, stale-while-revalidate=86400",
      { "x-cache": "MEM-HIT" },
    );
    return;
  }

  const controller = new AbortController();
  const deadline = setTimeout(() => controller.abort(), SCRAPE_BUDGET_MS);

  let partial = false;
  let groupsIoMessages: Awaited<ReturnType<typeof scrapeAllGroups>> = [];
  let cantonMessages: CantonForumMention[] = [];

  try {
    const [groupsIoResult, cantonResult] = await Promise.allSettled([
      scrapeAllGroups(controller.signal),
      loadCantonMessages(controller.signal),
    ]);

    if (groupsIoResult.status === "fulfilled") {
      groupsIoMessages = groupsIoResult.value;
    } else {
      partial = true;
      console.warn("groups.io scrape failed:", groupsIoResult.reason);
    }
    if (cantonResult.status === "fulfilled") {
      cantonMessages = cantonResult.value;
    } else {
      partial = true;
      console.warn("canton load failed:", cantonResult.reason);
    }
  } catch (error) {
    if (controller.signal.aborted) {
      partial = true;
    } else {
      const message = (error as Error).message || String(error);
      sendJson(
        res,
        502,
        JSON.stringify({ error: `scrape failed: ${message}` }),
        "no-store",
      );
      return;
    }
  } finally {
    clearTimeout(deadline);
  }

  const allMessages = [...groupsIoMessages, ...cantonMessages].sort((a, b) => {
    const aTime = a.publishedAt ? Date.parse(a.publishedAt) : 0;
    const bTime = b.publishedAt ? Date.parse(b.publishedAt) : 0;
    return bTime - aTime;
  });

  const payload = {
    generatedAt: new Date().toISOString(),
    source: HOST,
    groups: [
      ...GROUPS.map((group) => ({
        slug: group.slug,
        label: group.label,
        url: `${HOST}/g/${group.slug}`,
      })),
      {
        slug: CANTON_GROUP_SLUG,
        label: "Canton Forum",
        url: CANTON_HOST,
      },
    ],
    partial,
    messages: allMessages,
  };

  // Partial responses get a shorter TTL so we retry the slow path sooner.
  const sMaxAge = partial ? 300 : 21_600;
  const swr = partial ? 1_800 : 86_400;
  const body = JSON.stringify(payload);
  memCache = { at: Date.now(), body, status: 200 };

  sendJson(
    res,
    200,
    body,
    `public, s-maxage=${sMaxAge}, stale-while-revalidate=${swr}`,
  );
}
