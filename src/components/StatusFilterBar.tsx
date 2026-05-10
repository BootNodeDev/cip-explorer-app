import { useMemo } from "react";
import type { Cip } from "../utils/types";

// Shared toolbar that shows the visible-proposal count and a row of clickable
// per-status filter chips. Used by both the grouped list view and the graph view.
//
// The chip list is derived from the dataset itself rather than a hard-coded
// allowlist — that way new statuses Canton starts using (e.g. Replaced,
// Obsolete, Rejected) automatically appear without code changes.

// Preferred display order for known statuses. Anything not in this list comes
// after, sorted alphabetically.
const STATUS_ORDER = [
  "approved",
  "final",
  "active",
  "implemented",
  "draft",
  "proposed",
  "replaced",
  "obsolete",
  "withdrawn",
  "rejected",
] as const;

function compareStatuses(a: string, b: string): number {
  const ai = STATUS_ORDER.indexOf(a as (typeof STATUS_ORDER)[number]);
  const bi = STATUS_ORDER.indexOf(b as (typeof STATUS_ORDER)[number]);
  if (ai === -1 && bi === -1) return a.localeCompare(b);
  if (ai === -1) return 1;
  if (bi === -1) return -1;
  return ai - bi;
}

export type StatusFilter = Set<string>;
export type SetStatusFilter = (
  next: StatusFilter | ((prev: StatusFilter) => StatusFilter),
) => void;

interface StatusFilterBarProps {
  cips: Cip[];
  allCips?: Cip[];
  statusFilter: StatusFilter;
  setStatusFilter: SetStatusFilter;
  className?: string;
}

export function StatusFilterBar({
  cips,
  allCips,
  statusFilter,
  setStatusFilter,
  className = "",
}: StatusFilterBarProps) {
  const filterPool = allCips || cips;
  const hasStatusFilter = statusFilter && statusFilter.size > 0;

  // Derive the chip list from the data: each distinct non-empty status that
  // appears, ordered by STATUS_ORDER then alphabetically.
  const chips = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of filterPool) {
      const s = (c.status || "").trim().toLowerCase();
      if (!s) continue;
      counts.set(s, (counts.get(s) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort(([a], [b]) => compareStatuses(a, b))
      .map(([key, count]) => ({ key, count }));
  }, [filterPool]);

  const toggleChip = (key: string): void => {
    if (!setStatusFilter) return;
    setStatusFilter((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  return (
    <div className={`status-filter-bar ${className}`.trim()}>
      <span className="status-filter-count">
        {cips.length}
        {hasStatusFilter ? ` of ${filterPool.length}` : ""} proposals
      </span>
      <div className="stats status-chips">
        {chips.map(({ key, count }) => {
          const active = statusFilter?.has(key);
          return (
            <button
              key={key}
              type="button"
              className={`status-chip${active ? " active" : ""}${hasStatusFilter && !active ? " dim" : ""}`}
              onClick={() => toggleChip(key)}
              aria-pressed={active}
            >
              <b>{count}</b> {key}
            </button>
          );
        })}
        <button
          type="button"
          className={`status-chip clear${hasStatusFilter ? "" : " is-hidden"}`}
          onClick={() => setStatusFilter?.(new Set())}
          title="Clear status filter"
          aria-hidden={!hasStatusFilter}
          tabIndex={hasStatusFilter ? 0 : -1}
        >
          clear
        </button>
      </div>
    </div>
  );
}
