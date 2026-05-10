import { useEffect, useState } from "react";

const STORAGE_KEY = "cip-explorer.sideWidth.v1";
const DEFAULT_WIDTH = 380;
const MIN_WIDTH = 280;
const MAX_WIDTH = 800;

function clamp(value: number): number {
  return Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, value));
}

function loadInitialWidth(): number {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const width = Math.round(parseFloat(stored));
      if (Number.isFinite(width)) return clamp(width);
    }
  } catch (_error) {
    /* ignore */
  }

  return DEFAULT_WIDTH;
}

export interface UseSideWidth {
  sideWidth: number;
  setSideWidth: (n: number | ((prev: number) => number)) => void;
  resizing: boolean;
  startResize: (e: React.MouseEvent) => void;
  resetSideWidth: () => void;
  nudge: (dir: number) => void;
  DEFAULT_WIDTH: number;
  MIN_WIDTH: number;
  MAX_WIDTH: number;
}

// Pointer-driven resize for the detail panel. Returns the current width plus a
// `startResize` mousedown handler that binds window-level listeners until
// mouseup, so dragging works even when the cursor leaves the resize strip.
export function useSideWidth(): UseSideWidth {
  const [sideWidth, setSideWidth] = useState<number>(loadInitialWidth);
  const [resizing, setResizing] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, String(sideWidth));
    } catch (_error) {
      /* quota */
    }
  }, [sideWidth]);

  const startResize = (event: React.MouseEvent): void => {
    event.preventDefault();
    setResizing(true);
    document.body.classList.add("is-resizing-side");

    const startX = event.clientX;
    const startWidth = sideWidth;

    const onMove = (moveEvent: MouseEvent): void => {
      // The panel docks to the right, so leftward cursor movement (negative
      // raw dx) widens the panel — we invert by subtracting from startX.
      const deltaX = startX - moveEvent.clientX;
      setSideWidth(clamp(startWidth + deltaX));
    };
    const onUp = (): void => {
      setResizing(false);
      document.body.classList.remove("is-resizing-side");
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const resetSideWidth = (): void => setSideWidth(DEFAULT_WIDTH);

  const nudge = (direction: number): void =>
    setSideWidth((width) => clamp(width + direction * 20));

  return {
    sideWidth,
    setSideWidth,
    resizing,
    startResize,
    resetSideWidth,
    nudge,
    DEFAULT_WIDTH,
    MIN_WIDTH,
    MAX_WIDTH,
  };
}
