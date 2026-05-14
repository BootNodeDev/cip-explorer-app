// Daily walker of forum.canton.network /latest.json. Persists a
// topic-keyed index to Vercel Blob (local file in dev) so the
// snapshot endpoint reads without re-scraping Canton. Idempotent +
// incremental — re-runs converge on the same index.
//
// Auth: `Authorization: Bearer ${CRON_SECRET}` — set by Vercel on
// cron calls; dev accepts calls without it so `curl localhost:…` works.

import type { IncomingMessage, ServerResponse } from "node:http";
import {
  type CantonForumMention,
  fetchCantonLatestPage,
  fetchCantonTopicMention,
} from "../_canton.js";
import {
  type CantonIndex,
  getCantonIndex,
  putCantonIndex,
} from "../_storage.js";

// The _canton.ts throttler already caps total throughput; more
// parallel workers just risk 429s.
const TOTAL_BUDGET_MS = 240_000;
const PAGE_BUDGET_MS = 30_000;
const MAX_PAGES = 25;
const CONCURRENCY = 3;

interface CronSummary {
  ok: boolean;
  pagesScanned: number;
  topicsConsidered: number;
  topicsAdded: number;
  topicsRefreshed: number;
  topicsFailed: number;
  totalTopicsIndexed: number;
  highWaterTopicId: number;
  elapsedMs: number;
}

function isAuthorized(req: IncomingMessage): boolean {
  const expected = process.env.CRON_SECRET;
  if (!expected) {
    // Unset in local dev — accept the call so curl works.
    return true;
  }
  const header = req.headers.authorization;
  return header === `Bearer ${expected}`;
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  if (!isAuthorized(req)) {
    res.statusCode = 401;
    res.setHeader("cache-control", "no-store");
    res.end("Unauthorized");
    return;
  }

  const start = Date.now();
  const elapsed = () => Date.now() - start;

  const existing = await getCantonIndex();
  const topics: Record<number, CantonForumMention> = {
    ...(existing?.topics ?? {}),
  };
  let highWater = existing?.highWaterTopicId ?? 0;

  // Phase 1 — walk pages.
  const stubs = [] as Awaited<ReturnType<typeof fetchCantonLatestPage>>;
  let pagesScanned = 0;
  for (let page = 0; page < MAX_PAGES; page++) {
    if (elapsed() > PAGE_BUDGET_MS) {
      break;
    }
    const pageStubs = await fetchCantonLatestPage(page);
    if (pageStubs.length === 0) {
      break;
    }
    stubs.push(...pageStubs);
    pagesScanned++;
  }

  // Phase 2 — parallel topic fetches. Shared cursor is event-loop safe.
  let cursor = 0;
  let topicsAdded = 0;
  let topicsRefreshed = 0;
  let topicsFailed = 0;

  async function worker(): Promise<void> {
    while (cursor < stubs.length) {
      const nextIndex = cursor++;
      if (elapsed() > TOTAL_BUDGET_MS) {
        return;
      }

      const stub = stubs[nextIndex];
      if (!stub) {
        continue;
      }

      const mention = await fetchCantonTopicMention(stub);
      if (!mention) {
        topicsFailed++;
        continue;
      }

      const topicId = mention.topicId ?? stub.id;
      const wasPresent = Object.hasOwn(topics, topicId);
      topics[topicId] = mention;
      if (wasPresent) {
        topicsRefreshed++;
      } else {
        topicsAdded++;
      }
      if (topicId > highWater) {
        highWater = topicId;
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

  const updated: CantonIndex = {
    generatedAt: new Date().toISOString(),
    highWaterTopicId: highWater,
    topics,
  };
  await putCantonIndex(updated);

  const summary: CronSummary = {
    ok: true,
    pagesScanned,
    topicsConsidered: stubs.length,
    topicsAdded,
    topicsRefreshed,
    topicsFailed,
    totalTopicsIndexed: Object.keys(topics).length,
    highWaterTopicId: highWater,
    elapsedMs: elapsed(),
  };

  res.statusCode = 200;
  res.setHeader("content-type", "application/json");
  res.setHeader("cache-control", "no-store");
  res.end(JSON.stringify(summary));
}
