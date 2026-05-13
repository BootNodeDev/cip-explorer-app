// GET /api/cip-index — proxy + parse the docs.canton.network CIP catalogue
// (origin has no CORS, so a browser fetch is blocked).

import { parseOfficialIndexMarkdown } from "../src/utils/officialIndex";

const UPSTREAM_URL =
  "https://docs.canton.network/overview/reference/cip-index.md";
const EDGE_CACHE_SECONDS = 300;
const UPSTREAM_TIMEOUT_MS = 8_000;

function jsonResponse(body: unknown, init: { status?: number } = {}): Response {
  return new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: {
      "content-type": "application/json",
      "access-control-allow-origin": "*",
      "cache-control": `public, max-age=60, s-maxage=${EDGE_CACHE_SECONDS}`,
    },
  });
}

export default async function handler(_request: Request): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const upstream = await fetch(UPSTREAM_URL, {
      signal: controller.signal,
      headers: { accept: "text/markdown" },
    });

    if (!upstream.ok) {
      return jsonResponse(
        { error: `upstream ${upstream.status} ${upstream.statusText}` },
        { status: 502 },
      );
    }

    const markdown = await upstream.text();
    const entries = parseOfficialIndexMarkdown(markdown);

    return jsonResponse({
      entries,
      fetchedAt: new Date().toISOString(),
    });
  } catch (e) {
    const message =
      e instanceof Error
        ? e.name === "AbortError"
          ? "upstream timeout"
          : e.message
        : String(e);
    return jsonResponse({ error: message }, { status: 502 });
  } finally {
    clearTimeout(timer);
  }
}
