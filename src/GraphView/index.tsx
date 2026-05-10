import { useMemo, useRef, useState } from "react";
import {
  type SetStatusFilter,
  type StatusFilter,
  StatusFilterBar,
} from "../components/StatusFilterBar";
import { useElementSize } from "../hooks/useElementSize";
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

  const { nodes, links } = useMemo(() => buildGraph(cips), [cips]);

  const { width: viewWidth, height: viewHeight } = useElementSize(wrapRef, {
    onMeasure: ({ width, height }) => {
      stateRef.current.width = width;
      stateRef.current.height = height;
    },
  });

  const { fitToVisible } = useGraphFit({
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

  const simRef = useGraphSimulation({
    nodes,
    links,
    stateRef,
    onInitialFit: () => fitToVisible({ animate: false }),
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
  });

  const adjacentIds = useAdjacentNodeIds(selectedId, links);
  const searchMatchIds = useSearchMatchIds(searchQuery, nodes);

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
        <button type="button" className="btn" onClick={zoomIn} title="Zoom in">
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
        <button
          type="button"
          className="btn"
          onClick={() => fitToVisible()}
          title="Fit visible nodes to view"
        >
          ⤢ Fit
        </button>
      </div>
      {setStatusFilter && (
        <StatusFilterBar
          cips={cips}
          allCips={allCips}
          statusFilter={statusFilter}
          setStatusFilter={setStatusFilter}
          className="graph-filter-bar"
        />
      )}
      {/* biome-ignore lint/a11y/noSvgWithoutTitle: a <title> child renders as a native browser tooltip on hover, conflicting with the custom node tooltip; the role + aria-label provide the accessible name without that side-effect. */}
      <svg
        ref={svgRef}
        className="graph-svg"
        role="img"
        aria-label="CIP relationship graph"
        onMouseDown={svgHandlers.onMouseDown}
        onMouseMove={svgHandlers.onMouseMove}
        onMouseUp={svgHandlers.onMouseUp}
        onMouseLeave={svgHandlers.onMouseUp}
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
            onMouseDown={nodeHandlers.onMouseDown}
            onClick={nodeHandlers.onClick}
            onMouseEnter={nodeHandlers.onMouseEnter}
            onMouseMove={nodeHandlers.onMouseMove}
            onMouseLeave={nodeHandlers.onMouseLeave}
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
      <Legend
        cips={cips}
        hiddenGroups={hiddenGroups}
        setHiddenGroups={setHiddenGroups}
        showMentions={showMentions}
        setShowMentions={setShowMentions}
      />
    </div>
  );
}

export default GraphView;
