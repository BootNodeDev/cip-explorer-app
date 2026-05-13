import type * as d3 from "d3-force";
import {
  type MutableRefObject,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import type { Cip } from "../../utils/types";
import type {
  DragState,
  GraphLink,
  GraphNode,
  GraphState,
  PanState,
  Tip,
  Transform,
} from "../types";

interface UseGraphInteractionOptions {
  svgRef: RefObject<SVGSVGElement | null>;
  stateRef: MutableRefObject<GraphState>;
  simRef: MutableRefObject<d3.Simulation<GraphNode, GraphLink> | null>;
  transform: Transform;
  setTransform: (next: Transform) => void;
  onSelect: (cip: Cip) => void;
  // Fired when a drag completes; the node stays at (x, y) until explicitly
  // unpinned. The host owns the pin registry and persists it.
  onPin?: (id: number, x: number, y: number) => void;
  // Pixel slop allowed before a pointerdown→pointermove counts as a drag rather
  // than a click. Keeps single-tap selection robust to finger/trackpad jitter.
  dragThreshold?: number;
  // Mild reheat applied to the simulation while a node is being pinned.
  dragAlphaTarget?: number;
  // Clamps for pinch-zoom scale. Match the wheel-zoom bounds so the two
  // zoom paths can't end up at incompatible scales.
  minScale?: number;
  maxScale?: number;
}

interface SvgHandlers {
  onPointerDown: (event: React.PointerEvent<SVGSVGElement>) => void;
  onPointerMove: (event: React.PointerEvent<SVGSVGElement>) => void;
  onPointerUp: (event: React.PointerEvent<SVGSVGElement>) => void;
  onPointerCancel: (event: React.PointerEvent<SVGSVGElement>) => void;
}

interface NodeHandlers {
  onPointerDown: (
    event: React.PointerEvent<SVGGElement>,
    node: GraphNode,
  ) => void;
  onClick: (event: React.MouseEvent<SVGGElement>, node: GraphNode) => void;
  onPointerEnter: (
    event: React.PointerEvent<SVGGElement>,
    node: GraphNode,
  ) => void;
  onPointerMove: (event: React.PointerEvent<SVGGElement>) => void;
  onPointerLeave: () => void;
}

interface UseGraphInteractionApi {
  tip: Tip | null;
  svgHandlers: SvgHandlers;
  nodeHandlers: NodeHandlers;
}

interface ScreenPoint {
  x: number;
  y: number;
}

// Captured at pinch start. Holds the world point under the starting midpoint
// so the same world point can be re-anchored under the current midpoint
// every move — that's what makes the gesture feel like the canvas is being
// stretched between the two fingers rather than zoomed at a fixed center.
interface PinchState {
  worldX: number;
  worldY: number;
  startDistance: number;
  startScale: number;
}

function distance(a: ScreenPoint, b: ScreenPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function midpoint(a: ScreenPoint, b: ScreenPoint): ScreenPoint {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

// Pan + drag + click + hover + pinch wiring for the graph SVG. Owns
// transient gesture state (pan/drag/pinch refs, drag-vs-click threshold,
// hover tip) so the host component only sees finished outcomes: a node
// click, a transform update, a pin write, a tip-position change. Touch
// devices skip the hover tip and get pinch-to-zoom for free since pointer
// events expose multi-touch the same way mouse events do.
export function useGraphInteraction({
  svgRef,
  stateRef,
  simRef,
  transform,
  setTransform,
  onSelect,
  onPin,
  dragThreshold = 3,
  dragAlphaTarget = 0.12,
  minScale = 0.2,
  maxScale = 3,
}: UseGraphInteractionOptions): UseGraphInteractionApi {
  const dragRef = useRef<DragState | null>(null);
  const didDragRef = useRef(false);
  const panRef = useRef<PanState | null>(null);
  const activePointersRef = useRef<Map<number, ScreenPoint>>(new Map());
  const pinchRef = useRef<PinchState | null>(null);
  const [tip, setTip] = useState<Tip | null>(null);

  // Mirror the live transform so pinch entry uses the latest value rather
  // than the (possibly stale) closure-captured one from the last render.
  const transformRef = useRef(transform);
  useEffect(() => {
    transformRef.current = transform;
  }, [transform]);

  function enterPinch(): void {
    const points = Array.from(activePointersRef.current.values());
    const a = points[0];
    const b = points[1];
    if (a === undefined || b === undefined) return;
    const startDistance = distance(a, b);
    if (startDistance === 0) return;

    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const mid = midpoint(a, b);
    const localX = mid.x - rect.left;
    const localY = mid.y - rect.top;
    const centerX = stateRef.current.width / 2;
    const centerY = stateRef.current.height / 2;
    const current = transformRef.current;

    pinchRef.current = {
      worldX: (localX - centerX - current.x) / current.k,
      worldY: (localY - centerY - current.y) / current.k,
      startDistance,
      startScale: current.k,
    };

    // Pinch supersedes any active pan/drag. Cool the simulation if a drag
    // was reheating it, and drop the per-gesture flags so a yielded drag
    // doesn't write a stray pin on the next pointerup.
    panRef.current = null;
    if (dragRef.current && simRef.current) {
      simRef.current.alphaTarget(0);
    }
    dragRef.current = null;
    didDragRef.current = false;
  }

  function updatePinch(): void {
    const pinch = pinchRef.current;
    if (!pinch) return;
    const points = Array.from(activePointersRef.current.values());
    const a = points[0];
    const b = points[1];
    if (a === undefined || b === undefined) return;
    const newDistance = distance(a, b);
    if (newDistance === 0) return;

    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const mid = midpoint(a, b);
    const localX = mid.x - rect.left;
    const localY = mid.y - rect.top;
    const centerX = stateRef.current.width / 2;
    const centerY = stateRef.current.height / 2;

    const nextScale = Math.max(
      minScale,
      Math.min(
        maxScale,
        pinch.startScale * (newDistance / pinch.startDistance),
      ),
    );

    setTransform({
      x: localX - centerX - pinch.worldX * nextScale,
      y: localY - centerY - pinch.worldY * nextScale,
      k: nextScale,
    });
  }

  const onSvgPointerDown = (event: React.PointerEvent<SVGSVGElement>): void => {
    activePointersRef.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });

    if (activePointersRef.current.size >= 2) {
      enterPinch();
      return;
    }

    const target = event.target as Element;
    if (target === svgRef.current || target.tagName === "rect") {
      panRef.current = {
        x: event.clientX,
        y: event.clientY,
        sx: transform.x,
        sy: transform.y,
      };
    }
  };

  const onSvgPointerMove = (event: React.PointerEvent<SVGSVGElement>): void => {
    if (activePointersRef.current.has(event.pointerId)) {
      activePointersRef.current.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });
    }

    if (pinchRef.current) {
      updatePinch();
      return;
    }

    if (panRef.current) {
      setTransform({
        ...transform,
        x: panRef.current.sx + (event.clientX - panRef.current.x),
        y: panRef.current.sy + (event.clientY - panRef.current.y),
      });
      return;
    }
    if (dragRef.current == null) return;

    const drag = dragRef.current;
    if (
      Math.abs(event.clientX - drag.startX) +
        Math.abs(event.clientY - drag.startY) >
      dragThreshold
    ) {
      didDragRef.current = true;
    }

    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;

    const centerX = stateRef.current.width / 2;
    const centerY = stateRef.current.height / 2;
    const worldX =
      (event.clientX - rect.left - centerX - transform.x) / transform.k;
    const worldY =
      (event.clientY - rect.top - centerY - transform.y) / transform.k;

    const draggedNode = stateRef.current.nodes.find(
      (candidate) => candidate.id === drag.id,
    );
    if (!draggedNode) return;

    // Pin via d3-force's fx/fy. Reheat mildly so neighbours drift toward
    // the new layout instead of snapping to follow the drag.
    draggedNode.fx = worldX;
    draggedNode.fy = worldY;
    if (simRef.current && simRef.current.alpha() < dragAlphaTarget) {
      simRef.current.alphaTarget(dragAlphaTarget).restart();
    }
  };

  const onSvgPointerUp = (event: React.PointerEvent<SVGSVGElement>): void => {
    activePointersRef.current.delete(event.pointerId);

    if (pinchRef.current) {
      if (activePointersRef.current.size < 2) {
        pinchRef.current = null;
      } else {
        // A third finger lifted while two remain. Re-baseline the pinch on
        // the new pair so distance/midpoint math doesn't snap.
        enterPinch();
      }
      panRef.current = null;
      dragRef.current = null;
      return;
    }

    panRef.current = null;

    if (dragRef.current != null && simRef.current) {
      simRef.current.alphaTarget(0);
      const drag = dragRef.current;
      const draggedNode = stateRef.current.nodes.find(
        (candidate) => candidate.id === drag.id,
      );

      if (draggedNode && didDragRef.current) {
        // Drag-to-pin: keep fx/fy so the node stays where it was dropped,
        // and notify the host so the pin is persisted across reloads.
        const pinnedX = draggedNode.fx ?? draggedNode.x ?? 0;
        const pinnedY = draggedNode.fy ?? draggedNode.y ?? 0;
        draggedNode.fx = pinnedX;
        draggedNode.fy = pinnedY;
        onPin?.(draggedNode.id, pinnedX, pinnedY);
      }
    }

    dragRef.current = null;
  };

  const handleNodePointerDown = (
    event: React.PointerEvent<SVGGElement>,
    node: GraphNode,
  ): void => {
    // Don't stop propagation: the SVG-level handler also needs to see this
    // pointer so it can count toward the pinch threshold. The SVG handler
    // filters pan-start by target, so node taps still don't start a pan.
    didDragRef.current = false;
    dragRef.current = {
      id: node.id,
      startX: event.clientX,
      startY: event.clientY,
    };
  };

  const handleNodeClick = (
    event: React.MouseEvent<SVGGElement>,
    node: GraphNode,
  ): void => {
    event.stopPropagation();
    if (didDragRef.current) return;
    onSelect(node.cip);
  };

  const handleNodePointerEnter = (
    event: React.PointerEvent<SVGGElement>,
    node: GraphNode,
  ): void => {
    if (event.pointerType === "touch") return;
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    setTip({
      x: event.clientX - rect.left + 12,
      y: event.clientY - rect.top + 12,
      cip: node.cip,
    });
  };

  const handleNodePointerMove = (
    event: React.PointerEvent<SVGGElement>,
  ): void => {
    if (event.pointerType === "touch") return;
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    setTip((current) =>
      current
        ? {
            ...current,
            x: event.clientX - rect.left + 12,
            y: event.clientY - rect.top + 12,
          }
        : null,
    );
  };

  const handleNodePointerLeave = (): void => setTip(null);

  return {
    tip,
    svgHandlers: {
      onPointerDown: onSvgPointerDown,
      onPointerMove: onSvgPointerMove,
      onPointerUp: onSvgPointerUp,
      onPointerCancel: onSvgPointerUp,
    },
    nodeHandlers: {
      onPointerDown: handleNodePointerDown,
      onClick: handleNodeClick,
      onPointerEnter: handleNodePointerEnter,
      onPointerMove: handleNodePointerMove,
      onPointerLeave: handleNodePointerLeave,
    },
  };
}
