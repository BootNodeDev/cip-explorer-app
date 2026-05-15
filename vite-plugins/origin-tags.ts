// Strips origin-dependent <head> tags from index.html when VITE_SITE_URL is
// unset. Without this, Vite's HTML transform crashes on the unsubstituted
// %VITE_SITE_URL% placeholders. With it, builds without the env var succeed
// and simply omit the canonical / og:url / og:image / twitter:image tags —
// matching what .env.example documents.

import { loadEnv, type Plugin } from "vite";

const STRIP_PATTERNS: RegExp[] = [
  /\s*<link\s+rel="canonical"[^>]*%VITE_SITE_URL%[^>]*\/>\s*/g,
  /\s*<meta\s+property="og:url"[^>]*%VITE_SITE_URL%[^>]*\/>\s*/g,
  /\s*<meta\s+property="og:image"[^>]*%VITE_SITE_URL%[^>]*\/>\s*/g,
  /\s*<meta\s+name="twitter:image"[^>]*%VITE_SITE_URL%[^>]*\/>\s*/g,
];

export function originTags(): Plugin {
  let siteUrl = "";
  return {
    name: "cip-explorer:origin-tags",
    config(_userConfig, env) {
      const loaded = loadEnv(env.mode, process.cwd(), "VITE_");
      siteUrl = loaded.VITE_SITE_URL ?? process.env.VITE_SITE_URL ?? "";
    },
    transformIndexHtml: {
      order: "pre",
      handler(html) {
        if (siteUrl.length > 0) return html;
        let out = html;
        for (const pattern of STRIP_PATTERNS) {
          out = out.replace(pattern, "\n    ");
        }
        return out;
      },
    },
  };
}
