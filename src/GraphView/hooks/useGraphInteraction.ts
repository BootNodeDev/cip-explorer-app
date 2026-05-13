import type * as d3 from "d3-force";
import { type MutableRefObject, type RefObject, useRef, useState } from "react";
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

// Pan + drag + click + hover wiring for the graph SVG. Owns transient
// gesture state (pan/drag refs, drag-vs-click threshold, hover tip) so the
// host component only sees finished outcomes: a node click, a transform
// update, a tip-position change. Touch devices skip the hover tip.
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
}: UseGraphInteractionOptions): UseGraphInteractionApi {
  const dragRef = useRef<DragState | null>(null);
  const didDragRef = useRef(false);
  const panRef = useRef<PanState | null>(null);
  const [tip, setTip] = useState<Tip | null>(null);

  const onSvgPointerDown = (event: React.PointerEvent<SVGSVGElement>): void => {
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

  const onSvgPointerUp = (): void => {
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
    event.stopPropagation();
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
