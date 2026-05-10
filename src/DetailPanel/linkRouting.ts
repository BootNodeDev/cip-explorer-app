// Pure link-handling helpers for CIP markdown. No DOM, no React — consumed
// by both the marked renderer (HTML rewrite) and the click interceptor
// (runtime navigation).

import { REPO_RAW_BASE } from "../utils/config";
import { captureGroups } from "../utils/regex";

// Handles the four href shapes the corpus uses: absolute scheme,
// protocol-relative, repo-rooted, and CIP-directory-relative.
export function resolveAgainstCip(href: string, cipDirBase: string): string {
  if (!href) return "";
  if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return href;
  if (href.startsWith("//")) return `https:${href}`;
  if (href.startsWith("/")) return `${REPO_RAW_BASE}${href}`;

  try {
    return new URL(href, cipDirBase).toString();
  } catch (_error) {
    return href;
  }
}

const CIP_HREF_PATTERNS = [
  /github\.com\/canton-foundation\/cips\/blob\/[^/]+\/cip-(\d{1,4})(?:\/cip-\d{1,4})?\.md(?:#(.+))?/i,
  /(?:^|\/)cip-(\d{1,4})(?:\/cip-\d{1,4})?\.md(?:#(.+))?$/i,
  /^\/cip\/(\d{1,4})(?:#(.+))?$/i,
];

// Detects cross-CIP references in absolute GitHub blob URLs, bare repo
// paths, and the app-internal `/cip/NNNN` shape.
export function detectCipFromHref(
  href: string,
): { num: number; anchor: string } | null {
  return CIP_HREF_PATTERNS.reduce<{ num: number; anchor: string } | null>(
    (found, pattern) => {
      if (found) return found;

      const captures = captureGroups(pattern, href, 2);
      if (!captures) return null;

      return { num: parseInt(captures[0], 10), anchor: captures[1] };
    },
    null,
  );
}

// jsDelivr serves the PDF inline; github.com is what we surface to humans.
function jsdelivrPdfPair(
  ownerRepo: string,
  ref: string,
  path: string,
): { embed: string; source: string } {
  return {
    embed: `https://cdn.jsdelivr.net/gh/${ownerRepo}@${ref}/${path}`,
    source: `https://github.com/${ownerRepo}/blob/${ref}/${path}`,
  };
}

// Routes github-hosted PDFs through jsDelivr because raw.githubusercontent.com
// sets `X-Frame-Options: deny` on binary files and serves them as
// octet-stream — both break iframe rendering.
export function rewritePdfHref(
  href: string,
  cipDirBase: string,
): { embed: string; source: string } | null {
  const directBlob = captureGroups(
    /^https?:\/\/github\.com\/([^/]+\/[^/]+)\/blob\/([^/]+)\/(.+\.pdf)(?:[?#].*)?$/i,
    href,
    3,
  );
  if (directBlob) {
    const [ownerRepo, ref, path] = directBlob;
    return jsdelivrPdfPair(ownerRepo, ref, path);
  }

  // Relative href that resolves to raw.githubusercontent.com — re-decompose
  // its pathname into the same owner/repo/ref/path tuple.
  try {
    const absoluteUrl = new URL(resolveAgainstCip(href, cipDirBase));
    if (absoluteUrl.host !== "raw.githubusercontent.com") return null;

    const rawParts = captureGroups(
      /^\/([^/]+)\/([^/]+)\/([^/]+)\/(.+)$/,
      absoluteUrl.pathname,
      4,
    );
    if (!rawParts) return null;

    const [owner, repo, ref, path] = rawParts;
    return jsdelivrPdfPair(`${owner}/${repo}`, ref, path);
  } catch (_error) {
    return null;
  }
}
