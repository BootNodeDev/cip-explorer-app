import type * as React from "react";
import { useCallback, useEffect, useRef, useState } from "react";

export type Snap = "hidden" | "half" | "full" | "auto";

export interface SnapRanges {
  half: number;
  full: number;
}

export interface DragSettleInput {
  currentHeightRatio: number;
  ranges: SnapRanges;
  velocity: number;
  direction: "up" | "down" | "neutral";
  startSnap: Snap;
  dismissThreshold: number;
}

const FLICK_VELOCITY = 0.8;

// Pure decision function: where should the sheet settle after a release?
// Extracted so we can unit-test the logic without a DOM.
export function resolveSnap({
  currentHeightRatio,
  ranges,
  velocity,
  direction,
  startSnap,
  dismissThreshold,
}: DragSettleInput): Snap {
  if (startSnap === "auto") return "auto";

  if (velocity > FLICK_VELOCITY) {
    if (direction === "down") return "hidden";
    if (direction === "up") return "full";
  }

  if (currentHeightRatio <= dismissThreshold) return "hidden";

  const distHalf = Math.abs(currentHeightRatio - ranges.half);
  const distFull = Math.abs(currentHeightRatio - ranges.full);
  return distFull < distHalf ? "full" : "half";
}

interface UseBottomSheetOptions {
  open: boolean;
  snap: Snap;
  onSnapChange: (snap: Snap) => void;
  onDismiss: () => void;
}

interface GrabberHandlers {
  onPointerDown: (event: React.PointerEvent<HTMLElement>) => void;
  onPointerMove: (event: React.PointerEvent<HTMLElement>) => void;
  onPointerUp: (event: React.PointerEvent<HTMLElement>) => void;
  onPointerCancel: (event: React.PointerEvent<HTMLElement>) => void;
  onClick: () => void;
}

interface UseBottomSheetApi {
  heightStyle: string;
  grabberHandlers: GrabberHandlers;
  isDragging: boolean;
}

const RANGES: SnapRanges = { half: 0.55, full: 0.95 };
const DISMISS_THRESHOLD = 0.25;

const ratioForSnap = (snap: Snap): number => {
  if (snap === "full") return RANGES.full;
  if (snap === "half") return RANGES.half;
  return 0;
};

export function useBottomSheet({
  open,
  snap,
  onSnapChange,
  onDismiss,
}: UseBottomSheetOptions): UseBottomSheetApi {
  const [dragRatio, setDragRatio] = useState<number | null>(null);
  const dragStartRef = useRef<{ y: number; t: number; startSnap: Snap } | null>(
    null,
  );
  const lastMoveRef = useRef<{ y: number; t: number } | null>(null);

  const isDragging = dragRatio !== null;

  const heightStyle =
    snap === "auto"
      ? "auto"
      : dragRatio !== null
        ? `${dragRatio * 100}svh`
        : open
          ? `${ratioForSnap(snap) * 100}svh`
          : "0svh";

  const onPointerDown = useCallback(
    (event: React.PointerEvent<HTMLElement>): void => {
      if (snap === "auto") return;
      const target = event.currentTarget;
      target.setPointerCapture?.(event.pointerId);
      const now = performance.now();
      dragStartRef.current = { y: event.clientY, t: now, startSnap: snap };
      lastMoveRef.current = { y: event.clientY, t: now };
      setDragRatio(ratioForSnap(snap));
    },
    [snap],
  );

  const onPointerMove = useCallback(
    (event: React.PointerEvent<HTMLElement>): void => {
      if (!dragStartRef.current) return;
      const vh = window.innerHeight || 1;
      const deltaPx = dragStartRef.current.y - event.clientY;
      const startRatio = ratioForSnap(dragStartRef.current.startSnap);
      const nextRatio = Math.max(
        0,
        Math.min(RANGES.full, startRatio + deltaPx / vh),
      );
      setDragRatio(nextRatio);
      lastMoveRef.current = { y: event.clientY, t: performance.now() };
    },
    [],
  );

  const settle = useCallback(
    (event: React.PointerEvent<HTMLElement>): void => {
      const target = event.currentTarget;
      target.releasePointerCapture?.(event.pointerId);
      const start = dragStartRef.current;
      const last = lastMoveRef.current;
      dragStartRef.current = null;
      lastMoveRef.current = null;
      if (!start || dragRatio === null) {
        setDragRatio(null);
        return;
      }

      let velocity = 0;
      let direction: "up" | "down" | "neutral" = "neutral";
      if (last && last.t > start.t) {
        const dtSeconds = (last.t - start.t) / 1000;
        const vh = window.innerHeight || 1;
        const dyRatio = (start.y - last.y) / vh;
        velocity = Math.abs(dyRatio) / Math.max(dtSeconds, 0.016);
        direction = dyRatio > 0 ? "up" : dyRatio < 0 ? "down" : "neutral";
      }

      const next = resolveSnap({
        currentHeightRatio: dragRatio,
        ranges: RANGES,
        velocity,
        direction,
        startSnap: start.startSnap,
        dismissThreshold: DISMISS_THRESHOLD,
      });
      setDragRatio(null);
      if (next === "hidden") {
        onDismiss();
        return;
      }
      if (next !== snap) onSnapChange(next);
    },
    [dragRatio, onDismiss, onSnapChange, snap],
  );

  const onClick = useCallback((): void => {
    if (snap === "half") onSnapChange("full");
  }, [snap, onSnapChange]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") onDismiss();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onDismiss]);

  return {
    heightStyle,
    grabberHandlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: settle,
      onPointerCancel: settle,
      onClick,
    },
    isDragging,
  };
}
