// Discourse-specific helpers for forum.canton.network. Different vocabulary
// from groups.io (Discourse JSON API instead of HTML scraping) so it lives
// in its own module rather than getting bolted onto _scrape.ts.
//
// File starts with `_` so Vercel's filesystem router ignores it.

import { extractCipRefs, htmlToText } from "./_scrape.js";

export const CANTON_HOST = "https://forum.canton.network";
export const CANTON_GROUP_SLUG = "canton-forum";

const UA =
  "Mozilla/5.0 (compatible; cip-explorer-app/0.1; +https://github.com/canton-foundation/cips)";

interface DiscoursePost {
  id: number;
  topic_id: number;
  post_number: number;
  username: string;
  name?: string;
  created_at: string;
  blurb?: string;
  cooked?: string;
}

interface DiscourseTopicResponse {
  id: number;
  slug: string;
  title: string;
  category_id?: number;
  post_stream?: {
    posts?: DiscoursePost[];
  };
}

interface DiscourseLatestTopic {
  id: number;
  slug: string;
  title: string;
  posts_count: number;
  category_id: number;
  created_at: string;
  last_posted_at: string;
}

interface DiscourseLatestResponse {
  topic_list?: {
    per_page?: number;
    topics?: DiscourseLatestTopic[];
    more_topics_url?: string;
  };
}

// Shared shape with /api/forum-snapshot's messages so the client can render
// Canton matches into the same Discussions list with no special-casing.
// bodyText for Canton is the Discourse search blurb (~200 chars) — Canton
// matches are already filtered server-side by Discourse, so client-side
// full-body search isn't needed for them.
export interface CantonForumMention {
  id: number; // Discourse post id (globally unique within forum.canton.network)
  group: typeof CANTON_GROUP_SLUG;
  url: string;
  subject: string; // topic title
  topicSlug: string | null;
  topicId: number | null;
  author: string;
  publishedAt: string | null;
  isReply: boolean;
  bodyText: string;
  cipRefs: number[];
}

export interface CantonPostBody {
  url: string;
  group: typeof CANTON_GROUP_SLUG;
  id: number;
  subject: string;
  author: string;
  publishedAt: string | null;
  isReply: boolean;
  bodyText: string;
  truncated: boolean;
  fetchedAt: string;
}

// Discourse rate-limits anonymous IPs; ~120 req/min stays under the
// ~200/min ceiling. 429 pauses the pool for the Retry-After window
// and retries once before propagating.
const MIN_REQUEST_GAP_MS = 500;
const DEFAULT_RETRY_AFTER_SECONDS = 5;
const MIN_BACKOFF_MS = 1000;
const MAX_FETCH_ATTEMPTS = 2; // initial + one retry on 429

let nextRequestAt = 0;
let pausedUntil = 0;

function sleep(durationMs: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("aborted", "AbortError"));
      return;
    }

    const timerId = setTimeout(resolve, durationMs);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timerId);
        reject(new DOMException("aborted", "AbortError"));
      },
      { once: true },
    );
  });
}

async function reserveRequestSlot(signal?: AbortSignal): Promise<void> {
  // Concurrent workers each grab a successive `nextRequestAt` — safe
  // without locking because the event loop is single-threaded.
  const now = Date.now();
  const earliest = Math.max(nextRequestAt, now, pausedUntil);
  nextRequestAt = earliest + MIN_REQUEST_GAP_MS;

  const waitMs = earliest - now;
  if (waitMs > 0) {
    await sleep(waitMs, signal);
  }
}

function parseRetryAfterMs(header: string | null): number {
  const seconds = header ? parseInt(header, 10) : DEFAULT_RETRY_AFTER_SECONDS;
  const usable = Number.isFinite(seconds)
    ? seconds
    : DEFAULT_RETRY_AFTER_SECONDS;
  return Math.max(MIN_BACKOFF_MS, usable * 1000);
}

async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  for (let attempt = 0; attempt < MAX_FETCH_ATTEMPTS; attempt++) {
    await reserveRequestSlot(signal);

    const response = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/json" },
      signal,
    });

    if (response.status === 429) {
      const backoffMs = parseRetryAfterMs(response.headers.get("retry-after"));
      pausedUntil = Math.max(pausedUntil, Date.now() + backoffMs);

      const isLastAttempt = attempt >= MAX_FETCH_ATTEMPTS - 1;
      if (isLastAttempt) {
        throw new Error(`${url}: 429 Too Many Requests (after retry)`);
      }
      console.warn(
        `canton 429 ${url}; pausing pool ${backoffMs}ms before retry`,
      );
      continue;
    }

    if (!response.ok) {
      throw new Error(`${url}: ${response.status} ${response.statusText}`);
    }

    return (await response.json()) as T;
  }

  throw new Error(`${url}: exhausted retries`);
}

export function buildPostUrl(
  slug: string | null,
  topicId: number,
  postNumber: number,
): string {
  const safeSlug = slug ?? "topic";
  return `${CANTON_HOST}/t/${safeSlug}/${topicId}/${postNumber}`;
}

// Discourse URLs come in three shapes: /t/<slug>/<topic>/<post>,
// /t/<topic>/<post>, and /t/<slug>/<topic> (resolved as post 1).
export interface CantonPostRef {
  topicId: number;
  postNumber: number;
}

