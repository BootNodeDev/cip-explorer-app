import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import BottomSheet from "../components/BottomSheet";
import {
  type SetStatusFilter,
  type StatusFilter,
  StatusFilterBar,
} from "../components/StatusFilterBar";
import { useElementSize } from "../hooks/useElementSize";
import { useViewportBreakpoint } from "../hooks/useViewportBreakpoint";
import type { Cip } from "../utils/types";
import { buildGraph } from "./buildGraph";
import { Edges } from "./Edges";
import { useGraphFit } from "./hooks/useGraphFit";
import { useGraphInteraction } from "./hooks/useGraphInteraction";
import {
  useAdjacentNodeIds,
  useSearchMatchIds,
} from "./hooks/useGraphSelection";
import { useGraphSimulation } from "./hooks/useGraphSimulation";
import { useWheelZoom } from "./hooks/useWheelZoom";
import { Legend } from "./Legend";
import { Nodes } from "./Nodes";
import { loadPinned, type PinnedPositions, savePinned } from "./pins";
import type { GraphState, Transform } from "./types";

interface GraphViewProps {
  cips: Cip[];
  allCips?: Cip[];
  selectedId: number | null;
  onSelect: (cip: Cip) => void;
  statusFilter: StatusFilter;
  setStatusFilter: SetStatusFilter;
  searchQuery?: string;
}

const ZOOM_STEP = 1.25;
const MIN_SCALE = 0.2;
const MAX_SCALE = 3;
const PINS_STORAGE_KEY = "cip-explorer.graph.pins";

