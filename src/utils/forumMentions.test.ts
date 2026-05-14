import { describe, expect, it } from "vitest";
import {
  buildMentionsIndex,
  extractCipRefs,
  type ForumMessage,
  findMentions,
  matchesAllTokens,
  normalizeForSearch,
  tokenizeQuery,
} from "./forumMentions";

describe("extractCipRefs", () => {
  it("matches canonical CIP-NNNN form", () => {
    expect(extractCipRefs("See CIP-0056 for details.")).toEqual([56]);
  });

  it("normalises leading zeros across forms", () => {
    expect(extractCipRefs("CIP-1, CIP-01, CIP-0001 all the same.")).toEqual([
      1,
    ]);
  });

  it("matches spaced and unspaced variants", () => {
    expect(extractCipRefs("CIP 56 and CIP56 and CIP#56")).toEqual([56]);
  });

  it("is case-insensitive", () => {
    expect(extractCipRefs("cip-42 — CIP-42 — Cip-42")).toEqual([42]);
  });

  it("collects multiple distinct refs in one body, sorted", () => {
    expect(
      extractCipRefs("CIP-0007 references CIP-0001 and supersedes CIP-0003."),
    ).toEqual([1, 3, 7]);
  });

  it("does NOT match 'encipher' or words containing 'cip'", () => {
    expect(
      extractCipRefs("Use the encipher routine; recipients vary."),
    ).toEqual([]);
  });

  it("does NOT match when the trailing context is a word char", () => {
    // CIP-0001a is a different identifier; don't claim it as cip 1.
    expect(extractCipRefs("Reference: CIP-0001abc — unrelated.")).toEqual([]);
  });

  it("ignores cip 0 (no such proposal)", () => {
    expect(extractCipRefs("CIP-0000 and CIP-0")).toEqual([]);
  });

  it("returns empty for empty input", () => {
    expect(extractCipRefs("")).toEqual([]);
    expect(extractCipRefs("nothing here")).toEqual([]);
  });
});

const fakeMsg = (
  id: number,
  subject: string,
  cipRefs: number[],
): ForumMessage => ({
  id,
  group: "globalSyncForum",
  url: `https://example.com/${id}`,
  subject,
  topicSlug: null,
  topicId: null,
  author: "Test",
  publishedAt: "2026-05-01T00:00:00Z",
  isReply: false,
  bodyText: "",
  cipRefs,
});

describe("findMentions", () => {
  it("returns only messages whose cipRefs include the target", () => {
    const messages = [
      fakeMsg(1, "About CIP-0001", [1]),
      fakeMsg(2, "About CIP-0002", [2]),
      fakeMsg(3, "Re: cross-cutting", [1, 2]),
    ];
    expect(findMentions(messages, 1).map((m) => m.id)).toEqual([1, 3]);
    expect(findMentions(messages, 2).map((m) => m.id)).toEqual([2, 3]);
    expect(findMentions(messages, 999)).toEqual([]);
  });
});

describe("buildMentionsIndex", () => {
  it("aggregates counts across messages", () => {
    const messages = [
      fakeMsg(1, "a", [1]),
      fakeMsg(2, "b", [1, 2]),
      fakeMsg(3, "c", [2, 3]),
    ];
    const idx = buildMentionsIndex(messages);
    expect(idx.get(1)).toBe(2);
    expect(idx.get(2)).toBe(2);
    expect(idx.get(3)).toBe(1);
    expect(idx.get(999)).toBeUndefined();
  });
});

