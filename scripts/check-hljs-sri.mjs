#!/usr/bin/env node
// Verifies the SRI integrity hash in index.html for the highlight.js
// stylesheet matches the upstream asset at the pinned URL. Run as part
// of CI to catch drift after a `pnpm up` that bumped highlight.js.
//
// Usage: node scripts/check-hljs-sri.mjs

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const indexPath = resolve(process.cwd(), "index.html");
const html = await readFile(indexPath, "utf8");

const linkMatch = html.match(
  /<link[^>]*href="(https:\/\/unpkg\.com\/@highlightjs\/cdn-assets@[^"]+\.css)"[^>]*integrity="(sha384-[^"]+)"[^>]*>/,
);
if (!linkMatch) {
  console.error("[check-hljs-sri] highlight.js stylesheet link not found in index.html");
  process.exit(1);
}
const [, url, declared] = linkMatch;

console.log(`[check-hljs-sri] fetching ${url}`);
const res = await fetch(url);
if (!res.ok) {
  console.error(`[check-hljs-sri] fetch failed: ${res.status} ${res.statusText}`);
  process.exit(1);
}
const body = Buffer.from(await res.arrayBuffer());
const computed = `sha384-${createHash("sha384").update(body).digest("base64")}`;

if (computed !== declared) {
  console.error(
    `[check-hljs-sri] SRI mismatch\n  declared: ${declared}\n  computed: ${computed}\n  Update integrity= in index.html or revert the version bump.`,
  );
  process.exit(1);
}

console.log("[check-hljs-sri] integrity matches upstream.");
