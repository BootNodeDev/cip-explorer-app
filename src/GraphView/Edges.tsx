import type { GraphLink, GraphNode, LinkKind } from "./types";

// Per-link styling. Stroke colours come from CSS custom properties defined
// in styles/base.css so the legend swatches and graph edges stay in lockstep.
// Widths are tuned so requires (the most common) reads as default weight,
// replaces stands out via the dashed orange, mentions recedes.
interface EdgeStyle {
  stroke: string;
  width: number;
  dash: string;
  baseOpacity: number;
  marker: string;
}

const EDGE_STYLES: Record<LinkKind, EdgeStyle> = {
  requires: {
    stroke: "var(--c-edge-requires)",
    width: 1.4,
    dash: "0",
    baseOpacity: 0.7,
    marker: "url(#arrow-requires)",
  },
  replaces: {
    stroke: "var(--c-edge-replaces)",
    width: 1.6,
    dash: "5 3",
    baseOpacity: 0.75,
    marker: "url(#arrow-replaces)",
  },
  mentions: {
    stroke: "var(--c-edge-mentions)",
    width: 1.0,
    dash: "1 4",
    baseOpacity: 0.45,
    marker: "url(#arrow-mentions)",
  },
};

interface EdgesProps {
  links: GraphLink[];
  nodes: GraphNode[];
  hiddenGroups: Set<string>;
  showMentions: boolean;
  linkSet: Set<number> | null;
  searchSet: Set<number> | null;
}

export function Edges({
  links,
  nodes,
  hiddenGroups,
  showMentions,
  linkSet,
  searchSet,
}: EdgesProps) {
  return (
    <>
      {links.map((l) => {
        const sId = typeof l.source === "object" ? l.source.id : l.source;
        const tId = typeof l.target === "object" ? l.target.id : l.target;
        const a =
          typeof l.source === "object"
            ? l.source
            : nodes.find((n) => n.id === sId);
        const b =
          typeof l.target === "object"
            ? l.target
            : nodes.find((n) => n.id === tId);
        if (!a || !b) return null;
        if (hiddenGroups.has(a.group) || hiddenGroups.has(b.group)) return null;
        if (l.kind === "mentions" && !showMentions) return null;
        const isHi = !!(linkSet?.has(sId) && linkSet.has(tId));
        const searchDim =
          searchSet && !(searchSet.has(sId) || searchSet.has(tId));
        const dim = (linkSet && !isHi) || searchDim;
        const style = EDGE_STYLES[l.kind];
        const width = isHi ? Math.max(style.width * 1.6, 2.2) : style.width;
        const opacity = dim ? 0.15 : isHi ? 1 : style.baseOpacity;
        return (
          <line
            key={`${l.kind}-${sId}-${tId}`}
            x1={a.x}
            y1={a.y}
            x2={b.x}
            y2={b.y}
            style={{ stroke: style.stroke }}
            strokeWidth={width}
            strokeDasharray={style.dash}
            strokeLinecap="round"
            opacity={opacity}
            markerEnd={style.marker}
          />
        );
      })}
    </>
  );
}
