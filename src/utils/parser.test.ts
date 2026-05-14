import { describe, expect, it } from "vitest";
import {
  deriveTitle,
  extractRefs,
  normalizeLayer,
  parseCIPMarkdown,
  parseFrontMatter,
  parseKVBlock,
  parseRef,
  parseRefList,
  toNumArr,
} from "./parser";

describe("parseRef", () => {
  it("extracts the first run of digits", () => {
    expect(parseRef("CIP-0042")).toBe(42);
    expect(parseRef("cip 7")).toBe(7);
    expect(parseRef("0103")).toBe(103);
  });

  it("returns null for non-numeric input", () => {
    expect(parseRef(null)).toBeNull();
    expect(parseRef(undefined)).toBeNull();
    expect(parseRef("")).toBeNull();
    expect(parseRef("CIP-???")).toBeNull();
  });

  it("coerces non-string inputs", () => {
    expect(parseRef(42)).toBe(42);
  });
});

describe("parseRefList", () => {
  it("splits on commas and whitespace", () => {
    expect(parseRefList("CIP-0001, CIP-0002 CIP-0003")).toEqual([1, 2, 3]);
  });

  it("drops empties and unparseable entries", () => {
    expect(parseRefList("CIP-7,,foo,CIP-9")).toEqual([7, 9]);
  });

  it("ignores percentage-like tokens that contain digits but no CIP context", () => {
    // Real-world: CIP-0100 has "Requires: CIP 0082-Establish a 5% Development Fund"
    expect(
      parseRefList(
        "CIP 0082-Establish a 5% Development Fund (Foundation-Governed)",
      ),
    ).toEqual([82]);
  });

  it("accepts pure-digit tokens", () => {
    expect(parseRefList("1, 2, 3")).toEqual([1, 2, 3]);
  });

  it("accepts digit-prefixed tokens followed by descriptive text", () => {
    expect(parseRefList("0082-Establish a Fund")).toEqual([82]);
  });

  it("rejects bare digits adjacent to non-digit suffixes", () => {
    expect(parseRefList("uses 5% slippage and v2 protocol")).toEqual([]);
  });

  it("deduplicates references mentioned more than once", () => {
    expect(parseRefList("CIP-0042 CIP-0042 cip_42")).toEqual([42]);
  });
});

describe("toNumArr", () => {
  it("returns [] for nullish inputs", () => {
    expect(toNumArr(null)).toEqual([]);
    expect(toNumArr(undefined)).toEqual([]);
    expect(toNumArr("")).toEqual([]);
  });

  it("handles arrays directly", () => {
    expect(toNumArr(["CIP-1", "CIP-2"])).toEqual([1, 2]);
  });

  it("splits comma/space-separated strings", () => {
    expect(toNumArr("CIP-1, CIP-2 CIP-3")).toEqual([1, 2, 3]);
  });
});

describe("parseKVBlock", () => {
  it("parses simple key/value pairs", () => {
    const meta = parseKVBlock("Title: Hello\nStatus: Draft");
    expect(meta).toEqual({ title: "Hello", status: "Draft" });
  });

  it("lower-cases keys", () => {
    expect(parseKVBlock("Author: Alice")).toEqual({ author: "Alice" });
  });

  it("strips wrapping quotes from values", () => {
    expect(parseKVBlock('title: "Hello world"').title).toBe("Hello world");
    expect(parseKVBlock("title: 'Hello world'").title).toBe("Hello world");
  });

  it("parses inline arrays", () => {
    const meta = parseKVBlock('authors: [Alice, "Bob C", Carol]');
    expect(meta.authors).toBe("Alice, Bob C, Carol");
  });

  it("treats indented continuation lines as additional values", () => {
    const meta = parseKVBlock("author: Alice\n  Bob\n  Carol");
    expect(meta.author).toBe("Alice, Bob, Carol");
  });

  it("treats dashed continuation lines as list items", () => {
    const meta = parseKVBlock("authors:\n  - Alice\n  - Bob");
    expect(meta.authors).toBe("Alice, Bob");
  });

  it("ignores comment lines", () => {
    const meta = parseKVBlock("# heading\ntitle: Hello");
    expect(meta).toEqual({ title: "Hello" });
  });

  it("resets the current key on blank lines", () => {
    const meta = parseKVBlock("author: Alice\n\nBob");
    expect(meta.author).toBe("Alice");
  });
});

