import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Cip } from "../utils/types";
import { useMarkdownHtml } from "./useMarkdownHtml";

function makeCip(body: string): Cip {
  return {
    id: "cip-0001",
    num: 1,
    title: "Test",
    group: "Standards",
    status: "Draft",
    body,
    sourceLinks: [],
  } as unknown as Cip;
}

describe("useMarkdownHtml", () => {
  it("strips <script> tags from rendered markdown", () => {
    const cip = makeCip(
      "paragraph\n\n<script>window.__pwned = true;</script>\n\nmore",
    );
    const { result } = renderHook(() => useMarkdownHtml(cip, null));
    expect(result.current.html).not.toContain("<script");
    expect(result.current.html).not.toContain("__pwned");
  });

  it("strips javascript: URLs from links", () => {
    const cip = makeCip("[click me](javascript:alert(1))");
    const { result } = renderHook(() => useMarkdownHtml(cip, null));
    expect(result.current.html).not.toMatch(/href=["']javascript:/i);
  });

  it("preserves target and loading attributes via DOMPurify ADD_ATTR", () => {
    const cip = makeCip("[external](https://example.com)");
    const { result } = renderHook(() => useMarkdownHtml(cip, null));
    expect(result.current.html).toContain('target="_blank"');
  });

  it("returns empty html for null cip", () => {
    const { result } = renderHook(() => useMarkdownHtml(null, null));
    expect(result.current.html).toBe("");
    expect(result.current.excerptHtml).toBe("");
  });

  it("clamps markdown <h1> to <h2> in rendered output", () => {
    const cip = makeCip("# Heading One\n\n## Heading Two");
    const { result } = renderHook(() => useMarkdownHtml(cip, null));
    // The <h1> in source becomes <h2> after the depth clamp in
    // markdownRenderers.makeHeadingRenderer.
    expect(result.current.html).not.toMatch(/<h1\b/);
    expect(result.current.html).toMatch(/<h2[^>]*>Heading One<\/h2>/);
  });
});
