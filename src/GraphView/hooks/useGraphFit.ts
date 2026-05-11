/* biome-ignore-all lint/correctness/useExhaustiveDependencies: the auto-refit useEffect at the bottom of this hook accepts a parameterised deps array (`refitDeps`), which Biome rejects as "not a literal". The hook is the right home for the trigger logic; the suppression is the price. */

import { type MutableRefObject, useEffect, useRef } from "react";
import type { GraphNode, GraphState, Transform } from "../types";

interface FitOptions {
  animate?: boolean;
}

interface UseGraphFitOptions {
  stateRef: MutableRefObject<GraphState>;
  transform: Transform;
  setTransform: (next: Transform) => void;
  hiddenGroups: Set<string>;
  // When supplied, the hook auto-refits whenever any entry changes. Gated
  // by `stateRef.current.didInitialFit` so it doesn't race the simulation's
  // first cool-down fit.
  refitDeps?: ReadonlyArray<unknown>;
  refitDelay?: number;
  // Camera padding (CSS pixels) and the [min, max] scale envelope.
  padding?: number;
  scaleBounds?: [number, number];
  // Floor on the bounding box so a graph collapsed to a single point still
  // produces a finite scale.
  minBoundsExtent?: number;
}

interface UseGraphFitApi {
  tweenTo: (target: Transform, duration?: number) => void;
  fitToVisible: (options?: FitOptions) => void;
  // Fit to a filtered subset (e.g. selection + neighbours).
  fitToNodes: (
    predicate: (node: GraphNode) => boolean,
    options?: FitOptions,
  ) => void;
}

interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

const EMPTY_BOUNDS: Bounds = {
  minX: Infinity,
  maxX: -Infinity,
  minY: Infinity,
  maxY: -Infinity,
};

// Smooth camera tween + bounding-box fit for the graph view. Returns
// imperative handles plus an internal effect that auto-refits whenever
// `refitDeps` changes (after the initial cool-down fit has run).
export function useGraphFit({
  stateRef,
  transform,
  setTransform,
  hiddenGroups,
  refitDeps,
  refitDelay = 350,
  padding = 100,
  scaleBounds = [0.3, 2.0],
  minBoundsExtent = 50,
}: UseGraphFitOptions): UseGraphFitApi {
  const tweenRef = useRef(0);

  const transformRef = useRef(transform);
  useEffect(() => {
    transformRef.current = transform;
  }, [transform]);

  const tweenTo = (target: Transform, duration = 450): void => {
    cancelAnimationFrame(tweenRef.current);

    const start = { ...transformRef.current };
    const startTime = performance.now();
    const ease = (progress: number): number => 1 - (1 - progress) ** 3;

    const step = (): void => {
      const progress = Math.min(1, (performance.now() - startTime) / duration);
      const eased = ease(progress);
      setTransform({
        x: start.x + (target.x - start.x) * eased,
        y: start.y + (target.y - start.y) * eased,
        k: start.k + (target.k - start.k) * eased,
      });
      if (progress < 1) tweenRef.current = requestAnimationFrame(step);
    };

    tweenRef.current = requestAnimationFrame(step);
  };

  const fitToSubset = (
    subset: readonly GraphNode[],
    animate: boolean,
  ): void => {
    if (!subset.length) return;

    const bounds = subset.reduce<Bounds>((acc, node) => {
      const x = node.x ?? 0;
      const y = node.y ?? 0;
      return {
        minX: Math.min(acc.minX, x),
        maxX: Math.max(acc.maxX, x),
        minY: Math.min(acc.minY, y),
        maxY: Math.max(acc.maxY, y),
      };
    }, EMPTY_BOUNDS);

    const boundsWidth = Math.max(minBoundsExtent, bounds.maxX - bounds.minX);
    const boundsHeight = Math.max(minBoundsExtent, bounds.maxY - bounds.minY);
    const centerX = (bounds.minX + bounds.maxX) / 2;
    const centerY = (bounds.minY + bounds.maxY) / 2;
    const viewWidth = stateRef.current.width;
    const viewHeight = stateRef.current.height;
    const [minScale, maxScale] = scaleBounds;
    const scale = Math.max(
      minScale,
      Math.min(
        maxScale,
        Math.min(
          (viewWidth - padding * 2) / boundsWidth,
          (viewHeight - padding * 2) / boundsHeight,
        ),
      ),
    );

    const target: Transform = {
      x: -centerX * scale,
      y: -centerY * scale,
      k: scale,
    };

    if (animate) {
      tweenTo(target);
    } else {
      cancelAnimationFrame(tweenRef.current);
      setTransform(target);
    }
  };

  const fitToVisible = ({ animate = true }: FitOptions = {}): void => {
    const allNodes = stateRef.current.nodes;
    if (!allNodes?.length) return;
    const visibleNodes = allNodes.filter(
      (node) => !hiddenGroups.has(node.group),
    );
    fitToSubset(visibleNodes, animate);
  };

  const fitToNodes = (
    predicate: (node: GraphNode) => boolean,
    { animate = true }: FitOptions = {},
  ): void => {
    const allNodes = stateRef.current.nodes;
    if (!allNodes?.length) return;
    const subset = allNodes.filter(predicate);
    if (!subset.length) {
      // Empty predicate: fall back rather than leaving the camera adrift.
      fitToVisible({ animate });
      return;
    }
    fitToSubset(subset, animate);
  };

  useEffect(() => {
    if (!stateRef.current.nodes.length) return;
    if (!stateRef.current.didInitialFit) return;

    const timeoutId = setTimeout(() => fitToVisible(), refitDelay);
    return () => clearTimeout(timeoutId);
  }, refitDeps ?? []);

  return { tweenTo, fitToVisible, fitToNodes };
}
