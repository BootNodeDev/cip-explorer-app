import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as v from "valibot";
import type { Snap } from "./components/BottomSheet/useBottomSheet";
import Footer from "./components/Footer";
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

type View = "groups" | "graph";

function readHashNum(): number | null {
  try {
    const m = (window.location.hash || "").match(/^#cip-(\d+)$/i);
    if (m?.[1] !== undefined) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n)) return n;
    }
  } catch (_e) {
    /* ignore */
  }
  return null;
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
  const [view, setView] = useState<View>("groups");
  const [groupBy, setGroupBy] = useState<GroupBy>("status");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(
    () => new Set(),
  );
  const [selectedNum, setSelectedNum] = useState<number | null>(readHashNum);
  const [fetchError, setFetchError] = useState<string | null>(null);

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

  // Hash -> selectedNum (mount + back/forward).
  useEffect(() => {
    const readHash = (): void => {
      const n = readHashNum();
      setSelectedNum((prev) => (prev === n ? prev : n));
    };
    readHash();
    window.addEventListener("hashchange", readHash);
    return () => window.removeEventListener("hashchange", readHash);
  }, []);

  useEffect(() => {
    const want =
      selectedNum != null ? `#cip-${String(selectedNum).padStart(4, "0")}` : "";
    if (window.location.hash === want) return;
    const url = window.location.pathname + window.location.search + want;
    window.history.pushState(null, "", url);
  }, [selectedNum]);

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
