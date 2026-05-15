#!/usr/bin/env node
// Substitutes %VITE_SITE_URL% in dist/robots.txt and dist/sitemap.xml
// after vite build. Vite only substitutes %VARS% in index.html, so we
// process other public assets ourselves.
//
// Resolves the value through Vite's `loadEnv` so that values defined in
// `.env`, `.env.local`, or `.env.production` (the workflow documented in
// `.env.example`) are picked up — `process.env` alone would miss them.
// Assumes VITE_SITE_URL is already validated by check-site-url.mjs.

import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { loadEnv } from "vite";

const env = loadEnv("production", process.cwd(), "");
const siteUrl = env.VITE_SITE_URL ?? process.env.VITE_SITE_URL;
if (!siteUrl) {
  console.error(
    "[generate-seo-files] VITE_SITE_URL is required. Run check-site-url first.",
  );
  process.exit(1);
}

const TARGETS = ["dist/robots.txt", "dist/sitemap.xml"];

for (const relPath of TARGETS) {
  const path = resolve(process.cwd(), relPath);
  const before = await readFile(path, "utf8");
  const after = before.replaceAll("%VITE_SITE_URL%", siteUrl);
  if (before === after) {
    console.warn(
      `[generate-seo-files] ${relPath} contained no %VITE_SITE_URL% placeholder.`,
    );
  }
  await writeFile(path, after, "utf8");
  console.log(`[generate-seo-files] wrote ${relPath}`);
}
