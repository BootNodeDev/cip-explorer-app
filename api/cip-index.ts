// GET /api/cip-index — proxy + parse the docs.canton.network CIP catalogue
// (origin has no CORS, so a browser fetch is blocked).

import type { IncomingMessage, ServerResponse } from "node:http";
import { parseOfficialIndexMarkdown } from "../src/utils/officialIndex";

const UPSTREAM_URL =
  "https://docs.canton.network/overview/reference/cip-index.md";
const EDGE_CACHE_SECONDS = 300;
const UPSTREAM_TIMEOUT_MS = 8_000;

function send(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(body));
}

export default async function handler(
  _req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader(
    "cache-control",
    `public, max-age=60, s-maxage=${EDGE_CACHE_SECONDS}`,
  );

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const upstream = await fetch(UPSTREAM_URL, {
      signal: controller.signal,
      headers: { accept: "text/markdown" },
    });
    if (!upstream.ok) {
      send(res, 502, {
        error: `upstream ${upstream.status} ${upstream.statusText}`,
      });
      return;
    }
    const markdown = await upstream.text();
    const entries = parseOfficialIndexMarkdown(markdown);
    send(res, 200, { entries, fetchedAt: new Date().toISOString() });
  } catch (e) {
    const message =
      e instanceof Error
        ? e.name === "AbortError"
          ? "upstream timeout"
          : e.message
        : String(e);
    send(res, 502, { error: message });
  } finally {
    clearTimeout(timer);
  }
}
