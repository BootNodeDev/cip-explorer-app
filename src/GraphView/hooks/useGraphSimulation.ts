import type * as d3 from "d3-force";
import { type MutableRefObject, useEffect, useRef, useState } from "react";
import { createSimulation } from "../forceLayout";
import type { GraphLink, GraphNode, GraphState } from "../types";

interface UseGraphSimulationOptions {
  nodes: GraphNode[];
  links: GraphLink[];
  // Mutable container shared with handlers; the hook updates `nodes`,
  // `links`, and `didInitialFit` as the simulation evolves.
  stateRef: MutableRefObject<GraphState>;
  // Called once the layout has settled enough to fit the camera. Captured
  // via ref so a fresh closure each render doesn't rebuild the simulation.
  onInitialFit: () => void;
  // Lower bound on alpha at which the layout is considered "settled enough"
  // to perform the initial fit during the cool-down phase.
  fitAlphaThreshold?: number;
}

// Drives the d3-force lifecycle: creates and tears down the simulation,
// triggers a React re-render every tick, and fires `onInitialFit` once
// either the alpha threshold is crossed or the simulation ends.
export function useGraphSimulation({
  nodes,
  links,
  stateRef,
  onInitialFit,
  fitAlphaThreshold = 0.4,
}: UseGraphSimulationOptions): MutableRefObject<d3.Simulation<
  GraphNode,
  GraphLink
> | null> {
  const simRef = useRef<d3.Simulation<GraphNode, GraphLink> | null>(null);
  const [, requestRerender] = useState(0);

  const onInitialFitRef = useRef(onInitialFit);
  useEffect(() => {
    onInitialFitRef.current = onInitialFit;
  }, [onInitialFit]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: simulation rebuilds only when nodes/links change; onInitialFit is captured via ref and gated by didInitialFit.
  useEffect(() => {
    if (!nodes.length) return;

    stateRef.current.nodes = nodes;
    stateRef.current.links = links;
    stateRef.current.didInitialFit = false;

    if (simRef.current) simRef.current.stop();
    const simulation = createSimulation(nodes, links);
    simRef.current = simulation;

    // d3 may emit several ticks per animation frame during the alpha-decay
    // burst. Coalesce them into one React reconciliation per frame; the
    // visual result is identical and we avoid O(N) reconcile × ticks/frame.
    let rerenderQueued = false;
    const flushRerender = (): void => {
      rerenderQueued = false;
      requestRerender((frame) => frame + 1);
    };

    simulation.on("tick", () => {
      if (!rerenderQueued) {
        rerenderQueued = true;
        requestAnimationFrame(flushRerender);
      }

      if (
        !stateRef.current.didInitialFit &&
        stateRef.current.width &&
        simulation.alpha() < fitAlphaThreshold
      ) {
        stateRef.current.didInitialFit = true;
        onInitialFitRef.current();
      }
    });

    simulation.on("end", () => {
      if (stateRef.current.didInitialFit) return;

      stateRef.current.didInitialFit = true;
      if (stateRef.current.width && stateRef.current.height) {
        requestAnimationFrame(() => onInitialFitRef.current());
      }
    });

    return () => {
      simulation.stop();
    };
  }, [nodes, links]);

  return simRef;
}