describe("parseFrontMatter", () => {
  it("parses Canton-style <pre> block front matter", () => {
    const md =
      "# CIP-0042\n<pre>\nTitle: Hello\nStatus: Draft\n</pre>\n\nBody here.";
    const { meta, body, preHeading } = parseFrontMatter(md);
    expect(meta.title).toBe("Hello");
    expect(meta.status).toBe("Draft");
    expect(body.trim()).toBe("Body here.");
    expect(preHeading).toContain("# CIP-0042");
  });

  it("parses YAML --- front-matter as a fallback", () => {
    const md = "---\ntitle: Hello\nstatus: Draft\n---\n\nBody here.";
    const { meta, body } = parseFrontMatter(md);
    expect(meta.title).toBe("Hello");
    expect(meta.status).toBe("Draft");
    expect(body.trim()).toBe("Body here.");
  });

  it("strips a leading UTF-8 BOM", () => {
    const md = "﻿<pre>Title: Hello</pre>\n\nBody";
    const { meta } = parseFrontMatter(md);
    expect(meta.title).toBe("Hello");
  });

  it("returns the full text as body when no front matter is present", () => {
    const md = "# Plain markdown\n\nNo front matter here.";
    const { meta, body } = parseFrontMatter(md);
    expect(meta).toEqual({});
    expect(body).toBe(md);
  });

  it("does not match a <pre> block too far into the document", () => {
    // 2000+ chars of body before the pre block — front matter must be near the top
    const padding = "x".repeat(2100);
    const md = `# Heading\n${padding}\n<pre>Title: Late</pre>`;
    const { meta } = parseFrontMatter(md);
    expect(meta).toEqual({});
  });

  it("recovers metadata when the opening <pre> is missing (cip-0095 shape)", () => {
    const md = [
      "## CIP 0095",
      "",
      "</pre>",
      "Number: CIP 0095",
      "Layer: Governance / Ecosystem",
      "Title: Onboard Mesh to Canton",
      "Author(s): Jacob McCrum",
      "Type: Governance",
      "Status: Approved",
      "</pre>",
      "",
      "## Abstract",
      "Body here.",
    ].join("\n");
    const { meta, body } = parseFrontMatter(md);
    expect(meta.title).toBe("Onboard Mesh to Canton");
    expect(meta.type).toBe("Governance");
    expect(meta.layer).toBe("Governance / Ecosystem");
    expect(meta.status).toBe("Approved");
    expect(body).toContain("## Abstract");
    expect(body).toContain("Body here.");
  });

  it("does not hijack arbitrary markdown that happens to mention </pre>", () => {
    const md = "# Real markdown\n\nWe write code like </pre> sometimes.";
    const { meta } = parseFrontMatter(md);
    expect(meta).toEqual({});
  });

  it("parses bold-markdown front-matter (cip-0090 shape)", () => {
    const md = [
      "# CIP-0090: Onboard USDT0 to Canton",
      "",
      "**CIP:** 0090  ",
      "**Layer:** Governance / Ecosystem  ",
      "**Title:** Onboard USDT0 to Canton  ",
      "**Author(s):** W Eric Saraniecki   ",
      "**Type:** Governance  ",
      "**Status:** Approved  ",
      "**Created:** 2025-10-28 ",
      "",
      "## Abstract",
      "Body prose.",
    ].join("\n");
    const { meta, body } = parseFrontMatter(md);
    expect(meta.title).toBe("Onboard USDT0 to Canton");
    expect(meta.layer).toBe("Governance / Ecosystem");
    expect(meta.type).toBe("Governance");
    expect(meta.status).toBe("Approved");
    expect(meta.created).toBe("2025-10-28");
    expect(body).toContain("## Abstract");
    expect(body).toContain("Body prose.");
  });

  it("accepts bold-markdown with the colon outside the bold marker", () => {
    const md = ["**Title**: Whatever", "**Status**: Draft", "", "Body."].join(
      "\n",
    );
    const { meta } = parseFrontMatter(md);
    expect(meta.title).toBe("Whatever");
    expect(meta.status).toBe("Draft");
  });

  it("does not treat prose with bold emphasis as front-matter", () => {
    const md = "# Heading\n\nA paragraph with **emphasis**: not a key line.";
    const { meta } = parseFrontMatter(md);
    expect(meta).toEqual({});
  });
});

describe("extractRefs", () => {
  it("reads required/replaces from front matter", () => {
    const refs = extractRefs(
      { requires: "CIP-0001, CIP-0002", replaces: "CIP-0003" },
      "Body without references.",
      42,
    );
    expect(refs.requires).toEqual([1, 2]);
    expect(refs.replaces).toEqual([3]);
  });

  it("falls back to body header when front matter has no refs", () => {
    const body = "Replaces: CIP-0009\n\nLong prose follows.";
    const refs = extractRefs({}, body, 42);
    expect(refs.replaces).toEqual([9]);
  });

  it("treats superseded-by as replaced-by", () => {
    const refs = extractRefs({ "superseded-by": "CIP-0050" }, "", 42);
    expect(refs["replaced-by"]).toEqual([50]);
  });

  it("extracts mentions from prose, excluding stronger refs and self", () => {
    const body = "See CIP-0001 and CIP-0002 and CIP-0042 (self) and cip-0003.";
    const refs = extractRefs({ requires: "CIP-0001" }, body, 42);
    expect(refs.requires).toEqual([1]);
    // CIP-0001 excluded as stronger, CIP-0042 excluded as self.
    expect(refs.mentions).toEqual([2, 3]);
  });

  it("produces sorted, deduplicated mentions", () => {
    const body = "CIP-0009 CIP-0002 CIP-0009 CIP-0005";
    const refs = extractRefs({}, body, 1);
    expect(refs.mentions).toEqual([2, 5, 9]);
  });
});

