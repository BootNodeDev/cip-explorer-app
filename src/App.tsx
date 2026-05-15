import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import * as v from "valibot";
import type { Snap } from "./components/BottomSheet/useBottomSheet";
import Footer from "./components/Footer";
import type { GroupBy } from "./components/GroupedView";
import MobileOverlays from "./components/MobileOverlays";
import type { StatusFilter } from "./components/StatusFilterBar";
import Topbar from "./components/Topbar";
import DetailPanel from "./DetailPanel";
import { useDocumentMeta } from "./hooks/useDocumentMeta";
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

const GroupedView = lazy(() =>
  import("./components/GroupedView").then((m) => ({ default: m.GroupedView })),
);
const GraphView = lazy(() => import("./GraphView"));

const CACHE_KEY = "cip-explorer.cache.v5";

type View = "groups" | "graph";

// Hash routing — paths would need server rewrites under `base: './'`.
// Canonical writer output:
//   #                                  → defaults
//   #cip-NNNN                          → back-compat short form
//   #<view>?cip=N&groupBy=X&status=A,B → anything non-default
// Reader also accepts the legacy `#<view>` / `#<view>/cip-NNNN` forms.
const VIEW_VALUES = new Set<View>(["groups", "graph"]);
const GROUP_BY_VALUES = new Set<GroupBy>([
  "group",
  "status",
  "author",
  "type",
  "layer",
]);
const DEFAULT_GROUP_BY: GroupBy = "status";
const LEGACY_VIEW_RE = /^(groups|graph)(?:\/cip-(\d+))?$/i;
const CIP_ONLY_RE = /^cip-(\d+)$/i;
const VIEW_PREFIX_RE = /^(groups|graph)(?:\?(.*))?$/i;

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
      return { ...defaultsHashState(), view, selectedNum };
    }

    // Canonical: `<view>?<params>` (view optional; defaults to groups).
    const { view, paramString } = splitViewAndParams(raw);
    const params = new URLSearchParams(paramString);

    const rawGroupBy = params.get("groupBy");
    const groupBy =
      rawGroupBy && GROUP_BY_VALUES.has(rawGroupBy as GroupBy)
        ? (rawGroupBy as GroupBy)
        : DEFAULT_GROUP_BY;

    return {
      view: VIEW_VALUES.has(view) ? view : "groups",
      selectedNum: parseCipNum(params.get("cip")),
      groupBy,
      statusFilter: parseStatusCsv(params.get("status")),
    };
  } catch (_error) {
    /* ignore */
  }
  return defaultsHashState();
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
  const statusDefault = state.statusFilter.size === 0;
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
  if (state.selectedNum != null) {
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
  // One snapshot at mount keeps the four URL-driven knobs in sync.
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

  const breakpoint = useViewportBreakpoint();
  // Treat tablet (e.g. iPad portrait) the same as mobile: single-pane layout,
  // detail panel in a bottom sheet, compact two-row topbar. Matches the JS
  // sheetsEnabled threshold used elsewhere.
  const isMobile = breakpoint !== "desktop";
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

  const cipTitle = selected
    ? `CIP-${String(selected.num).padStart(4, "0")}: ${selected.title} · CIP Explorer`
    : null;
  const cipDescription = selected ? selected.title.slice(0, 155) : null;

  useDocumentMeta({ title: cipTitle, description: cipDescription });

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

  // Hash → state. Each setter is gated on actual change so unrelated
  // downstream effects don't re-fire when the hash didn't move that knob.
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

  // state → hash. One pushState per user-driven change so back/forward
  // navigates the whole view shape together.
  useEffect(() => {
    const want = writeHashState({ view, selectedNum, groupBy, statusFilter });
    if (window.location.hash === want) return;
    const url = window.location.pathname + window.location.search + want;
    window.history.pushState(null, "", url);
  }, [view, selectedNum, groupBy, statusFilter]);

  // A new selection always opens the sheet at half-snap, never resumes at full.
  useEffect(() => {
    if (selectedNum != null) setSheetSnap("half");
  }, [selectedNum]);

  const onSelect = useCallback((c: Cip | null | undefined) => {
    setSelectedNum((prev) => {
      if (!c) return null;
      // Toggle: re-clicking the active CIP deselects.
      return prev === c.num ? null : c.num;
    });
  }, []);

  const onClose = useCallback(() => setSelectedNum(null), []);
  const fetchedRel = useMemo(() => formatFetchedRel(fetchedAt), [fetchedAt]);

  const mobileGraphSplit = isMobile && view === "graph" && selected !== null;
  const layoutClass = `layout${mobileGraphSplit ? " layout-mobile-graph-split" : ""}`;

  return (
    <>
      {/* biome-ignore lint/a11y/useValidAnchor: skip links are anchors by WCAG convention; the click handler exists only to bypass the app's hash router. */}
      <a
        href="#main"
        className="skip-link"
        onClick={(e) => {
          // The hash router parses #main as an unknown view and resets
          // selection/filter state. Focus #main directly without writing
          // to location.hash.
          e.preventDefault();
          document.getElementById("main")?.focus();
        }}
      >
        Skip to content
      </a>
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
        <main className="main" id="main" tabIndex={-1}>
          {fetchError && (
            <div style={{ padding: 16 }}>
              <div className="error-banner">
                Failed to load from GitHub: {fetchError}
              </div>
            </div>
          )}
          <Suspense
            fallback={
              <div className="loader">
                <div className="loader-pulse" />
              </div>
            }
          >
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
          </Suspense>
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
        </main>

        {!isMobile && (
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
              <DetailPanel
                cip={selected}
                byNum={byNum}
                onSelect={onSelect}
                onClose={onClose}
              />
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
        />
      )}
    </>
  );
}

export default App;
