// Single source of truth for build-time configuration.
// All values are resolved from Vite env vars at build time, with defaults so
// the app runs out-of-the-box. See `.env.example` for the full list.

const trim = (s: string | undefined, fallback: string): string => {
  if (s === undefined) return fallback;
  const t = s.trim();
  return t === "" ? fallback : t;
};

// GitHub org/repo holding the CIP markdown corpus. Each top-level directory
// matching /cip-\d{4}/ is a single proposal.
export const DATA_REPO = trim(
  import.meta.env.VITE_DATA_REPO,
  "canton-foundation/cips",
);

// Canonical Twitter/X handle for og/twitter site & creator tags (no leading @).
export const TWITTER_HANDLE = trim(
  import.meta.env.VITE_TWITTER_HANDLE,
  "bootnodedev",
);

// Public origin where this build is hosted. Used only by deploy-time helpers
// (e.g. share buttons). Empty string means "unknown" — meta tags that need
// an absolute URL are gated on this being non-empty.
export const SITE_URL = trim(import.meta.env.VITE_SITE_URL, "");

// Derived URLs — never hardcode the repo elsewhere; import from here.
export const REPO_API_BASE = `https://api.github.com/repos/${DATA_REPO}`;
export const REPO_RAW_BASE = `https://raw.githubusercontent.com/${DATA_REPO}/main`;
export const REPO_HTML_URL = `https://github.com/${DATA_REPO}`;