describe("normalizeForSearch", () => {
  it("collapses separators between letter and digit", () => {
    expect(normalizeForSearch("ERC-20")).toBe("erc20");
    expect(normalizeForSearch("ERC 20")).toBe("erc20");
    expect(normalizeForSearch("ERC#20")).toBe("erc20");
    expect(normalizeForSearch("ERC_20")).toBe("erc20");
    expect(normalizeForSearch("ERC20")).toBe("erc20");
  });

  it("does NOT collapse digit→letter boundaries (preserves prose)", () => {
    // "20 tokens" should stay as two words — otherwise word-boundary
    // searches for "tokens" break. Token IDs in this corpus are always
    // alpha-then-digit (ERC-20, CIP-0042), never the reverse.
    expect(normalizeForSearch("20 tokens")).toBe("20 tokens");
    expect(normalizeForSearch("3 days")).toBe("3 days");
  });

  it("lowercases case-insensitively", () => {
    expect(normalizeForSearch("CIP-0056")).toBe("cip0056");
    expect(normalizeForSearch("cip-0056")).toBe("cip0056");
  });

  it("preserves separators between two letters", () => {
    // we do NOT want "high-level" to become "highlevel" — that's just a
    // hyphenated word, not a token reference
    expect(normalizeForSearch("high-level")).toBe("high-level");
  });

  it("preserves separators between two digits", () => {
    expect(normalizeForSearch("2025-01-09")).toBe("2025-01-09");
  });

  it("handles multi-token strings without collapsing word boundaries", () => {
    expect(normalizeForSearch("ERC-20 tokens on Canton")).toBe(
      "erc20 tokens on canton",
    );
  });

  it("pads CIP numbers to the canonical 4-digit form", () => {
    expect(normalizeForSearch("CIP-56")).toBe("cip0056");
    expect(normalizeForSearch("CIP56")).toBe("cip0056");
    expect(normalizeForSearch("CIP-0056")).toBe("cip0056");
    expect(normalizeForSearch("cip-1")).toBe("cip0001");
    expect(normalizeForSearch("CIP_0042")).toBe("cip0042");
  });

  it("only pads CIP refs, leaves other letter-digit tokens alone", () => {
    expect(normalizeForSearch("ERC-20")).toBe("erc20");
    expect(normalizeForSearch("EIP-1559")).toBe("eip1559");
    expect(normalizeForSearch("Splice 0.5.16")).toBe("splice0.5.16");
  });
});

describe("tokenizeQuery + CIP forms", () => {
  it("joins 'cip <digits>' into one canonical token before splitting", () => {
    expect(tokenizeQuery("cip 56")).toEqual(["cip0056"]);
    expect(tokenizeQuery("CIP 0042")).toEqual(["cip0042"]);
  });

  it("treats 'cip 56 audit' as canonical-cip + audit", () => {
    expect(tokenizeQuery("cip 56 audit")).toEqual(["cip0056", "audit"]);
  });

  it("doesn't touch other letter-then-space-then-digit patterns", () => {
    // ERC and 20 are still two tokens; "ERC-20" written without separator
    // works because of the normalizer's letter→digit collapse, but the
    // user typing "ERC 20" doesn't get special treatment beyond standard
    // tokenization.
    expect(tokenizeQuery("ERC 20")).toEqual(["erc", "20"]);
  });
});

describe("tokenizeQuery", () => {
  it("splits on whitespace, normalises each token", () => {
    expect(tokenizeQuery("ERC-20 audit")).toEqual(["erc20", "audit"]);
  });

  it("returns empty array for empty / whitespace-only queries", () => {
    expect(tokenizeQuery("")).toEqual([]);
    expect(tokenizeQuery("   ")).toEqual([]);
  });

  it("collapses adjacent whitespace", () => {
    expect(tokenizeQuery("foo   bar")).toEqual(["foo", "bar"]);
  });
});

describe("matchesAllTokens", () => {
  const haystack = normalizeForSearch(
    "Discussion of ERC-20 audits on CIP-0056",
  );

  it("matches when every token is present", () => {
    expect(matchesAllTokens(haystack, ["erc20", "audit"])).toBe(true);
    expect(matchesAllTokens(haystack, ["cip0056"])).toBe(true);
  });

  it("does not match when any token is missing", () => {
    expect(matchesAllTokens(haystack, ["erc20", "missing"])).toBe(false);
  });

  it("matches when token list is empty (no filter)", () => {
    expect(matchesAllTokens(haystack, [])).toBe(true);
  });
});
