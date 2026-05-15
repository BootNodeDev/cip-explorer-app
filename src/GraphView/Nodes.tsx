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
  pinnedIds: Set<number>;
  onUnpinNode: (id: number) => void;
}

export function Nodes({
  nodes,
  hiddenGroups,
  linkSet,
  searchSet,
  selectedId,
  pinnedIds,
  onUnpinNode,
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
        const isPinned = pinnedIds.has(n.id);
        const searchDim = searchSet && !searchSet.has(n.id);
        const dim = (linkSet && !linkSet.has(n.id)) || searchDim;
        const color = groupColor(n.group);
        return (
          // biome-ignore lint/a11y/useSemanticElements: <g> can't be a <button> inside <svg>; the role attribute is the closest equivalent.
          <g
            key={n.id}
            role="button"
            aria-label={`Open ${n.cip.id}`}
            tabIndex={0}
            transform={`translate(${n.x},${n.y})`}
            opacity={dim ? 0.25 : 1}
            style={{ cursor: "pointer" }}
            onPointerDown={(e) => onPointerDown(e, n)}
            onClick={(e) => onClick(e, n)}
            onPointerEnter={(e) => onPointerEnter(e, n)}
            onPointerMove={onPointerMove}
            onPointerLeave={onPointerLeave}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.currentTarget.dispatchEvent(
                  new MouseEvent("click", { bubbles: true }),
                );
              }
            }}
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
            {isPinned && (
              // biome-ignore lint/a11y/useSemanticElements: <g> can't be a <button> inside <svg>; the role attribute is the closest equivalent.
              <g
                className="node-pin-badge"
                role="button"
                aria-label={`Unpin ${n.cip.id}`}
                tabIndex={0}
                transform={`translate(${n.r + 2},${-(n.r + 2)})`}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onUnpinNode(n.id);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    e.stopPropagation();
                    onUnpinNode(n.id);
                  }
                }}
              >
                <title>Unpin {n.cip.id}</title>
                {/* Transparent 16px-radius hit ring so the tiny visible
                    badge gets a touch-friendly tap target. Rendered first
                    so the visible disc paints on top. Must be in front of
                    the parent node's own 22px hit ring in document order,
                    which it is — this badge group renders last. */}
                <circle r={16} fill="transparent" pointerEvents="all" />
                <circle r={7} className="node-pin-bg" />
                <text
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={9}
                  pointerEvents="none"
                  className="node-pin-glyph"
                >
                  📌
                </text>
              </g>
            )}
          </g>
        );
      })}
    </>
  );
}
