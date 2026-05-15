import DOMPurify from "dompurify";
import { marked } from "marked";
import { useMemo } from "react";
import { REPO_RAW_BASE } from "../utils/config";
import type { Cip } from "../utils/types";
import {
  type Hljs,
  makeCodeRenderer,
  makeHeadingRenderer,
  makeHtmlRenderer,
  makeImageRenderer,
  makeLinkRenderer,
} from "./markdownRenderers";

// Cuts the excerpt at a paragraph boundary when possible. Operating on the
// markdown source (not the rendered HTML) keeps "never end mid-tag" cheap
// to guarantee.
const EXCERPT_LIMIT = 2400;

function sliceAtParagraph(text: string, max: number): string {
  if (!text || text.length <= max) return text || "";
  const paragraphCut = text.lastIndexOf("\n\n", max);
  return paragraphCut > 0 ? text.slice(0, paragraphCut) : text.slice(0, max);
}

export function useMarkdownHtml(
  cip: Cip | null | undefined,
  hljs: Hljs | null,
): { html: string; excerptHtml: string } {
  return useMemo(() => {
    if (!cip) return { html: "", excerptHtml: "" };

    const cipDirBase = `${REPO_RAW_BASE}/${cip.id}/${cip.id}.md`;
    marked.setOptions({ gfm: true, breaks: false });
    marked.use({
      renderer: {
        // biome-ignore lint/suspicious/noExplicitAny: marked v12's renderer override types are looser than its dispatch signature; runtime accepts our signatures as documented.
        code: makeCodeRenderer(hljs) as any,
        // biome-ignore lint/suspicious/noExplicitAny: marked v12 invokes link with positional (href, title, text), not a token object — our signature is correct at runtime.
        link: makeLinkRenderer(cipDirBase) as any,
        // biome-ignore lint/suspicious/noExplicitAny: marked v12 invokes image with positional (href, title, text).
        image: makeImageRenderer(cipDirBase) as any,
        // biome-ignore lint/suspicious/noExplicitAny: heading receives a token object plus `this` bound to the parser.
        heading: makeHeadingRenderer() as any,
        // biome-ignore lint/suspicious/noExplicitAny: html token shape varies between block and inline; runtime handler covers both.
        html: makeHtmlRenderer(cipDirBase) as any,
      },
    });

    const body = cip.body || "";
    const excerptSource = sliceAtParagraph(body, EXCERPT_LIMIT);
    const purifyConfig = { ADD_ATTR: ["target", "loading"] };
    return {
      html: DOMPurify.sanitize(marked.parse(body) as string, purifyConfig),
      excerptHtml: DOMPurify.sanitize(
        marked.parse(excerptSource) as string,
        purifyConfig,
      ),
    };
  }, [cip, hljs]);
}
