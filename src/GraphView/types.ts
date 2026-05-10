import type * as d3 from "d3-force";
import type { Cip } from "../utils/types";

export type LinkKind = "requires" | "replaces" | "mentions";

export interface GraphNode extends d3.SimulationNodeDatum {
  id: number;
  cip: Cip;
  r: number;
  group: string;
}

// d3-force mutates source/target in place — they start as numeric ids and
// become node-object references after the first tick. Renderers must handle
// both shapes.
export interface GraphLink {
  source: number | GraphNode;
  target: number | GraphNode;
  kind: LinkKind;
}

export interface Transform {
  x: number;
  y: number;
  k: number;
}

export interface DragState {
  id: number;
  startX: number;
  startY: number;
}

export interface PanState {
  x: number;
  y: number;
  sx: number;
  sy: number;
}

export interface Tip {
  x: number;
  y: number;
  cip: Cip;
}

// Mutable container shared across effects/handlers. We keep size + nodes here
// (in addition to React state) so handlers don't have to thread fresh values
// through deps every render.
export interface GraphState {
  nodes: GraphNode[];
  links: GraphLink[];
  width: number;
  height: number;
  didInitialFit?: boolean;
}