export function parseCantonUrl(raw: string): CantonPostRef | null {
  const slugged = raw.match(
    /^https?:\/\/forum\.canton\.network\/t\/[^/]+\/(\d+)\/(\d+)\/?$/i,
  );
  if (slugged?.[1] && slugged[2]) {
    return {
      topicId: parseInt(slugged[1], 10),
      postNumber: parseInt(slugged[2], 10),
    };
  }
  const bare = raw.match(
    /^https?:\/\/forum\.canton\.network\/t\/(\d+)\/(\d+)\/?$/i,
  );
  if (bare?.[1] && bare[2]) {
    return {
      topicId: parseInt(bare[1], 10),
      postNumber: parseInt(bare[2], 10),
    };
  }
  // Topic root without a post number: treat as post 1 (the OP).
  const topicRoot = raw.match(
    /^https?:\/\/forum\.canton\.network\/t\/(?:[^/]+\/)?(\d+)\/?$/i,
  );
  if (topicRoot?.[1]) {
    return { topicId: parseInt(topicRoot[1], 10), postNumber: 1 };
  }
  return null;
}

const MAX_BODY_CHARS = 50_000;

export async function fetchCantonPost(
  ref: CantonPostRef,
  signal?: AbortSignal,
): Promise<CantonPostBody> {
  // The post endpoint gives us cooked HTML; the topic endpoint gives
  // us the title. Fetch in parallel.
  const [post, topic] = await Promise.all([
    fetchJson<DiscoursePost & { cooked?: string; topic_slug?: string }>(
      `${CANTON_HOST}/posts/by_number/${ref.topicId}/${ref.postNumber}.json`,
      signal,
    ),
    fetchJson<DiscourseTopicResponse>(
      `${CANTON_HOST}/t/${ref.topicId}.json`,
      signal,
    ),
  ]);

  const bodyText = htmlToText(post.cooked ?? "");
  const truncated = bodyText.length > MAX_BODY_CHARS;
  const finalBody = truncated
    ? `${bodyText.slice(0, MAX_BODY_CHARS)}\n\n[…body truncated, open original to read the rest]`
    : bodyText;

  return {
    url: buildPostUrl(topic.slug, ref.topicId, ref.postNumber),
    group: CANTON_GROUP_SLUG,
    id: post.id,
    subject: topic.title,
    author: post.name?.trim() || post.username,
    publishedAt: post.created_at,
    isReply: ref.postNumber > 1,
    bodyText: finalBody,
    truncated,
    fetchedAt: new Date().toISOString(),
  };
}

// --- Bulk index (recent topics for inclusion in the snapshot) ----------

// Cold-start hedge only — the cron does the bulk work. Kept small so a
// cache-miss snapshot still fits the 25 s budget under the throttle.
const LATEST_PAGES = 1;
const LATEST_CONCURRENCY = 3;

export interface CantonTopicStub {
  id: number;
  slug: string;
  title: string;
  created_at: string;
  posts_count: number;
}

export async function fetchCantonLatestPage(
  page: number,
  signal?: AbortSignal,
): Promise<CantonTopicStub[]> {
  try {
    const resp = await fetchJson<DiscourseLatestResponse>(
      `${CANTON_HOST}/latest.json?page=${page}`,
      signal,
    );
    const topics = resp.topic_list?.topics ?? [];
    return topics.map((t) => ({
      id: t.id,
      slug: t.slug,
      title: t.title,
      created_at: t.created_at,
      posts_count: t.posts_count,
    }));
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn(
      `canton latest page=${page}: ${(e as Error).message ?? String(e)}`,
    );
    return [];
  }
}

// Fetch one topic's first post and build a CantonForumMention. Returns
// null on parse failure so the caller can skip without bookkeeping.
export async function fetchCantonTopicMention(
  stub: CantonTopicStub,
  signal?: AbortSignal,
): Promise<CantonForumMention | null> {
  try {
    const topic = await fetchJson<DiscourseTopicResponse>(
      `${CANTON_HOST}/t/${stub.id}.json`,
      signal,
    );
    const firstPost = topic.post_stream?.posts?.[0];
    if (!firstPost) return null;
    const bodyText = htmlToText(firstPost.cooked ?? "");
    const cipRefs = extractCipRefs(`${stub.title}\n${bodyText}`);
    return {
      id: firstPost.id,
      group: CANTON_GROUP_SLUG,
      url: buildPostUrl(stub.slug, stub.id, 1),
      subject: stub.title,
      topicSlug: stub.slug,
      topicId: stub.id,
      author: firstPost.name?.trim() || firstPost.username,
      publishedAt: firstPost.created_at,
      isReply: false,
      bodyText,
      cipRefs,
    };
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn(
      `canton topic ${stub.id}: ${(e as Error).message ?? String(e)}`,
    );
    return null;
  }
}

// Bulk-scrape recent Canton Network Forum topics for inclusion in
// /api/forum-snapshot's fallback path (used only when the stored index
// is missing, e.g. on first deploy before the cron has run). The cron
// path uses fetchCantonLatestPage + fetchCantonTopicMention directly so
// it can pace its own walk.
export async function scrapeCantonLatest(
  signal?: AbortSignal,
): Promise<CantonForumMention[]> {
  const stubs: CantonTopicStub[] = [];
  for (let page = 0; page < LATEST_PAGES; page++) {
    const pageStubs = await fetchCantonLatestPage(page, signal);
    if (pageStubs.length === 0) break;
    stubs.push(...pageStubs);
  }

  const out: CantonForumMention[] = new Array(stubs.length);
  let cursor = 0;

  async function worker() {
    while (cursor < stubs.length) {
      const idx = cursor++;
      const stub = stubs[idx];
      if (!stub || signal?.aborted) return;
      const mention = await fetchCantonTopicMention(stub, signal);
      if (mention) out[idx] = mention;
    }
  }

  await Promise.all(Array.from({ length: LATEST_CONCURRENCY }, () => worker()));

  return out.filter((m): m is CantonForumMention => m != null);
}
