import { describe, expect, it } from "vitest";
import { parseOfficialIndexMarkdown } from "./_index-parser";

describe("parseOfficialIndexMarkdown", () => {
  it("returns an empty array on empty input", () => {
    expect(parseOfficialIndexMarkdown("")).toEqual([]);
  });

  it("parses one row under one section", () => {
    const md = [
      "## Standards Track CIPs",
      "",
      "| Number | Title | Status |",
      "| --- | --- | --- |",
      "| [CIP-0012](https://github.com/x/cips/blob/main/cip-0012/cip-0012.md) | Minor Adjustments | Final |",
    ].join("\n");
    const result = parseOfficialIndexMarkdown(md);
    expect(result).toEqual([
      {
        num: 12,
        section: "Standards Track",
        title: "Minor Adjustments",
        status: "Final",
        githubUrl: "https://github.com/x/cips/blob/main/cip-0012/cip-0012.md",
      },
    ]);
  });

  it("groups rows under the preceding ## section header", () => {
    const md = [
      "## Tokenomics CIPs",
      "| [CIP-0001](https://x/cip-0001.md) | A | Final |",
      "## Governance CIPs",
      "| [CIP-0009](https://x/cip-0009.md) | B | Final |",
    ].join("\n");
    const result = parseOfficialIndexMarkdown(md);
    expect(result.map((r) => [r.num, r.section])).toEqual([
      [1, "Tokenomics"],
      [9, "Governance"],
    ]);
  });

  it("ignores rows outside any section (no preceding header)", () => {
    const md = "| [CIP-0001](https://x/cip-0001.md) | A | Final |";
    expect(parseOfficialIndexMarkdown(md)).toEqual([]);
  });

  it("strips a trailing 'CIPs' suffix from the section name", () => {
    const md = [
      "## Process CIPs",
      "| [CIP-0000](https://x/cip-0000.md) | CIP Process | Active |",
    ].join("\n");
    expect(parseOfficialIndexMarkdown(md)[0]?.section).toBe("Process");
  });

  it("handles a section name that already lacks the CIPs suffix", () => {
    const md = [
      "## Daml",
      "| [CIP-0107](https://x/cip-0107.md) | Stuff | Approved |",
    ].join("\n");
    expect(parseOfficialIndexMarkdown(md)[0]?.section).toBe("Daml");
  });

  it("skips header divider rows and table headers", () => {
    const md = [
      "## Standards Track CIPs",
      "",
      "| Number | Title | Status |",
      "| --- | --- | --- |",
      "| [CIP-0012](https://x/cip-0012.md) | Minor | Final |",
    ].join("\n");
    expect(parseOfficialIndexMarkdown(md)).toHaveLength(1);
  });

  it("trims whitespace inside cells", () => {
    const md = [
      "## Standards Track CIPs",
      "|   [CIP-0012](https://x/cip-0012.md)   |   Title with spaces   |   Final   |",
    ].join("\n");
    const row = parseOfficialIndexMarkdown(md)[0];
    expect(row?.title).toBe("Title with spaces");
    expect(row?.status).toBe("Final");
  });

  it("dedupes when the same CIP appears in two sections (last wins)", () => {
    const md = [
      "## Tokenomics CIPs",
      "| [CIP-0001](https://x/cip-0001.md) | A | Replaced |",
      "## Governance CIPs",
      "| [CIP-0001](https://x/cip-0001.md) | A | Final |",
    ].join("\n");
    const result = parseOfficialIndexMarkdown(md);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      num: 1,
      section: "Governance",
      status: "Final",
    });
  });

  it("ignores markdown outside table rows (prose, headings, etc)", () => {
    const md = [
      "# CIP Index",
      "",
      "> Reference index ...",
      "",
      "## Standards Track CIPs",
      "",
      "Some prose describing the section.",
      "",
      "| [CIP-0012](https://x/cip-0012.md) | Title | Final |",
    ].join("\n");
    expect(parseOfficialIndexMarkdown(md)).toHaveLength(1);
  });
});
