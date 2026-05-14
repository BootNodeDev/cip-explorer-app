// GET /api/forum-message?url=… — host-routed proxy. groups.io is
// scraped as HTML, Canton as Discourse JSON; both return as uniform
// plain text so the reader doesn't care about the source.

import type { IncomingMessage, ServerResponse } from "node:http";
import { fetchCantonPost, parseCantonUrl } from "./_canton.js";
import {
  fetchText,
  GROUPS,
  type GroupSlug,
  HOST,
  parseMessage,
} from "./_scrape.js";

const MAX_BODY_CHARS = 50_000;
const VALID_GROUPS: ReadonlySet<string> = new Set(
  GROUPS.map((group) => group.slug),
);

interface GroupsIoRef {
  kind: "groupsio";
  group: GroupSlug;
  id: number;
}

interface CantonRef {
  kind: "canton";
  topicId: number;
  postNumber: number;
}

type Ref = GroupsIoRef | CantonRef;

const GROUPSIO_FULL_URL_RE =
  /^https?:\/\/lists\.sync\.global\/g\/([a-z0-9_-]+)\/message\/(\d+)\/?$/i;
const GROUPSIO_SHORT_RE = /^([a-z0-9_-]+)\/(\d+)$/i;

function makeGroupsIoRef(rawGroup: string, rawId: string): GroupsIoRef | null {
  const messageId = parseInt(rawId, 10);
  if (
    !VALID_GROUPS.has(rawGroup) ||
    !Number.isFinite(messageId) ||
    messageId <= 0
  ) {
    return null;
  }
  return { kind: "groupsio", group: rawGroup as GroupSlug, id: messageId };
}

function parseRef(raw: string): Ref | null {
  if (/^https?:\/\/forum\.canton\.network\//i.test(raw)) {
    const canton = parseCantonUrl(raw);
    return canton ? { kind: "canton", ...canton } : null;
  }

  const fullMatch = raw.match(GROUPSIO_FULL_URL_RE);
  if (fullMatch?.[1] && fullMatch[2]) {
    return makeGroupsIoRef(fullMatch[1], fullMatch[2]);
  }

  const shortMatch = raw.match(GROUPSIO_SHORT_RE);
  if (shortMatch?.[1] && shortMatch[2]) {
    return makeGroupsIoRef(shortMatch[1], shortMatch[2]);
  }

  return null;
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  cacheControl: string,
): void {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.setHeader("cache-control", cacheControl);
  res.setHeader("access-control-allow-origin", "*");
  res.end(JSON.stringify(body));
}

async function handleCanton(
  res: ServerResponse,
  ref: CantonRef,
): Promise<void> {
  const body = await fetchCantonPost(ref);
  sendJson(
    res,
    200,
    body,
    "public, s-maxage=86400, stale-while-revalidate=604800",
  );
}

async function handleGroupsIo(
  res: ServerResponse,
  ref: GroupsIoRef,
): Promise<void> {
  const upstream = `${HOST}/g/${ref.group}/message/${ref.id}`;
  const { status, body } = await fetchText(upstream);
  if (status === 404) {
    // Moderated/deleted; cache moderately, groups.io doesn't undelete.
    sendJson(
      res,
      404,
      { error: "message not found upstream", url: upstream, status: 404 },
      "public, s-maxage=3600",
    );
    return;
  }
  if (status !== 200 || !body) {
    // Transient — never cache, or a one-second blip looks like a
    // permanent 404 for hours.
    sendJson(
      res,
      502,
      { error: `upstream unavailable (HTTP ${status})`, url: upstream, status },
      "no-store",
    );
    return;
  }
  // groups.io returns "Message Not Found" with a 200; detect by title.
  if (/<title>\s*Message Not Found\s*<\/title>/i.test(body)) {
    sendJson(
      res,
      404,
      { error: "message not found upstream", url: upstream, status: 404 },
      "public, s-maxage=3600",
    );
    return;
  }
  const parsed = parseMessage(ref.group, ref.id, body);
  if (!parsed) {
    sendJson(
      res,
      502,
      { error: "message has no parseable subject", url: upstream },
      "no-store",
    );
    return;
  }

  const fullBody = parsed.index.bodyText;
  const truncated = fullBody.length > MAX_BODY_CHARS;
  const bodyText = truncated
    ? `${fullBody.slice(0, MAX_BODY_CHARS)}\n\n[…body truncated, open original to read the rest]`
    : fullBody;

  sendJson(
    res,
    200,
    {
      url: upstream,
      group: ref.group,
      id: ref.id,
      subject: parsed.index.subject,
      author: parsed.index.author,
      publishedAt: parsed.index.publishedAt,
      isReply: parsed.index.isReply,
      bodyText,
      truncated,
      fetchedAt: new Date().toISOString(),
    },
    "public, s-maxage=86400, stale-while-revalidate=604800",
  );
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const url = new URL(
    req.url ?? "/",
    `http://${req.headers.host ?? "localhost"}`,
  );
  const raw = url.searchParams.get("url");
  if (!raw) {
    sendJson(res, 400, { error: "missing `url` param" }, "no-store");
    return;
  }
  const ref = parseRef(raw);
  if (!ref) {
    sendJson(
      res,
      400,
      { error: "url not recognised as a supported forum post", url: raw },
      "no-store",
    );
    return;
  }
  try {
    if (ref.kind === "canton") {
      await handleCanton(res, ref);
    } else {
      await handleGroupsIo(res, ref);
    }
  } catch (error) {
    const message = (error as Error).message || String(error);
    sendJson(
      res,
      502,
      { error: `forum-message failed: ${message}`, url: raw },
      "no-store",
    );
  }
}
