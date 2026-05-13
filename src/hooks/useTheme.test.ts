import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadStoredTheme, saveStoredTheme } from "./useTheme";

const KEY = "cip-explorer.theme";

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("loadStoredTheme", () => {
  it("returns null when nothing is stored", () => {
    expect(loadStoredTheme()).toBeNull();
  });

  it("returns the stored preference for valid values", () => {
    localStorage.setItem(KEY, "light");
    expect(loadStoredTheme()).toBe("light");
    localStorage.setItem(KEY, "dark");
    expect(loadStoredTheme()).toBe("dark");
  });

  it("returns null for unrecognised values (incl. the retired 'system')", () => {
    localStorage.setItem(KEY, "system");
    expect(loadStoredTheme()).toBeNull();
    localStorage.setItem(KEY, "neon");
    expect(loadStoredTheme()).toBeNull();
  });
});

describe("saveStoredTheme", () => {
  it("round-trips a value", () => {
    saveStoredTheme("light");
    expect(loadStoredTheme()).toBe("light");
  });

  it("swallows quota errors silently", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    expect(() => saveStoredTheme("light")).not.toThrow();
  });
});
