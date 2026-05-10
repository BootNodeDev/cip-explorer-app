import { useMemo } from "react";
import type { Cip } from "../../utils/types";
import type { GraphLink, GraphNode } from "../types";

// First-degree adjacency around the selected node, used to dim non-adjacent
// nodes/edges. Returns null when nothing is selected (caller treats null as
// "everything visible at full opacity").
export function useAdjacentNodeIds(
  selectedId: number | null,
  links: GraphLink[],
): Set<number> | null {
  return useMemo(() => {
    if (selectedId == null) return null;
    return links.reduce(
      (adjacent, link) => {
        const sourceId =
          typeof link.source === "object" ? link.source.id : link.source;
        const targetId =
          typeof link.target === "object" ? link.target.id : link.target;
        if (sourceId === selectedId) adjacent.add(targetId);
        if (targetId === selectedId) adjacent.add(sourceId);
        return adjacent;
      },
      new Set<number>([selectedId]),
    );
  }, [selectedId, links]);
}

const SEARCHABLE_FIELDS: ReadonlyArray<keyof Cip> = [
  "id",
  "title",
  "author",
  "group",
  "status",
];

// Set of node ids whose CIP matches the search query in any of the
// searchable fields. Returns null for an empty query (caller dims nothing).
export function useSearchMatchIds(
  searchQuery: string,
  nodes: GraphNode[],
): Set<number> | null {
  return useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return null;

    return new Set(
      nodes
        .filter((node) =>
          SEARCHABLE_FIELDS.some((field) =>
            String(node.cip[field] ?? "")
              .toLowerCase()
              .includes(query),
          ),
        )
        .map((node) => node.id),
    );
  }, [searchQuery, nodes]);
}
