import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const META_TAGS: Array<[string, string, string]> = [
  ["name", "description", "STATIC DESC"],
  ["property", "og:title", "STATIC OG TITLE"],
  ["property", "og:description", "STATIC OG DESC"],
  ["name", "twitter:title", "STATIC TW TITLE"],
  ["name", "twitter:description", "STATIC TW DESC"],
];

function setupHead(): void {
  while (document.head.firstChild) {
    document.head.removeChild(document.head.firstChild);
  }
  const titleEl = document.createElement("title");
  titleEl.textContent = "STATIC TITLE";
  document.head.appendChild(titleEl);
  for (const [attr, key, value] of META_TAGS) {
    const meta = document.createElement("meta");
    meta.setAttribute(attr, key);
    meta.setAttribute("content", value);
    document.head.appendChild(meta);
  }
  document.title = "STATIC TITLE";
}

function getMeta(selector: string): string {
  return document.querySelector<HTMLMetaElement>(selector)?.content ?? "";
}

describe("useDocumentMeta", () => {
  beforeEach(() => {
    setupHead();
  });
  afterEach(() => {
    cleanup();
  });

  it("updates title, description, og/twitter title and description when set", async () => {
    // Import after head is populated so the module captures statics.
    const { useDocumentMeta } = await import("./useDocumentMeta");

    function Probe() {
      useDocumentMeta({ title: "Page Title", description: "Page Desc" });
      return null;
    }

    render(<Probe />);
    expect(document.title).toBe("Page Title");
    expect(getMeta('meta[name="description"]')).toBe("Page Desc");
    expect(getMeta('meta[property="og:description"]')).toBe("Page Desc");
    expect(getMeta('meta[name="twitter:description"]')).toBe("Page Desc");
    expect(getMeta('meta[property="og:title"]')).toBe("Page Title");
    expect(getMeta('meta[name="twitter:title"]')).toBe("Page Title");
  });

  it("restores static values on unmount", async () => {
    const { useDocumentMeta } = await import("./useDocumentMeta");

    function Probe() {
      useDocumentMeta({ title: "Page Title", description: "Page Desc" });
      return null;
    }

    const { unmount } = render(<Probe />);
    unmount();

    expect(document.title).toBe("STATIC TITLE");
    expect(getMeta('meta[name="description"]')).toBe("STATIC DESC");
    expect(getMeta('meta[property="og:title"]')).toBe("STATIC OG TITLE");
    expect(getMeta('meta[name="twitter:title"]')).toBe("STATIC TW TITLE");
  });
});
