import { groupColor } from "../utils/colors";
import type { GraphNode } from "./types";

interface NodePointerHandlers {
  onPointerDown: (e: React.PointerEvent<SVGGElement>, node: GraphNode) => void;
  onClick: (e: React.MouseEvent<SVGGElement>, node: GraphNode) => void;
  onPointerEnter: (e: React.PointerEvent<SVGGElement>, node: GraphNode) => void;
  onPointerMove: (e: React.PointerEvent<SVGGElement>) => void;
  onPointerLeave: () => void;
}

interface NodesProps extends NodePointerHandlers {
  nodes: GraphNode[];
  hiddenGroups: Set<string>;
  linkSet: Set<number> | null;
  searchSet: Set<number> | null;
  selectedId: number | null;
}

export function Nodes({
  nodes,
  hiddenGroups,
  linkSet,
  searchSet,
  selectedId,
  onPointerDown,
  onClick,
  onPointerEnter,
  onPointerMove,
  onPointerLeave,
}: NodesProps) {
  return (
    <>
      {nodes.map((n) => {
        if (hiddenGroups.has(n.group)) return null;
        const isSel = n.id === selectedId;
        const searchDim = searchSet && !searchSet.has(n.id);
        const dim = (linkSet && !linkSet.has(n.id)) || searchDim;
        const color = groupColor(n.group);
        return (
          // biome-ignore lint/a11y/useSemanticElements: <g> can't be a <button> inside <svg>; the role attribute is the closest equivalent.
          <g
            key={n.id}
            role="button"
            aria-label={`Open ${n.cip.id}`}
            transform={`translate(${n.x},${n.y})`}
            opacity={dim ? 0.25 : 1}
            style={{ cursor: "pointer" }}
            onPointerDown={(e) => onPointerDown(e, n)}
            onClick={(e) => onClick(e, n)}
            onPointerEnter={(e) => onPointerEnter(e, n)}
            onPointerMove={onPointerMove}
            onPointerLeave={onPointerLeave}
          >
            {/* Invisible 22px-radius hit ring so touch gets a 44px tap target
                without enlarging the visible node. Sits underneath the visible
                circle so the look is unchanged. */}
            <circle r={22} fill="transparent" pointerEvents="all" />
            <circle
              r={n.r + (isSel ? 4 : 0)}
              style={{
                fill: color,
                stroke: isSel ? "var(--fg)" : "var(--bg)",
              }}
              fillOpacity={isSel ? 1 : 0.85}
              strokeWidth={isSel ? 2 : 1.5}
            />
            <text
              y={n.r + 11}
              textAnchor="middle"
              fontSize={isSel ? 11 : 9.5}
              fontFamily="JetBrains Mono, monospace"
              fontWeight={isSel ? 600 : 400}
              pointerEvents="none"
              style={{
                fill: isSel ? "var(--fg)" : "var(--fg-dim)",
                paintOrder: "stroke",
                stroke: "var(--bg)",
                strokeWidth: 3,
                strokeLinejoin: "round",
              }}
            >
              {String(n.id).padStart(4, "0")}
            </text>
          </g>
        );
      })}
    </>
  );
}
