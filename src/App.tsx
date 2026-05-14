import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as v from "valibot";
import type { Snap } from "./components/BottomSheet/useBottomSheet";
import Footer from "./components/Footer";
import ForumPostReader from "./components/ForumPostReader";
import ForumView from "./components/ForumView";
import { type GroupBy, GroupedView } from "./components/GroupedView";
import MobileOverlays from "./components/MobileOverlays";
import type { StatusFilter } from "./components/StatusFilterBar";
import Topbar from "./components/Topbar";
import DetailPanel from "./DetailPanel";
import GraphView from "./GraphView";
import { useSideWidth } from "./hooks/useSideWidth";
import { useTheme } from "./hooks/useTheme";
import { useViewportBreakpoint } from "./hooks/useViewportBreakpoint";
import { fetchAllCIPs } from "./utils/fetcher";
import {
  loadCachedOfficialIndex,
  loadOfficialIndex,
  reconcileWithOfficialIndex,
} from "./utils/officialIndex";
import { FetchResultSchema } from "./utils/schemas";
import type { Cip, FetchError, FetchProgress } from "./utils/types";

const CACHE_KEY = "cip-explorer.cache.v5";

type View = "groups" | "graph" | "forum";

// Hash routing — paths would need server rewrites under `base: './'`.
// Canonical writer output:
//   #                                  → defaults
//   #cip-NNNN                          → back-compat short form
//   #<view>?cip=N&groupBy=X&status=A,B → anything non-default
// Reader also accepts the legacy `#<view>` / `#<view>/cip-NNNN` forms.
const VIEW_VALUES = new Set<View>(["groups", "graph", "forum"]);
const GROUP_BY_VALUES = new Set<GroupBy>([
  "group",
  "status",
  "author",
  "type",
  "layer",
]);
const DEFAULT_GROUP_BY: GroupBy = "status";
const LEGACY_VIEW_RE = /^(groups|graph|forum)(?:\/cip-(\d+))?$/i;
const CIP_ONLY_RE = /^cip-(\d+)$/i;
const VIEW_PREFIX_RE = /^(groups|graph|forum)(?:\?(.*))?$/i;

interface HashState {
  view: View;
  selectedNum: number | null;
  groupBy: GroupBy;
  statusFilter: StatusFilter;
}

function parseStatusCsv(raw: string | null): StatusFilter {
  if (!raw) {
    return new Set();
  }
  return new Set(
    raw
      .split(",")
      .map((token) => token.trim().toLowerCase())
      .filter(Boolean),
  );
}

