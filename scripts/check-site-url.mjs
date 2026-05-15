#!/usr/bin/env node
// Asserts VITE_SITE_URL is set and looks like an absolute URL with no
// trailing slash. Run before `vite build` so deploys can't ship broken
// canonical/OG meta tags or unsubstituted %VITE_SITE_URL% placeholders.
//
// Resolves the value through Vite's `loadEnv` so that values defined in
// `.env`, `.env.local`, or `.env.production` (the workflow documented in
// `.env.example`) are picked up — `process.env` alone would miss them.

import { loadEnv } from "vite";

const env = loadEnv("production", process.cwd(), "");
const value = env.VITE_SITE_URL ?? process.env.VITE_SITE_URL;

if (!value) {
  console.error(
    "[check-site-url] VITE_SITE_URL is not set.\n" +
      "  Set it in your host's environment variables (Vercel/Netlify) or .env.local.\n" +
      "  Example: VITE_SITE_URL=https://cip.bootnode.dev\n" +
      "  See .env.example for context.",
  );
  process.exit(1);
}

let parsed;
try {
  parsed = new URL(value);
} catch {
  console.error(`[check-site-url] VITE_SITE_URL is not a valid URL: ${value}`);
  process.exit(1);
}

if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
  console.error(
    `[check-site-url] VITE_SITE_URL must use http(s) protocol: ${value}`,
  );
  process.exit(1);
}

if (value.endsWith("/")) {
  console.error(
    `[check-site-url] VITE_SITE_URL must not end with a trailing slash: ${value}`,
  );
  process.exit(1);
}
