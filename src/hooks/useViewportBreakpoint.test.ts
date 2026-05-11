import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useViewportBreakpoint } from "./useViewportBreakpoint";

type Listener = (event: MediaQueryListEvent) => void;

function installMatchMedia(
  initialWidth: number,
  initialHeight: number = 900,
): { setSize: (w: number, h: number) => void } {
  let width = initialWidth;
  let height = initialHeight;
  const listenersByQuery = new Map<string, Set<Listener>>();

  const matches = (query: string): boolean => {
    const maxW = /max-width:\s*(\d+)px/.exec(query);
    if (maxW?.[1] !== undefined) return width <= Number(maxW[1]);
    const minW = /min-width:\s*(\d+)px/.exec(query);
    if (minW?.[1] !== undefined) return width >= Number(minW[1]);
    const maxH = /max-height:\s*(\d+)px/.exec(query);
    if (maxH?.[1] !== undefined) return height <= Number(maxH[1]);
    const minH = /min-height:\s*(\d+)px/.exec(query);
    if (minH?.[1] !== undefined) return height >= Number(minH[1]);
    return false;
  };

  window.matchMedia = ((query: string) => {
    const list = listenersByQuery.get(query) ?? new Set<Listener>();
    listenersByQuery.set(query, list);
    return {
      matches: matches(query),
      media: query,
      onchange: null,
      addEventListener: (_: string, fn: Listener) => list.add(fn),
      removeEventListener: (_: string, fn: Listener) => list.delete(fn),
      addListener: (fn: Listener) => list.add(fn),
      removeListener: (fn: Listener) => list.delete(fn),
      dispatchEvent: () => false,
    } as unknown as MediaQueryList;
  }) as typeof window.matchMedia;

  return {
    setSize: (w: number, h: number) => {
      width = w;
      height = h;
      for (const [query, listeners] of listenersByQuery) {
        const event = {
          matches: matches(query),
          media: query,
        } as MediaQueryListEvent;
        for (const fn of listeners) fn(event);
      }
    },
  };
}

describe("useViewportBreakpoint", () => {
  let original: typeof window.matchMedia;
  beforeEach(() => {
    original = window.matchMedia;
  });
  afterEach(() => {
    window.matchMedia = original;
    vi.restoreAllMocks();
  });

  it("returns 'mobile' at 360x800 (portrait phone)", () => {
    installMatchMedia(360, 800);
    const { result } = renderHook(() => useViewportBreakpoint());
    expect(result.current).toBe("mobile");
  });

  it("returns 'tablet' at 700x1024 (tablet portrait)", () => {
    installMatchMedia(700, 1024);
    const { result } = renderHook(() => useViewportBreakpoint());
    expect(result.current).toBe("tablet");
  });

  it("returns 'desktop' at 1200x900", () => {
    installMatchMedia(1200, 900);
    const { result } = renderHook(() => useViewportBreakpoint());
    expect(result.current).toBe("desktop");
  });

  it("returns 'mobile' at 844x390 (landscape phone) - short height", () => {
    installMatchMedia(844, 390);
    const { result } = renderHook(() => useViewportBreakpoint());
    expect(result.current).toBe("mobile");
  });

  it("returns 'mobile' at 932x430 (iPhone 15 Pro Max landscape) - height drives it even though width >900", () => {
    installMatchMedia(932, 430);
    const { result } = renderHook(() => useViewportBreakpoint());
    expect(result.current).toBe("mobile");
  });

  it("returns 'mobile' at 1200x400 (low-height windowed browser)", () => {
    installMatchMedia(1200, 400);
    const { result } = renderHook(() => useViewportBreakpoint());
    expect(result.current).toBe("mobile");
  });

  it("returns 'tablet' at 844x800 (small landscape window with normal height)", () => {
    installMatchMedia(844, 800);
    const { result } = renderHook(() => useViewportBreakpoint());
    expect(result.current).toBe("tablet");
  });

  it("updates when viewport crosses breakpoint", () => {
    const mm = installMatchMedia(360, 800);
    const { result } = renderHook(() => useViewportBreakpoint());
    expect(result.current).toBe("mobile");
    act(() => mm.setSize(900, 800));
    expect(result.current).toBe("tablet");
    act(() => mm.setSize(1200, 800));
    expect(result.current).toBe("desktop");
    // Now rotate to landscape phone - height drops, width stays 844
    act(() => mm.setSize(844, 390));
    expect(result.current).toBe("mobile");
  });
});