describe("deriveTitle", () => {
  it("uses front-matter title when present", () => {
    expect(deriveTitle({ title: "My Title" }, "", "")).toBe("My Title");
  });

  it('strips a leading "CIP-NNNN:" prefix from the front-matter title', () => {
    expect(deriveTitle({ title: "CIP-0042: My Title" }, "", "")).toBe(
      "My Title",
    );
  });

  it('ignores a placeholder title that is just "CIP NNNN"', () => {
    const title = deriveTitle(
      { title: "CIP-0042" },
      "# Real Title\n\nbody",
      "",
    );
    expect(title).toBe("Real Title");
  });

  it("falls back to a heading inside the pre-heading region", () => {
    expect(deriveTitle({}, "body", "# CIP-0042: Pre Title\n")).toBe(
      "Pre Title",
    );
  });

  it("falls back to the first heading in the body", () => {
    expect(deriveTitle({}, "## Body Title\n\nrest", "")).toBe("Body Title");
  });

  it('returns "(untitled)" when nothing matches', () => {
    expect(deriveTitle({}, "no headings here", "")).toBe("(untitled)");
  });
});

describe("normalizeLayer", () => {
  it("prefers layer over type", () => {
    expect(normalizeLayer("Daml", "Standards Track")).toBe("Daml");
  });

  it("falls back to type when layer is empty", () => {
    expect(normalizeLayer("", "Process")).toBe("Process");
  });

  it('returns "Other" when both are missing', () => {
    expect(normalizeLayer("", "")).toBe("Other");
    expect(normalizeLayer(undefined, undefined)).toBe("Other");
  });
});

describe("parseCIPMarkdown", () => {
  it("produces a fully populated CIP object", () => {
    const md = [
      "# CIP-0042: Hello World",
      "<pre>",
      "Title: Hello World",
      "Author: Alice",
      "Status: Draft",
      "Type: Standards Track",
      "Layer: Daml",
      "Created: 2025-01-01",
      "Requires: CIP-0001",
      "</pre>",
      "",
      "## Motivation",
      "Refers back to CIP-0009 in passing.",
    ].join("\n");

    const cip = parseCIPMarkdown(42, md);

    expect(cip.num).toBe(42);
    expect(cip.id).toBe("cip-0042");
    expect(cip.title).toBe("Hello World");
    expect(cip.author).toBe("Alice");
    expect(cip.status).toBe("Draft");
    expect(cip.type).toBe("Standards Track");
    expect(cip.layer).toBe("Daml");
    expect(cip.group).toBe("Daml");
    expect(cip.created).toBe("2025-01-01");
    expect(cip.refs.requires).toEqual([1]);
    expect(cip.refs.mentions).toEqual([9]);
    expect(cip.body).toContain("## Motivation");
    expect(cip.raw).toBe(md);
  });

  it("zero-pads the cip id", () => {
    expect(parseCIPMarkdown(7, "<pre>Title: T</pre>").id).toBe("cip-0007");
    expect(parseCIPMarkdown(103, "<pre>Title: T</pre>").id).toBe("cip-0103");
  });

  it("fills empty fields with empty strings, not undefined", () => {
    const cip = parseCIPMarkdown(1, "Plain markdown without front matter.");
    expect(cip.author).toBe("");
    expect(cip.status).toBe("");
    expect(cip.layer).toBe("");
    expect(cip.refs.requires).toEqual([]);
    expect(cip.refs.mentions).toEqual([]);
  });

  it("rejects non-integer num", () => {
    expect(() => parseCIPMarkdown(1.5, "")).toThrow(TypeError);
    // @ts-expect-error — verifying the runtime DBC guard rejects a string
    expect(() => parseCIPMarkdown("42", "")).toThrow(TypeError);
    expect(() => parseCIPMarkdown(null as unknown as number, "")).toThrow(
      TypeError,
    );
  });

  it("rejects negative num", () => {
    expect(() => parseCIPMarkdown(-1, "")).toThrow(TypeError);
  });

  it("rejects non-string md", () => {
    expect(() => parseCIPMarkdown(1, null as unknown as string)).toThrow(
      TypeError,
    );
    // @ts-expect-error — verifying the runtime DBC guard rejects a number
    expect(() => parseCIPMarkdown(1, 42)).toThrow(TypeError);
  });
});
