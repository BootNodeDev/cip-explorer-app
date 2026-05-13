import { describe, expect, it } from "vitest";
import { reconcileWithOfficialIndex } from "./officialIndex";
import type { Cip } from "./types";

function stubCip(overrides: Partial<Cip>): Cip {
  return {
    num: 0,
    id: "cip-0000",
    title: "",
    author: "",
    type: "Tokenomics",
    status: "Approved",
    layer: "",
    category: "",
    group: "Tokenomics",
    created: "",
    body: "",
    refs: {
      requires: [],
      replaces: [],
      "replaced-by": [],
      obsoletes: [],
      mentions: [],
    },
    raw: "",
    sourceLinks: [],
    ...overrides,
  };
}

describe("reconcileWithOfficialIndex", () => {
  it("passes the corpus through unchanged when the index is null", () => {
    const cips = [stubCip({ num: 1, status: "Approved" })];
    expect(reconcileWithOfficialIndex(cips, null)).toBe(cips);
  });

  it("passes through unchanged when the index is empty", () => {
    const cips = [stubCip({ num: 1, status: "Approved" })];
    const result = reconcileWithOfficialIndex(cips, {
      entries: [],
      fetchedAt: "now",
    });
    expect(result).toBe(cips);
  });

  it("overrides status, type, and group from the index", () => {
    const cips = [
      stubCip({
        num: 82,
        status: "Active",
        type: "Tokenomics",
        group: "Tokenomics",
      }),
    ];
    const reconciled = reconcileWithOfficialIndex(cips, {
      entries: [
        {
          num: 82,
          section: "Tokenomics",
          title: "Development Fund",
          status: "Approved",
          githubUrl: "https://x/cip-0082.md",
        },
      ],
      fetchedAt: "now",
    });
    expect(reconciled[0]).toMatchObject({
      status: "Approved",
      type: "Tokenomics",
      group: "Tokenomics",
      officialIndex: {
        section: "Tokenomics",
        status: "Approved",
      },
    });
  });

  it("reclassifies the group when the section disagrees", () => {
    const cips = [
      stubCip({
        num: 100,
        type: "Tokenomics",
        group: "Tokenomics",
        status: "Active",
      }),
    ];
    const reconciled = reconcileWithOfficialIndex(cips, {
      entries: [
        {
          num: 100,
          section: "Governance",
          title: "Dev Fund Governance",
          status: "Approved",
          githubUrl: "https://x/cip-0100.md",
        },
      ],
      fetchedAt: "now",
    });
    expect(reconciled[0]?.group).toBe("Governance");
    expect(reconciled[0]?.type).toBe("Governance");
  });

  it("leaves CIPs absent from the index untouched", () => {
    const cips = [
      stubCip({ num: 1, status: "Final", group: "Tokenomics" }),
      stubCip({ num: 2, status: "Withdrawn", group: "Governance" }),
    ];
    const reconciled = reconcileWithOfficialIndex(cips, {
      entries: [
        {
          num: 1,
          section: "Tokenomics",
          title: "x",
          status: "Final",
          githubUrl: "https://x/cip-0001.md",
        },
      ],
      fetchedAt: "now",
    });
    expect(reconciled[0]?.officialIndex).toBeDefined();
    expect(reconciled[1]?.officialIndex).toBeUndefined();
    expect(reconciled[1]).toBe(cips[1]);
  });
});
