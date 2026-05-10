import type { Cip } from "../utils/types";
import type { GraphLink, GraphNode, LinkKind } from "./types";

// Per-pair edge precedence when two CIPs reference each other through more
// than one channel. requires > replaces > mentions: stronger semantic edges
// suppress weaker ones for the same pair.
const KIND_RANK: Record<LinkKind, number> = {
  requires: 3,
  replaces: 2,
  mentions: 1,
};

// Seed nodes around a group-segregated ring so the simulation resolves
// from a tight initial layout outward. d3-force expands toward equilibrium
// well; it contracts from a wide spread poorly given a finite alpha budget.
function seedRingPositions(nodes: GraphNode[]): void {
  const groupKeys = Array.from(new Set(nodes.map((node) => node.group)));
  const groupRadius = 120;

  // Bucket peers by group in one pass so the per-node loop below stays O(n)
  // rather than O(n²) at ecosystem-corpus scale.
  const peerCountByGroup = new Map<string, number>();
  const peerIndexByNode = new Map<GraphNode, number>();
  for (const node of nodes) {
    const indexInGroup = peerCountByGroup.get(node.group) ?? 0;
    peerIndexByNode.set(node, indexInGroup);
    peerCountByGroup.set(node.group, indexInGroup + 1);
  }

  for (const node of nodes) {
    const groupIndex = groupKeys.indexOf(node.group);
    const groupAngle =
      (groupIndex / Math.max(1, groupKeys.length)) * Math.PI * 2;
    const groupCenterX = Math.cos(groupAngle) * groupRadius;
    const groupCenterY = Math.sin(groupAngle) * groupRadius;

    const peerIndex = peerIndexByNode.get(node) ?? 0;
    const peerCount = peerCountByGroup.get(node.group) ?? 1;
    const angle = (peerIndex / peerCount) * Math.PI * 2;
    const radius = 30 + Math.sqrt(peerCount) * 8;

    node.x = groupCenterX + Math.cos(angle) * radius;
    node.y = groupCenterY + Math.sin(angle) * radius;
  }
}

// `inverted` swaps source/target on emit. Used for `replaced-by`, where the
// newer CIP supersedes the older one and the arrow should point newer → older.
function linksFromRefs(
  cip: Cip,
  targetNums: number[] | undefined,
  kind: LinkKind,
  inverted: boolean,
  nodeMap: Map<number, GraphNode>,
): GraphLink[] {
  if (!targetNums) return [];

  const result: GraphLink[] = [];
  for (const targetNum of targetNums) {
    if (!nodeMap.has(targetNum)) continue;
    result.push({
      source: inverted ? targetNum : cip.num,
      target: inverted ? cip.num : targetNum,
      kind,
    });
  }
  return result;
}

// Build the node + dedup'd link sets from the CIP corpus. Pure: same input
// always produces the same arrays (modulo Map iteration order, which is
// insertion order in JS).
export function buildGraph(cips: Cip[]): {
  nodes: GraphNode[];
  links: GraphLink[];
} {
  const nodes: GraphNode[] = cips.map((cip) => ({
    id: cip.num,
    cip,
    r:
      6 +
      Math.min(
        8,
        (cip.refs.requires.length +
          cip.refs["replaced-by"].length +
          cip.refs.replaces.length) *
          1.4,
      ),
    group: cip.group || "Other",
  }));
  const nodeMap = new Map(nodes.map((node) => [node.id, node]));

  const rawLinks: GraphLink[] = cips.flatMap((cip) => [
    ...linksFromRefs(cip, cip.refs.requires, "requires", false, nodeMap),
    ...linksFromRefs(cip, cip.refs.replaces, "replaces", false, nodeMap),
    ...linksFromRefs(cip, cip.refs["replaced-by"], "replaces", true, nodeMap),
    ...linksFromRefs(cip, cip.refs.mentions, "mentions", false, nodeMap),
  ]);

  const bestByPair = new Map<string, GraphLink>();
  for (const link of rawLinks) {
    const sourceId =
      typeof link.source === "object" ? link.source.id : link.source;
    const targetId =
      typeof link.target === "object" ? link.target.id : link.target;
    const pairKey = `${Math.min(sourceId, targetId)}-${Math.max(sourceId, targetId)}`;

    const existing = bestByPair.get(pairKey);
    if (!existing || KIND_RANK[link.kind] > KIND_RANK[existing.kind]) {
      bestByPair.set(pairKey, link);
    }
  }
  const links = Array.from(bestByPair.values());

  seedRingPositions(nodes);
  return { nodes, links };
}
