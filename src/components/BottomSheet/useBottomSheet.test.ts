import { describe, expect, it } from "vitest";
import { type DragSettleInput, resolveSnap, type Snap } from "./useBottomSheet";

describe("resolveSnap", () => {
  const ranges = { half: 0.55, full: 0.95 };
  const base: Omit<DragSettleInput, "currentHeightRatio"> = {
    ranges,
    velocity: 0,
    direction: "neutral",
    startSnap: "half",
    dismissThreshold: 0.25,
  };

  it("snaps to nearest target when released", () => {
    expect(resolveSnap({ ...base, currentHeightRatio: 0.5 })).toBe<Snap>(
      "half",
    );
    expect(resolveSnap({ ...base, currentHeightRatio: 0.78 })).toBe<Snap>(
      "full",
    );
    expect(resolveSnap({ ...base, currentHeightRatio: 0.18 })).toBe<Snap>(
      "hidden",
    );
  });

  it("downward flick dismisses regardless of position", () => {
    const result = resolveSnap({
      currentHeightRatio: 0.5,
      ranges,
      velocity: 1.2,
      direction: "down",
      startSnap: "half",
      dismissThreshold: 0.25,
    });
    expect(result).toBe<Snap>("hidden");
  });

  it("upward flick from half goes to full", () => {
    const result = resolveSnap({
      currentHeightRatio: 0.6,
      ranges,
      velocity: 1.2,
      direction: "up",
      startSnap: "half",
      dismissThreshold: 0.25,
    });
    expect(result).toBe<Snap>("full");
  });

  it("auto snap stays auto when start was auto", () => {
    const result = resolveSnap({
      currentHeightRatio: 0.4,
      ranges,
      velocity: 0,
      direction: "neutral",
      startSnap: "auto",
      dismissThreshold: 0.25,
    });
    expect(result).toBe<Snap>("auto");
  });
});
