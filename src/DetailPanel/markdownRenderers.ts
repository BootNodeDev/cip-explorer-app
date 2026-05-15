// marked v12 renderer factories. Each returns a callback for marked's
// renderer override slot for that token kind. Pure — unit-testable without
// React.

import type hljsTypes from "highlight.js";
import {
  detectCipFromHref,
  resolveAgainstCip,
  rewritePdfHref,
} from "./linkRouting";

export type Hljs = typeof hljsTypes;

// Fence labels (left) → highlight.js language names (right). Auto-detect
// is restricted to the same whitelist so the language guess is bounded.
const LANG_ALIASES: Record<string, string> = {
  ts: "typescript",
  tsx: "typescript",
  js: "javascript",
  jsx: "javascript",
  sh: "bash",
  shell: "bash",
  console: "bash",
  yml: "yaml",
  rs: "rust",
  py: "python",
  proto: "protobuf",
  daml: "haskell", // Daml ≈ Haskell for syntax-highlighting purposes
};

export const AUTO_DETECT_WHITELIST = [
  "typescript",
  "javascript",
  "bash",
  "json",
  "yaml",
  "rust",
  "python",
  "java",
  "scala",
  "haskell",
  "protobuf",
  "sql",
  "xml",
  "css",
] as const;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeAttr(value: string): string {
  return String(value).replace(/"/g, "&quot;");
}

interface HighlightedCode {
  html: string;
  language: string;
}

function highlightCode(
  hljs: Hljs | null,
  code: string,
  requestedLang: string,
): HighlightedCode {
  const fallback: HighlightedCode = { html: escapeHtml(code), language: "" };
  if (!hljs) return fallback;

  try {
    if (requestedLang && hljs.getLanguage(requestedLang)) {
      return {
        html: hljs.highlight(code, {
          language: requestedLang,
          ignoreIllegals: true,
        }).value,
        language: requestedLang,
      };
    }

    if (!requestedLang) {
      const auto = hljs.highlightAuto(code, [...AUTO_DETECT_WHITELIST]);
      return { html: auto.value, language: auto.language || "" };
    }
  } catch (_error) {
    /* fall through to plain */
  }

  return fallback;
}

// Stable layout while highlight.js streams in: same `<pre><code>` markup
// rendered first as plain HTML-escape, then re-rendered with colours once
// the chunk lands.
export function makeCodeRenderer(hljs: Hljs | null) {
  return (token: unknown): string => {
    const codeToken = token as { text?: string; lang?: string };
    const code = typeof token === "string" ? token : codeToken.text || "";
    const rawLang =
      typeof token === "object" && codeToken.lang ? codeToken.lang : "";
    const requestedLang =
      LANG_ALIASES[rawLang.toLowerCase()] || rawLang.toLowerCase();

    const { html, language } = highlightCode(hljs, code, requestedLang);

    const className = language ? `hljs language-${language}` : "hljs";
    const labelText = rawLang || language;
    const label = labelText
      ? `<span class="md-code-lang">${labelText}</span>`
      : "";

    return `<pre>${label}<code class="${className}">${html}</code></pre>`;
  };
}

// Anchors carry intent in `data-md-*` attributes consumed by
// useDocumentClicks: `data-md-anchor` (same-page heading scroll),
// `data-md-cip` (cross-CIP navigation), `data-md-pdf` (PDF lightbox).
// Plain external links pass through with target="_blank".
export function makeLinkRenderer(cipDirBase: string) {
  return (
    href: string,
    title: string | null | undefined,
    text: string,
  ): string => {
    if (!href) return text || "";

    const titleAttr = title ? ` title="${escapeAttr(title)}"` : "";

    if (/^#/.test(href)) {
      return `<a href="${href}" data-md-anchor="${href.slice(1)}"${titleAttr}>${text}</a>`;
    }

    const cipRef = detectCipFromHref(href);
    if (cipRef) {
      const padded = String(cipRef.num).padStart(4, "0");
      const newHref = `/cip/${padded}${cipRef.anchor ? `#${cipRef.anchor}` : ""}`;
      const anchorAttr = cipRef.anchor
        ? ` data-md-anchor="${cipRef.anchor}"`
        : "";
      return `<a href="${newHref}" data-md-cip="${cipRef.num}"${anchorAttr}${titleAttr}>${text}</a>`;
    }

    if (/\.pdf(?:[?#].*)?$/i.test(href)) {
      const pdf = rewritePdfHref(href, cipDirBase);
      if (pdf) {
        const safeEmbed = escapeAttr(pdf.embed);
        const safeSource = escapeAttr(pdf.source);
        return `<a href="${safeSource}" data-md-pdf="${safeEmbed}" data-md-pdf-source="${safeSource}" target="_blank" rel="noopener noreferrer"${titleAttr}>${text}</a>`;
      }
    }

    return `<a href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer"${titleAttr}>${text}</a>`;
  };
}

// Lazy-loaded `<img>` the click interceptor can promote to a lightbox.
export function makeImageRenderer(cipDirBase: string) {
  return (
    href: string,
    title: string | null | undefined,
    text: string,
  ): string => {
    const resolvedSrc = escapeAttr(resolveAgainstCip(href, cipDirBase));
    const altAttr = ` alt="${escapeAttr(text || "")}"`;
    const titleAttr = title ? ` title="${escapeAttr(title)}"` : "";
    return `<img src="${resolvedSrc}"${altAttr}${titleAttr} loading="lazy">`;
  };
}

// `<img src="...">` is matched permissively (any attribute order, single or
// double quotes); CIPs occasionally embed raw HTML where authors expected
// the image path to resolve against the CIP directory like markdown
// `![]()` syntax does. Without this rewrite, the browser tries to resolve
// the relative src against the app URL and 404s.
const RAW_IMG_SRC_RE = /(<img\b[^>]*?\bsrc\s*=\s*)(["'])([^"']+)\2/gi;

// Marked passes raw HTML through untouched by default. Override the `html`
// token slot to rewrite relative `<img src>` against the CIP directory.
export function makeHtmlRenderer(cipDirBase: string) {
  return (token: unknown): string => {
    const htmlText =
      typeof token === "string"
        ? token
        : ((token as { text?: string }).text ?? "");

    return htmlText.replace(RAW_IMG_SRC_RE, (_match, prefix, quote, src) => {
      const resolved = resolveAgainstCip(src, cipDirBase);
      return `${prefix}${quote}${escapeAttr(resolved)}${quote}`;
    });
  };
}

function slugify(text: string): string {
  return String(text)
    .toLowerCase()
    .replace(/<[^>]+>/g, "")
    .replace(/&[a-z]+;/g, "")
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

// Headings get an `id` so in-body anchor links can scroll to them. Declared
// as a `function` (not arrow) because marked binds `this` to the parser,
// which exposes parseInline for nested inline tokens.
export function makeHeadingRenderer() {
  return function (this: unknown, token: unknown): string {
    const headingToken = token as {
      text?: string;
      depth?: number;
      tokens?: unknown;
    };
    const rawDepth =
      typeof token === "object" && headingToken.depth ? headingToken.depth : 1;
    // Clamp to >=2 so CIP source `# Title` never produces an <h1> that
    // collides with the chrome <h1> in components/Topbar.tsx.
    const depth = Math.min(Math.max(rawDepth, 2), 6);
    const rawText =
      typeof token === "object" ? headingToken.text || "" : String(token);

    const parserContext = this as
      | { parser?: { parseInline: (tokens: unknown) => string } }
      | undefined;
    const innerHtml = renderInline(parserContext, headingToken.tokens, rawText);

    const id = slugify(rawText);
    return `<h${depth} id="${id}">${innerHtml}</h${depth}>\n`;
  };
}

function renderInline(
  parserContext:
    | { parser?: { parseInline: (tokens: unknown) => string } }
    | undefined,
  tokens: unknown,
  fallback: string,
): string {
  if (!parserContext?.parser || !tokens) return fallback;
  try {
    return parserContext.parser.parseInline(tokens);
  } catch (_error) {
    return fallback;
  }
}