function parseCipNum(raw: string | null): number | null {
  if (!raw) {
    return null;
  }
  const parsed = parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function defaultsHashState(): HashState {
  return {
    view: "groups",
    selectedNum: null,
    groupBy: DEFAULT_GROUP_BY,
    statusFilter: new Set(),
  };
}

function splitViewAndParams(raw: string): { view: View; paramString: string } {
  const withPrefix = raw.match(VIEW_PREFIX_RE);
  if (withPrefix?.[1]) {
    return {
      view: withPrefix[1].toLowerCase() as View,
      paramString: withPrefix[2] ?? "",
    };
  }
  const paramString = raw.startsWith("?") ? raw.slice(1) : raw;
  return { view: "groups", paramString };
}

function readHashState(): HashState {
  try {
    const raw = (window.location.hash || "").replace(/^#/, "");
    if (!raw) {
      return defaultsHashState();
    }

    // Back-compat: bare `cip-NNNN` → groups view with that CIP selected.
    const cipOnly = raw.match(CIP_ONLY_RE);
    if (cipOnly?.[1] !== undefined) {
      return {
        ...defaultsHashState(),
        selectedNum: parseCipNum(cipOnly[1]),
      };
    }

    // Back-compat: `<view>` or `<view>/cip-NNNN` (no query string).
    const legacy = raw.match(LEGACY_VIEW_RE);
    if (legacy?.[1] && !raw.includes("?")) {
      const view = legacy[1].toLowerCase() as View;
      const selectedNum = parseCipNum(legacy[2] ?? null);
      return {
        ...defaultsHashState(),
        view,
        selectedNum: view === "forum" ? null : selectedNum,
      };
    }

    // Canonical: `<view>?<params>` (view optional; defaults to groups).
    const { view, paramString } = splitViewAndParams(raw);
    const params = new URLSearchParams(paramString);

    const rawGroupBy = params.get("groupBy");
    const groupBy =
      rawGroupBy && GROUP_BY_VALUES.has(rawGroupBy as GroupBy)
        ? (rawGroupBy as GroupBy)
        : DEFAULT_GROUP_BY;
    const cipNum = parseCipNum(params.get("cip"));

    return {
      view: VIEW_VALUES.has(view) ? view : "groups",
      selectedNum: view === "forum" ? null : cipNum,
      groupBy,
      statusFilter: parseStatusCsv(params.get("status")),
    };
  } catch (_error) {
    /* ignore */
  }
  return defaultsHashState();
}

function isDefaultStatus(filter: StatusFilter): boolean {
  return filter.size === 0;
}

function statusFilterEquals(
  first: StatusFilter,
  second: StatusFilter,
): boolean {
  if (first === second) {
    return true;
  }
  if (first.size !== second.size) {
    return false;
  }
  for (const value of first) {
    if (!second.has(value)) {
      return false;
    }
  }
  return true;
}

function writeHashState(state: HashState): string {
  const groupByDefault = state.groupBy === DEFAULT_GROUP_BY;
  const statusDefault = isDefaultStatus(state.statusFilter);
  const hasOnlySelection =
    state.view === "groups" &&
    state.selectedNum != null &&
    groupByDefault &&
    statusDefault;
  const isPristine =
    state.view === "groups" &&
    state.selectedNum == null &&
    groupByDefault &&
    statusDefault;

  if (isPristine) {
    return "";
  }
  if (hasOnlySelection) {
    return `#cip-${String(state.selectedNum).padStart(4, "0")}`;
  }

  const params = new URLSearchParams();
  if (state.selectedNum != null && state.view !== "forum") {
    params.set("cip", String(state.selectedNum));
  }
  if (!groupByDefault) {
    params.set("groupBy", state.groupBy);
  }
  if (!statusDefault) {
    // Deterministic order so the URL stays stable across re-renders.
    const sortedStatuses = [...state.statusFilter].sort();
    params.set("status", sortedStatuses.join(","));
  }

  const prefix = state.view === "groups" ? "" : state.view;
  const query = params.toString();
  if (!prefix && !query) {
    return "";
  }
  return `#${prefix}${query ? `?${query}` : ""}`;
}

function formatFetchedRel(fetchedAt: string | null): string {
  if (!fetchedAt) return "";
  const d = new Date(fetchedAt);
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${d.toLocaleDateString()} ${d.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  })}`;
}

function App() {
  const [cips, setCips] = useState<Cip[]>([]);
  const [_errors, setErrors] = useState<FetchError[]>([]);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState<FetchProgress>({
    done: 0,
    total: 0,
    phase: "init",
  });
  // Single read at mount — all four URL-shareable knobs come from the same
  // snapshot so they boot consistent with each other.
  const initialHashState = useMemo(() => readHashState(), []);
  const [view, setView] = useState<View>(initialHashState.view);
  const [groupBy, setGroupBy] = useState<GroupBy>(initialHashState.groupBy);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(
    initialHashState.statusFilter,
  );
  const [selectedNum, setSelectedNum] = useState<number | null>(
    initialHashState.selectedNum,
  );
  const [fetchError, setFetchError] = useState<string | null>(null);
  // Forum post being read in the side panel; takes precedence over CIP
  // detail when set. Cleared by the reader's back chip.
  const [forumPostUrl, setForumPostUrl] = useState<string | null>(null);

  const breakpoint = useViewportBreakpoint();
  const isMobile = breakpoint === "mobile";
  const [overflowOpen, setOverflowOpen] = useState(false);
  const [sheetSnap, setSheetSnap] = useState<Snap>("half");
  const { preference: themePreference, toggle: toggleTheme } = useTheme();

  const {
    sideWidth,
    resizing,
    startResize,
    resetSideWidth,
    nudge,
    MIN_WIDTH: sideMin,
    MAX_WIDTH: sideMax,
  } = useSideWidth();

  const byNum = useMemo(
    () => new Map<number, Cip>(cips.map((c) => [c.num, c])),
    [cips],
  );
  const selected =
    selectedNum != null ? (byNum.get(selectedNum) ?? null) : null;

  // Status filter HIDES; search DIMS (handled per-view, not here).
  const filtered = useMemo<Cip[]>(() => {
    if (!statusFilter.size) return cips;
    return cips.filter((c) => statusFilter.has((c.status || "").toLowerCase()));
  }, [cips, statusFilter]);

  const searchQuery = search.trim().toLowerCase();

  const searchInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") {
        setSelectedNum(null);
        return;
      }
      if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const t = e.target as HTMLElement | null;
        const isTyping =
          !!t &&
          (t.tagName === "INPUT" ||
            t.tagName === "TEXTAREA" ||
            t.isContentEditable);
        if (isTyping) return;
        if (searchInputRef.current) {
          e.preventDefault();
          searchInputRef.current.focus();
          searchInputRef.current.select();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    setProgress({ done: 0, total: 0, phase: "init" });
    try {
      const [data, officialIndex] = await Promise.all([
        fetchAllCIPs((p) => setProgress(p)),
        loadOfficialIndex(),
      ]);
      setCips(reconcileWithOfficialIndex(data.cips, officialIndex));
      setErrors(data.errors);
      setFetchedAt(data.fetchedAt);
      try {
        // Cache pristine; reconciliation re-applied at hydration.
        localStorage.setItem(CACHE_KEY, JSON.stringify(data));
      } catch (_e) {
        /* quota */
      }
    } catch (e) {
      const msg = (e as Error).message || String(e);
      setFetchError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  // Cache hydration; parse failure falls through to refresh.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        const data = v.parse(FetchResultSchema, JSON.parse(raw));
        if (data.cips.length) {
          const cachedIndex = loadCachedOfficialIndex();
          setCips(reconcileWithOfficialIndex(data.cips, cachedIndex));
          setErrors(data.errors);
          setFetchedAt(data.fetchedAt || null);
          setLoading(false);
          loadOfficialIndex().then((fresh) => {
            if (!fresh) return;
            setCips(reconcileWithOfficialIndex(data.cips, fresh));
          });
          return;
        }
      }
    } catch (_e) {
      /* ignore */
    }
    refresh();
  }, [refresh]);

  // Hash → state. Fires on mount and on browser back/forward. Each
  // setter is gated on actual change so we don't kick off downstream
  // effects when the hash didn't move a particular knob.
  useEffect(() => {
    const readHash = (): void => {
      const next = readHashState();
      setView((prev) => (prev === next.view ? prev : next.view));
      setSelectedNum((prev) =>
        prev === next.selectedNum ? prev : next.selectedNum,
      );
      setGroupBy((prev) => (prev === next.groupBy ? prev : next.groupBy));
      setStatusFilter((prev) =>
        statusFilterEquals(prev, next.statusFilter) ? prev : next.statusFilter,
      );
    };
    readHash();
    window.addEventListener("hashchange", readHash);
    return () => window.removeEventListener("hashchange", readHash);
  }, []);

  // state → hash. Pushes a new history entry on user-driven state
  // changes so back/forward navigates the whole view shape together.
  useEffect(() => {
    const want = writeHashState({ view, selectedNum, groupBy, statusFilter });
    if (window.location.hash === want) return;
    const url = window.location.pathname + window.location.search + want;
    window.history.pushState(null, "", url);
  }, [view, selectedNum, groupBy, statusFilter]);

  // A new selection always opens the sheet at half-snap (never resumes at
  // full) and collapses any open forum-post reader. The reader is a
  // temporary detour from whatever CIP context the user was reading; ANY
  // selection change — clicking a different card, hash nav, back/forward,
  // or Esc — should collapse it so the panel reflects the new context
  // instead of stale forum content.
  useEffect(() => {
    if (selectedNum != null) setSheetSnap("half");
    setForumPostUrl(null);
  }, [selectedNum]);

  const onSelect = useCallback((c: Cip | null | undefined) => {
    setSelectedNum((prev) => {
      if (!c) return null;
      // Toggle: re-clicking the active CIP deselects.
      return prev === c.num ? null : c.num;
    });
  }, []);

  const onClose = useCallback(() => setSelectedNum(null), []);
  const onOpenForumPost = useCallback(
    (url: string) => setForumPostUrl(url),
    [],
  );
  const onCloseForumPost = useCallback(() => setForumPostUrl(null), []);
  const fetchedRel = useMemo(() => formatFetchedRel(fetchedAt), [fetchedAt]);

  // Reader takes precedence in the side pane, regardless of view. The CIP
  // graph-split layout is suppressed while the reader is open — clearer to
  // show the reader full-width than to cram three panes on a phone.
  const readerOpen = forumPostUrl !== null;
  const mobileGraphSplit =
    isMobile && view === "graph" && selected !== null && !readerOpen;
  const layoutClass = `layout${mobileGraphSplit ? " layout-mobile-graph-split" : ""}`;
  // Side pane visibility:
  //   • reader open → always show (reader takes the slot)
  //   • groups/graph view → show (CIP detail or empty state)
  //   • forum view with no reader → hide (no context to render)
  const showSidePane = readerOpen || view !== "forum";
  // The back chip's label is derived from where the user came from. When a
  // CIP is selected beneath the open post, return there; otherwise label as
  // "Forum" (or generic "Close" if no context at all).
  const readerBackLabel = selected
    ? selected.id
    : view === "forum"
      ? "Forum"
      : "Close";

  return (
    <>
      <Topbar
        view={view}
        onChangeView={setView}
        groupBy={groupBy}
        onChangeGroupBy={setGroupBy}
        search={search}
        onChangeSearch={setSearch}
        searchInputRef={searchInputRef}
        loading={loading}
        onRefresh={refresh}
        fetchedAt={fetchedAt}
        fetchedRel={fetchedRel}
        isMobile={isMobile}
        onOpenOverflow={() => setOverflowOpen(true)}
        themePreference={themePreference}
        onToggleTheme={toggleTheme}
      />

      <div
        className={layoutClass}
        style={{ "--side-w": `${sideWidth}px` } as React.CSSProperties}
      >
        <div className="main">
          {fetchError && (
            <div style={{ padding: 16 }}>
              <div className="error-banner">
                Failed to load from GitHub: {fetchError}
              </div>
            </div>
          )}
          {!fetchError && cips.length > 0 && view === "groups" && (
            <GroupedView
              cips={filtered}
              allCips={cips}
              groupBy={groupBy}
              statusFilter={statusFilter}
              setStatusFilter={setStatusFilter}
              selectedId={selectedNum}
              onSelect={onSelect}
              searchQuery={searchQuery}
            />
          )}
          {!fetchError && cips.length > 0 && view === "graph" && (
            <GraphView
              cips={filtered}
              allCips={cips}
              selectedId={selectedNum}
              onSelect={onSelect}
              statusFilter={statusFilter}
              setStatusFilter={setStatusFilter}
              searchQuery={searchQuery}
            />
          )}
          {view === "forum" && (
            <ForumView searchQuery={searchQuery} onOpenPost={onOpenForumPost} />
          )}
          {loading && (
            <div className="loader">
              <div className="loader-pulse" />
              <div className="loader-text">
                {progress.phase === "init" && "Connecting to GitHub…"}
                {progress.phase === "listing" && "Listing CIP directories…"}
                {progress.phase === "fetching" &&
                  `Fetching ${progress.done} / ${progress.total} CIPs…`}
              </div>
              {progress.total > 0 && (
                <div className="loader-bar">
                  <div
                    className="loader-bar-fill"
                    style={{
                      width: `${(progress.done / progress.total) * 100}%`,
                    }}
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {!isMobile && showSidePane && (
          <>
            {/* biome-ignore lint/a11y/useSemanticElements: <hr> can't carry pointer/keyboard handlers; this is an interactive split-pane handle. */}
            <div
              className={`side-resizer${resizing ? " dragging" : ""}`}
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize detail panel"
              aria-valuenow={sideWidth}
              aria-valuemin={sideMin}
              aria-valuemax={sideMax}
              tabIndex={0}
              title="Drag to resize · double-click to reset"
              onMouseDown={startResize}
              onDoubleClick={resetSideWidth}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft") {
                  e.preventDefault();
                  nudge(+1);
                } else if (e.key === "ArrowRight") {
                  e.preventDefault();
                  nudge(-1);
                } else if (e.key === "Home") {
                  e.preventDefault();
                  resetSideWidth();
                }
              }}
            />
            <div className="side">
              {readerOpen && forumPostUrl ? (
                <ForumPostReader
                  url={forumPostUrl}
                  backLabel={readerBackLabel}
                  onBack={onCloseForumPost}
                />
              ) : (
                <DetailPanel
                  cip={selected}
                  byNum={byNum}
                  onSelect={onSelect}
                  onClose={onClose}
                  onOpenForumPost={onOpenForumPost}
                />
              )}
            </div>
          </>
        )}
        {mobileGraphSplit && (
          <div className="side mobile-graph-split-side">
            <DetailPanel
              cip={selected}
              byNum={byNum}
              onSelect={onSelect}
              onClose={onClose}
              onOpenForumPost={onOpenForumPost}
            />
          </div>
        )}
      </div>
      <Footer />

      {isMobile && (
        <MobileOverlays
          view={view}
          selected={selected}
          byNum={byNum}
          onSelect={onSelect}
          onClose={onClose}
          sheetSnap={sheetSnap}
          onSheetSnapChange={setSheetSnap}
          overflowOpen={overflowOpen}
          onCloseOverflow={() => setOverflowOpen(false)}
          fetchedRel={fetchedRel}
          loading={loading}
          onRefresh={refresh}
          themePreference={themePreference}
          onToggleTheme={toggleTheme}
          forumPostUrl={forumPostUrl}
          forumPostBackLabel={readerBackLabel}
          onOpenForumPost={onOpenForumPost}
          onCloseForumPost={onCloseForumPost}
        />
      )}
    </>
  );
}

export default App;
