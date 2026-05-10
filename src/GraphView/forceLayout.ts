import * as d3 from "d3-force";
import type { GraphLink, GraphNode } from "./types";

// Configure the d3-force simulation. Replaces hand-rolled n² repulsion with
// a Barnes-Hut quadtree (forceManyBody), proper link springs, and collision
// — all of which behave better as the graph grows. Same-group attraction
// is added as a custom force so nodes of the same Layer/Type cluster
// visibly instead of scattering.
export function createSimulation(
  nodes: GraphNode[],
  links: GraphLink[],
): d3.Simulation<GraphNode, GraphLink> {
  const linkDistance = (link: GraphLink): number =>
    link.kind === "mentions" ? 130 : 75;
  const linkStrength = (link: GraphLink): number =>
    link.kind === "mentions" ? 0.08 : 0.4;

  // Reused across ticks. After the first tick, recomputeGroupCenters
  // resets entries in place rather than allocating fresh maps and structs.
  const groupCenters = new Map<string, { x: number; y: number }>();
  const groupSums = new Map<string, { x: number; y: number; count: number }>();

  // Hot path: invoked every tick of the simulation. Mutating-and-reusing
  // both maps drops per-tick allocations to ~0 once all groups are seen.
  function recomputeGroupCenters(): void {
    groupSums.forEach((sum) => {
      sum.x = 0;
      sum.y = 0;
      sum.count = 0;
    });

    for (const node of nodes) {
      let sum = groupSums.get(node.group);
      if (!sum) {
        sum = { x: 0, y: 0, count: 0 };
        groupSums.set(node.group, sum);
      }
      sum.x += node.x ?? 0;
      sum.y += node.y ?? 0;
      sum.count += 1;
    }

    groupSums.forEach((sum, group) => {
      let center = groupCenters.get(group);
      if (!center) {
        center = { x: 0, y: 0 };
        groupCenters.set(group, center);
      }
      center.x = sum.x / sum.count;
      center.y = sum.y / sum.count;
    });
  }

  // Hot path: invoked every tick. Mutating vx/vy in place is the d3-force
  // contract for a custom force.
  function forceGroup(alpha: number): void {
    recomputeGroupCenters();

    const pullStrength = 0.04 * alpha;
    for (const node of nodes) {
      const center = groupCenters.get(node.group);
      if (!center) continue;
      node.vx = (node.vx ?? 0) + (center.x - (node.x ?? 0)) * pullStrength;
      node.vy = (node.vy ?? 0) + (center.y - (node.y ?? 0)) * pullStrength;
    }
  }

  return d3
    .forceSimulation<GraphNode, GraphLink>(nodes)
    .force(
      "link",
      d3
        .forceLink<GraphNode, GraphLink>(links)
        .id((node) => node.id)
        .distance(linkDistance)
        .strength(linkStrength),
    )
    .force("charge", d3.forceManyBody().strength(-200).distanceMax(400))
    .force("x", d3.forceX(0).strength(0.05))
    .force("y", d3.forceY(0).strength(0.05))
    .force("group", forceGroup)
    .force(
      "collide",
      d3
        .forceCollide<GraphNode>()
        .radius((node) => node.r + 4)
        .iterations(2),
    )
    .alpha(1)
    .alphaDecay(0.03)
    .velocityDecay(0.45);
}
