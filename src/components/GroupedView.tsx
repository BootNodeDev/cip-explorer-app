import { useEffect, useMemo, useRef, useState } from "react";
import { groupColor } from "../utils/colors";
import type { Cip } from "../utils/types";
import { CIPCard } from "./CIPCard";
import {
  type SetStatusFilter,
  type StatusFilter,
  StatusFilterBar,
} from "./StatusFilterBar";

// Curated display order for known group/layer/type names; anything else
// sorts alphabetically after this list.
const GROUP_ORDER = [
  "Daml",
  "Splice",
  "Tokenomics",
  "Governance",
  "Standards Track",
  "Standards",
  "Process",
  "Meta",
  "Meta / Tokenomics",
  "Other",
];

export type GroupBy = "group" | "status" | "author" | "type" | "layer";

// Within-group order by status relevance. Live statuses surface first,
// terminal states sink to the bottom. Unranked statuses fall to STATUS_RANK_OTHER.
const STATUS_RANK: Record<string, number> = {
  draft: 0,
  proposed: 1,
  active: 2,
  approved: 3,
  final: 4,
  replaced: 6,
  obsolete: 7,
  withdrawn: 8,
  rejected: 9,
};
const STATUS_RANK_OTHER = 5;

function statusRank(status: string): number {
  const key = status.toLowerCase().trim();
  return STATUS_RANK[key] ?? STATUS_RANK_OTHER;
}

function compareCips(a: Cip, b: Cip): number {
  const rankA = statusRank(a.status);
  const rankB = statusRank(b.status);
  if (rankA !== rankB) return rankA - rankB;
  return b.num - a.num;
}

function compareGroups(a: string, b: string, groupBy: GroupBy): number {
  // Grouping by status means each section IS a status — reuse the within-
  // group ranking so the sections sort the same way the cards inside them do.
  if (groupBy === "status") {
    const rankA = statusRank(a);
    const rankB = statusRank(b);
    if (rankA !== rankB) return rankA - rankB;
    return a.localeCompare(b);
  }

  const indexA = GROUP_ORDER.indexOf(a);
  const indexB = GROUP_ORDER.indexOf(b);
  if (indexA === -1 && indexB === -1) return a.localeCompare(b);
  if (indexA === -1) return 1;
  if (indexB === -1) return -1;
  return indexA - indexB;
}

const SEARCHABLE_FIELDS: ReadonlyArray<keyof Cip> = [
  "id",
  "title",
  "author",
  "group",
  "status",
];

function matchesQuery(cip: Cip, query: string): boolean {
  if (!query) return true;
  return SEARCHABLE_FIELDS.some((field) =>
    String(cip[field] ?? "")
      .toLowerCase()
      .includes(query),
  );
}

interface GroupedViewProps {
  cips: Cip[];
  allCips: Cip[];
  groupBy: GroupBy;
  selectedId: number | null;
  onSelect: (cip: Cip) => void;
  statusFilter: StatusFilter;
  setStatusFilter: SetStatusFilter;
  searchQuery?: string;
}

