import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useViewportBreakpoint } from "../hooks/useViewportBreakpoint";
import type { Cip } from "../utils/types";
import BottomSheet from "./BottomSheet";

// Shared toolbar that shows the visible-proposal count plus a dropdown for
// per-status filtering. Used by both the grouped list view and the graph view.
//
// Statuses are derived from the dataset itself rather than a hard-coded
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

interface StatusChip {
  key: string;
  count: number;
}

function useStatusChips(filterPool: Cip[]): StatusChip[] {
  return useMemo(() => {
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
}

interface StatusFilterBarProps {
  cips: Cip[];
  allCips?: Cip[];
  statusFilter: StatusFilter;
  setStatusFilter: SetStatusFilter;
  className?: string;
  variant?: "toolbar" | "inline";
}

export function StatusFilterBar({
  cips,
  allCips,
  statusFilter,
  setStatusFilter,
  className = "",
  variant = "toolbar",
}: StatusFilterBarProps) {
  const filterPool = allCips || cips;
  const hasStatusFilter = statusFilter && statusFilter.size > 0;
  const chips = useStatusChips(filterPool);

  const toggleChip = (key: string): void => {
    setStatusFilter((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const clearAll = (): void => {
    setStatusFilter(new Set());
  };

  const countNode = (
    <span className="status-filter-count">{filterPool.length} proposals</span>
  );

  if (variant === "inline") {
    return (
      <div className={`status-filter-bar inline ${className}`.trim()}>
        {countNode}
        <StatusFilterList
          chips={chips}
          statusFilter={statusFilter}
          onToggle={toggleChip}
        />
        <button
          type="button"
          className="status-filter-clear"
          onClick={clearAll}
          disabled={!hasStatusFilter}
        >
          clear filters
        </button>
      </div>
    );
  }

  return (
    <ToolbarVariant
      countNode={countNode}
      chips={chips}
      statusFilter={statusFilter}
      onToggle={toggleChip}
      onClear={clearAll}
      hasStatusFilter={!!hasStatusFilter}
      filteredCount={cips.length}
      className={className}
    />
  );
}

interface ToolbarVariantProps {
  countNode: React.ReactNode;
  chips: StatusChip[];
  statusFilter: StatusFilter;
  onToggle: (key: string) => void;
  onClear: () => void;
  hasStatusFilter: boolean;
  filteredCount: number;
  className: string;
}

function ToolbarVariant({
  countNode,
  chips,
  statusFilter,
  onToggle,
  onClear,
  hasStatusFilter,
  filteredCount,
  className,
}: ToolbarVariantProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const breakpoint = useViewportBreakpoint();
  const useSheet = breakpoint !== "desktop";

  // Outside-click and Escape close the desktop popover. Skipped on mobile
  // because BottomSheet owns its own dismissal (scrim + grabber).
  useEffect(() => {
    if (!open || useSheet) return;

    const onPointerDown = (e: MouseEvent): void => {
      const target = e.target as Node;
      if (panelRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, useSheet]);

  return (
    <div className={`status-filter-bar ${className}`.trim()}>
      {countNode}
      <button
        ref={triggerRef}
        type="button"
        className="status-filter-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
      >
        Filter
        {hasStatusFilter && <b> ({filteredCount})</b>}
        <svg
          width="10"
          height="10"
          viewBox="0 0 14 14"
          fill="none"
          aria-hidden="true"
          className="status-filter-chevron"
        >
          <path
            d="M3 5 L7 9 L11 5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      <button
        type="button"
        className="status-filter-clear"
        onClick={onClear}
        disabled={!hasStatusFilter}
      >
        clear filters
      </button>

      {open && !useSheet && (
        <div
          ref={panelRef}
          id={panelId}
          className="status-filter-panel"
          role="listbox"
          aria-multiselectable="true"
          aria-label="Filter by status"
        >
          <StatusFilterList
            chips={chips}
            statusFilter={statusFilter}
            onToggle={onToggle}
          />
        </div>
      )}

      {useSheet && (
        <BottomSheet
          open={open}
          snap="auto"
          onSnapChange={() => {}}
          onDismiss={() => setOpen(false)}
          ariaLabel="Filter by status"
        >
          <div
            id={panelId}
            className="status-filter-panel sheet"
            role="listbox"
            aria-multiselectable="true"
          >
            <h3 className="status-filter-panel-heading">Filter by status</h3>
            <StatusFilterList
              chips={chips}
              statusFilter={statusFilter}
              onToggle={onToggle}
            />
          </div>
        </BottomSheet>
      )}
    </div>
  );
}

interface StatusFilterListProps {
  chips: StatusChip[];
  statusFilter: StatusFilter;
  onToggle: (key: string) => void;
}

function StatusFilterList({
  chips,
  statusFilter,
  onToggle,
}: StatusFilterListProps) {
  return (
    <ul className="status-filter-list">
      {chips.map(({ key, count }) => {
        const checked = statusFilter.has(key);
        return (
          <li key={key} className="status-filter-option">
            <label>
              <input
                type="checkbox"
                checked={checked}
                onChange={() => onToggle(key)}
              />
              <span className="status-filter-option-label">{key}</span>
              <span className="status-filter-option-count">
                <b>{count}</b>
              </span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}