function GraphView({
  cips,
  allCips,
  selectedId,
  onSelect,
  statusFilter,
  setStatusFilter,
  searchQuery = "",
}: GraphViewProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<GraphState>({
    nodes: [],
    links: [],
    width: 800,
    height: 600,
  });

  const [transform, setTransform] = useState<Transform>({ x: 0, y: 0, k: 1 });
  // Default ON: weak prose references should be visible up front.
  const [hiddenGroups, setHiddenGroups] = useState<Set<string>>(
    () => new Set(),
  );
  const [showMentions, setShowMentions] = useState(true);
  const [pins, setPins] = useState<PinnedPositions>(() =>
    loadPinned(PINS_STORAGE_KEY),
  );
  const pinnedIds = useMemo(() => new Set(pins.keys()), [pins]);

  // Persist pins on every change. Cheap — Map.size is typically tiny.
  useEffect(() => {
    savePinned(PINS_STORAGE_KEY, pins);
  }, [pins]);

  const handlePin = useCallback((id: number, x: number, y: number): void => {
    setPins((previous) => {
      const next = new Map(previous);
      next.set(id, { x, y });
      return next;
    });
  }, []);

  const handleUnpinNode = useCallback((id: number): void => {
    const node = stateRef.current.nodes.find(
      (candidate) => candidate.id === id,
    );
    if (node) {
      node.fx = null;
      node.fy = null;
    }
    setPins((previous) => {
      if (!previous.has(id)) return previous;
      const next = new Map(previous);
      next.delete(id);
      return next;
    });
  }, []);

  const handleUnpinAll = useCallback((): void => {
    for (const node of stateRef.current.nodes) {
      if (node.fx == null && node.fy == null) continue;
      node.fx = null;
      node.fy = null;
    }
    setPins(new Map());
  }, []);

  // At ≤900px the legend and status-filter panels are hidden in the canvas
  // and accessed via floating tool buttons that open bottom sheets instead.
  const breakpoint = useViewportBreakpoint();
  const sheetsEnabled = breakpoint !== "desktop";
  const [openSheet, setOpenSheet] = useState<"filter" | "legend" | null>(null);

  const { nodes, links } = useMemo(() => buildGraph(cips), [cips]);

  const { width: viewWidth, height: viewHeight } = useElementSize(wrapRef, {
    onMeasure: ({ width, height }) => {
      stateRef.current.width = width;
      stateRef.current.height = height;
    },
  });

  const { fitToVisible, fitToNodes } = useGraphFit({
    stateRef,
    transform,
    setTransform,
    hiddenGroups,
    refitDeps: [
      hiddenGroups,
      showMentions,
      nodes.length,
      links.length,
      viewWidth,
      viewHeight,
    ],
  });

  const adjacentIds = useAdjacentNodeIds(selectedId, links);
  const searchMatchIds = useSearchMatchIds(searchQuery, nodes);

  // Mobile + selection -> zoom to neighbourhood. Else -> fit whole corpus.
  const fitForCurrentState = useCallback(
    (animate = true): void => {
      if (breakpoint === "mobile" && selectedId != null) {
        fitToNodes(
          (node) =>
            node.id === selectedId || (adjacentIds?.has(node.id) ?? false),
          { animate },
        );
        return;
      }
      fitToVisible({ animate });
    },
    [breakpoint, selectedId, adjacentIds, fitToNodes, fitToVisible],
  );

  const simRef = useGraphSimulation({
    nodes,
    links,
    stateRef,
    onInitialFit: () => fitForCurrentState(false),
    pinnedPositions: pins,
  });

  useWheelZoom({
    svgRef,
    viewportRef: stateRef,
    transform,
    setTransform,
    minScale: MIN_SCALE,
    maxScale: MAX_SCALE,
  });

  const { tip, svgHandlers, nodeHandlers } = useGraphInteraction({
    svgRef,
    stateRef,
    simRef,
    transform,
    setTransform,
    onSelect,
    onPin: handlePin,
    minScale: MIN_SCALE,
    maxScale: MAX_SCALE,
  });

  // Re-fit on selection/viewport changes, only after the simulation's
  // initial fit has run (otherwise its own onInitialFit overrides ours).
  // biome-ignore lint/correctness/useExhaustiveDependencies: fitForCurrentState is a fresh closure each render; deps are the user-visible inputs that should trigger a re-fit.
  useEffect(() => {
    if (!stateRef.current.didInitialFit) return;
    const t = setTimeout(() => fitForCurrentState(true), 100);
    return () => clearTimeout(t);
  }, [selectedId, breakpoint, viewWidth, viewHeight]);

  const zoomIn = (): void =>
    setTransform({
      ...transform,
      k: Math.min(MAX_SCALE, transform.k * ZOOM_STEP),
    });
  const zoomOut = (): void =>
    setTransform({
      ...transform,
      k: Math.max(MIN_SCALE, transform.k / ZOOM_STEP),
    });

  const centerX = viewWidth / 2;
  const centerY = viewHeight / 2;

  return (
    <div className="graph-wrap" ref={wrapRef}>
      <div className="graph-toolbar">
        {/* The +/- buttons exist for keyboard users and as a fallback on
            machines without wheel/trackpad zoom. On touch breakpoints, pinch
            is the primary gesture, so the buttons add noise rather than
            value — hide them and leave just Fit. */}
        {!sheetsEnabled && (
          <>
            <button
              type="button"
              className="btn"
              onClick={zoomIn}
              title="Zoom in"
            >
              + Zoom
            </button>
            <button
              type="button"
              className="btn"
              onClick={zoomOut}
              title="Zoom out"
            >
              − Zoom
            </button>
          </>
        )}
        <button
          type="button"
          className="btn"
          onClick={() => fitToVisible()}
          title="Fit visible nodes to view"
        >
          ⤢ Fit
        </button>
      </div>

      {/* Desktop: filter bar overlays the top-right of the canvas. */}
      {!sheetsEnabled && setStatusFilter && (
        <StatusFilterBar
          cips={cips}
          allCips={allCips}
          statusFilter={statusFilter}
          setStatusFilter={setStatusFilter}
          className="graph-filter-bar"
        />
      )}

      {/* Mobile / tablet: floating tool buttons; the actual filter and
          legend live inside bottom sheets opened on tap. */}
      {sheetsEnabled && (
        <div className="graph-tools">
          <button
            type="button"
            className="graph-tool-btn"
            onClick={() => setOpenSheet("filter")}
            aria-label="Filters"
            title="Filters"
          >
            Filters
          </button>
          <button
            type="button"
            className="graph-tool-btn"
            onClick={() => setOpenSheet("legend")}
            aria-label="Legend"
            title="Legend"
          >
            Legend
          </button>
        </div>
      )}

      {/* biome-ignore lint/a11y/noSvgWithoutTitle: a <title> child renders as a native browser tooltip on hover, conflicting with the custom node tooltip; the role + aria-label provide the accessible name without that side-effect. */}
      <svg
        ref={svgRef}
        className="graph-svg"
        role="img"
        aria-label="CIP relationship graph"
        onPointerDown={svgHandlers.onPointerDown}
        onPointerMove={svgHandlers.onPointerMove}
        onPointerUp={svgHandlers.onPointerUp}
        onPointerCancel={svgHandlers.onPointerCancel}
        onPointerLeave={svgHandlers.onPointerCancel}
      >
        <defs>
          <marker
            id="arrow-requires"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto-start-reverse"
          >
            <path
              d="M 0 0 L 10 5 L 0 10 z"
              style={{ fill: "var(--c-edge-requires)" }}
            />
          </marker>
          <marker
            id="arrow-replaces"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto-start-reverse"
          >
            <path
              d="M 0 0 L 10 5 L 0 10 z"
              style={{ fill: "var(--c-edge-replaces)" }}
            />
          </marker>
          <marker
            id="arrow-mentions"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path
              d="M 0 0 L 10 5 L 0 10 z"
              style={{ fill: "var(--c-edge-mentions-arrow)" }}
            />
          </marker>
        </defs>
        <rect x="0" y="0" width="100%" height="100%" fill="transparent" />
        <g
          transform={`translate(${centerX + transform.x},${centerY + transform.y}) scale(${transform.k})`}
        >
          <Edges
            links={links}
            nodes={nodes}
            hiddenGroups={hiddenGroups}
            showMentions={showMentions}
            linkSet={adjacentIds}
            searchSet={searchMatchIds}
          />
          <Nodes
            nodes={nodes}
            hiddenGroups={hiddenGroups}
            linkSet={adjacentIds}
            searchSet={searchMatchIds}
            selectedId={selectedId}
            pinnedIds={pinnedIds}
            onUnpinNode={handleUnpinNode}
            onPointerDown={nodeHandlers.onPointerDown}
            onClick={nodeHandlers.onClick}
            onPointerEnter={nodeHandlers.onPointerEnter}
            onPointerMove={nodeHandlers.onPointerMove}
            onPointerLeave={nodeHandlers.onPointerLeave}
          />
        </g>
      </svg>
      {tip && (
        <div className="tip" style={{ left: tip.x, top: tip.y }}>
          <div className="t-num">
            CIP-{String(tip.cip.num).padStart(4, "0")} · {tip.cip.group}
          </div>
          <div className="t-title">{tip.cip.title}</div>
        </div>
      )}

      {/* Desktop: legend overlays the bottom-left of the canvas. */}
      {!sheetsEnabled && (
        <Legend
          cips={cips}
          hiddenGroups={hiddenGroups}
          setHiddenGroups={setHiddenGroups}
          showMentions={showMentions}
          setShowMentions={setShowMentions}
          pinnedCount={pins.size}
          onUnpinAll={handleUnpinAll}
        />
      )}

      {/* Mobile / tablet: legend + filter sheets. */}
      {sheetsEnabled && (
        <BottomSheet
          open={openSheet === "filter"}
          snap="auto"
          onSnapChange={() => {}}
          onDismiss={() => setOpenSheet(null)}
          ariaLabel="Status filter"
        >
          <div className="graph-tool-sheet">
            {setStatusFilter && (
              <StatusFilterBar
                cips={cips}
                allCips={allCips}
                statusFilter={statusFilter}
                setStatusFilter={setStatusFilter}
                variant="inline"
              />
            )}
          </div>
        </BottomSheet>
      )}
      {sheetsEnabled && (
        <BottomSheet
          open={openSheet === "legend"}
          snap="auto"
          onSnapChange={() => {}}
          onDismiss={() => setOpenSheet(null)}
          ariaLabel="Graph legend"
        >
          <div className="graph-tool-sheet">
            <Legend
              cips={cips}
              hiddenGroups={hiddenGroups}
              setHiddenGroups={setHiddenGroups}
              showMentions={showMentions}
              setShowMentions={setShowMentions}
              pinnedCount={pins.size}
              onUnpinAll={handleUnpinAll}
            />
          </div>
        </BottomSheet>
      )}
    </div>
  );
}

export default GraphView;