export function GroupedView({
  cips,
  allCips,
  groupBy,
  selectedId,
  onSelect,
  statusFilter,
  setStatusFilter,
  searchQuery = "",
}: GroupedViewProps) {
  const groups = useMemo<Array<[string, Cip[]]>>(() => {
    const groupedByName = cips.reduce<Map<string, Cip[]>>(
      (accumulator, cip) => {
        const rawGroup = (cip[groupBy] as string | undefined) || "Other";
        const groupName = rawGroup.trim() || "Other";
        const existing = accumulator.get(groupName);
        if (existing) {
          existing.push(cip);
        } else {
          accumulator.set(groupName, [cip]);
        }
        return accumulator;
      },
      new Map(),
    );

    return Array.from(groupedByName.entries())
      .map(([name, members]): [string, Cip[]] => [
        name,
        [...members].sort(compareCips),
      ])
      .sort(([nameA], [nameB]) => compareGroups(nameA, nameB, groupBy));
  }, [cips, groupBy]);

  // Search results render as a pseudo-group above the real groups; matching
  // cards still appear in their normal section below.
  const matches = useMemo(() => {
    if (!searchQuery) return [];
    return cips
      .filter((cip) => matchesQuery(cip, searchQuery))
      .sort(compareCips);
  }, [cips, searchQuery]);

  // Persist collapsed-group state per groupBy in sessionStorage so flipping
  // between groupings keeps the user's collapse choices.
  const COLLAPSE_KEY = `cip-explorer.collapsed.${groupBy}`;
  const [collapsed, setCollapsed] = useState<Set<string>>(() =>
    loadCollapsed(COLLAPSE_KEY),
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-loads only on key change (groupBy)
  useEffect(() => {
    setCollapsed(loadCollapsed(COLLAPSE_KEY));
  }, [COLLAPSE_KEY]);
  useEffect(() => {
    try {
      sessionStorage.setItem(COLLAPSE_KEY, JSON.stringify([...collapsed]));
    } catch (_e) {
      /* quota */
    }
  }, [collapsed, COLLAPSE_KEY]);

  const toggleGroup = (name: string): void =>
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (next.has(name)) {
        next.delete(name);
      } else {
        next.add(name);
      }
      return next;
    });
  const collapseAll = (): void =>
    setCollapsed(new Set(groups.map(([name]) => name)));
  const expandAll = (): void => setCollapsed(new Set());
  const allCollapsed =
    groups.length > 0 && groups.every(([name]) => collapsed.has(name));
  const allExpanded = collapsed.size === 0;

  // Deep-link / graph-click selections expand the relevant section and
  // scroll the card into view, deferred so the expand transition completes
  // before scrolling.
  const scrollRootRef = useRef<HTMLDivElement | null>(null);

  // Scroll to top on empty↔non-empty search transition so the matching-cards
  // pseudo-group (which renders above the real groups) becomes visible.
  const previousSearchActiveRef = useRef(false);
  useEffect(() => {
    const isSearchActive = searchQuery !== "";
    if (previousSearchActiveRef.current !== isSearchActive) {
      previousSearchActiveRef.current = isSearchActive;
      const root = scrollRootRef.current;
      if (root) root.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [searchQuery]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the listed inputs should retrigger; cips.find is captured intentionally.
  useEffect(() => {
    if (selectedId == null) return;

    const selectedCip = cips.find((cip) => cip.num === selectedId);
    if (!selectedCip) return;

    const rawGroup = selectedCip[groupBy] as string | undefined;
    const groupName = rawGroup || "Other";
    setCollapsed((previous) => {
      if (!previous.has(groupName)) return previous;
      const next = new Set(previous);
      next.delete(groupName);
      return next;
    });

    const timeoutId = setTimeout(() => {
      const root = scrollRootRef.current;
      if (!root) return;
      const card = root.querySelector<HTMLElement>(
        `[data-cip-num="${selectedId}"]`,
      );
      if (card?.scrollIntoView) {
        card.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }, 60);
    return () => clearTimeout(timeoutId);
  }, [selectedId, groupBy]);

  return (
    <div className="group-scroll" ref={scrollRootRef}>
      <div className="group-controls">
        <div className="group-controls-scroll">
          <StatusFilterBar
            cips={cips}
            allCips={allCips}
            statusFilter={statusFilter}
            setStatusFilter={setStatusFilter}
          />
        </div>
        <span
          className="legend-toggle group-expand-all-pair"
          title="Expand or collapse all groups"
        >
          <button
            type="button"
            className={`legend-tog${allExpanded ? " on" : ""} no-wrap`}
            onClick={expandAll}
          >
            expand all
          </button>
          <button
            type="button"
            className={`legend-tog${allCollapsed ? " on" : ""} no-wrap`}
            onClick={collapseAll}
          >
            collapse all
          </button>
        </span>
        <button
          type="button"
          className="group-expand-toggle"
          onClick={() => (allCollapsed ? expandAll() : collapseAll())}
          aria-label={
            allCollapsed ? "Expand all groups" : "Collapse all groups"
          }
          title={allCollapsed ? "Expand all" : "Collapse all"}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 14 14"
            fill="none"
            aria-hidden="true"
          >
            <path
              d={allCollapsed ? "M3 5 L7 9 L11 5" : "M3 9 L7 5 L11 9"}
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </div>
      {matches.length > 0 && (
        <div className="group-section group-section-matches">
          <div className="group-header">
            <div className="group-dot search-dot"></div>
            <div className="group-title">Search results</div>
            <div className="group-count">{matches.length}</div>
            <div className="group-bar"></div>
          </div>
          <div className="cip-grid">
            {matches.map((c) => (
              <CIPCard
                key={`match-${c.num}`}
                cip={c}
                active={selectedId === c.num}
                onClick={onSelect}
              />
            ))}
          </div>
        </div>
      )}
      {groups.map(([groupName, items]) => {
        const isCollapsed = collapsed.has(groupName);
        const dotColor = groupColor(groupName);
        return (
          <div
            className={`group-section${isCollapsed ? " collapsed" : ""}`}
            key={groupName}
          >
            <button
              type="button"
              className="group-header group-header-btn"
              onClick={() => toggleGroup(groupName)}
              aria-expanded={!isCollapsed}
              title={
                isCollapsed ? `Expand ${groupName}` : `Collapse ${groupName}`
              }
            >
              <svg
                className="group-chevron"
                width="10"
                height="10"
                viewBox="0 0 10 10"
                aria-hidden="true"
              >
                <path
                  d="M3 1.5 L7 5 L3 8.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <div
                className="group-dot"
                style={{ background: dotColor, color: dotColor }}
              ></div>
              <div className="group-title">{groupName}</div>
              <div className="group-count">{items.length}</div>
              <div className="group-bar"></div>
            </button>
            {!isCollapsed && (
              <div className="cip-grid">
                {items.map((c) => (
                  <CIPCard
                    key={c.num}
                    cip={c}
                    active={selectedId === c.num}
                    onClick={onSelect}
                  />
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function loadCollapsed(key: string): Set<string> {
  try {
    const raw = sessionStorage.getItem(key);
    if (raw) return new Set(JSON.parse(raw) as string[]);
  } catch (_e) {
    /* ignore */
  }
  return new Set();
}
