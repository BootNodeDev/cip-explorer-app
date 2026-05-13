import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadPinned, savePinned } from "./pins";

const KEY = "test.pins";

beforeEach(() => {
  sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("loadPinned", () => {
  it("returns an empty Map when nothing is stored", () => {
    expect(loadPinned(KEY).size).toBe(0);
  });

  it("returns an empty Map when stored JSON is malformed", () => {
    sessionStorage.setItem(KEY, "{not json");
    expect(loadPinned(KEY).size).toBe(0);
  });

  it("returns an empty Map when stored payload is not an array of pairs", () => {
    sessionStorage.setItem(KEY, JSON.stringify({ id: 42 }));
    expect(loadPinned(KEY).size).toBe(0);
  });

  it("drops entries with non-finite coordinates", () => {
    sessionStorage.setItem(
      KEY,
      JSON.stringify([
        [1, { x: 10, y: 20 }],
        [2, { x: Number.NaN, y: 0 }],
        [3, { x: 0, y: Number.POSITIVE_INFINITY }],
      ]),
    );
    const pins = loadPinned(KEY);
    expect(pins.size).toBe(1);
    expect(pins.get(1)).toEqual({ x: 10, y: 20 });
  });

  it("drops entries with non-integer ids", () => {
    sessionStorage.setItem(
      KEY,
      JSON.stringify([
        [1, { x: 10, y: 20 }],
        ["nope", { x: 0, y: 0 }],
        [1.5, { x: 0, y: 0 }],
      ]),
    );
    const pins = loadPinned(KEY);
    expect(pins.size).toBe(1);
    expect(pins.get(1)).toEqual({ x: 10, y: 20 });
  });
});

describe("savePinned", () => {
  it("round-trips through loadPinned", () => {
    const original = new Map([
      [1, { x: 10, y: 20 }],
      [42, { x: -5.5, y: 100.25 }],
    ]);
    savePinned(KEY, original);
    const restored = loadPinned(KEY);
    expect(restored.size).toBe(2);
    expect(restored.get(1)).toEqual({ x: 10, y: 20 });
    expect(restored.get(42)).toEqual({ x: -5.5, y: 100.25 });
  });

  it("clears storage when the map is empty", () => {
    sessionStorage.setItem(KEY, JSON.stringify([[1, { x: 0, y: 0 }]]));
    savePinned(KEY, new Map());
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it("swallows quota errors silently", () => {
    const spy = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("quota");
      });
    expect(() => savePinned(KEY, new Map([[1, { x: 0, y: 0 }]]))).not.toThrow();
    expect(spy).toHaveBeenCalled();
  });
});
