import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as v from "valibot";
import Footer from "./components/Footer";
import { type GroupBy, GroupedView } from "./components/GroupedView";
import type { StatusFilter } from "./components/StatusFilterBar";
import DetailPanel from "./DetailPanel";
import GraphView from "./GraphView";
import { useSideWidth } from "./hooks/useSideWidth";
import { DATA_REPO } from "./utils/config";
import { fetchAllCIPs } from "./utils/fetcher";
import { FetchResultSchema } from "./utils/schemas";
import type { Cip, FetchError, FetchProgress } from "./utils/types";

const CACHE_KEY = "cip-explorer.cache.v5";

type View = "groups" | "graph";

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
  const [selectedNum, setSelectedNum] = useState<number | null>(() => {
    // Initialize from URL hash so deep links (#cip-0103) hydrate on first paint.
    try {
      const m = (window.location.hash || "").match(/^#cip-(\d+)$/i);
      if (m && m[1] !== undefined) {
        const n = parseInt(m[1], 10);
        if (Number.isFinite(n)) return n;
      }
    } catch (_e) {
      /* ignore */
    }
    return null;
  });
  const [fetchError, setFetchError] = useState<string | null>(null);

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

  // Status filter HIDES non-matching CIPs (since chip counts and "X of Y" only
  // make sense when the dataset is narrowed). Search instead DIMS non-matching
  // entries — the user keeps full context and can see how their query relates
  // to the rest of the corpus instead of finding a single isolated node.
  const filtered = useMemo<Cip[]>(() => {
    if (!statusFilter.size) return cips;
    return cips.filter((c) => statusFilter.has((c.status || "").toLowerCase()));
  }, [cips, statusFilter]);

  const searchQuery = search.trim().toLowerCase();

  // Global keyboard shortcuts.
  //   Esc → clear current selection
  //   /   → focus the search input (skipped when already typing in a field)
  const searchInputRef = useRef<HTMLInputElement | null>(null);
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
      const data = await fetchAllCIPs((p) => setProgress(p));
      setCips(data.cips);
      setErrors(data.errors);
      setFetchedAt(data.fetchedAt);
      try {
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

  // Load from cache if present. Valibot validates + back-fills defaults for
  // fields older serialised caches may lack (e.g. refs.mentions); on any
  // schema violation or JSON parse failure we fall through to a fresh fetch.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        const data = v.parse(FetchResultSchema, JSON.parse(raw));
        if (data.cips.length) {
          setCips(data.cips);
          setErrors(data.errors);
          setFetchedAt(data.fetchedAt || null);
          setLoading(false);
          return;
        }
      }
    } catch (_e) {
      /* ignore */
    }
    refresh();
  }, [refresh]);

  // Hash-based deep linking: #cip-0042 selects CIP 42. Two-way sync.
  useEffect(() => {
    const readHash = (): void => {
      const m = (window.location.hash || "").match(/^#cip-(\d+)$/i);
      if (m && m[1] !== undefined) {
        const n = parseInt(m[1], 10);
        setSelectedNum((prev) => (prev === n ? prev : n));
      } else {
        setSelectedNum((prev) => (prev == null ? prev : null));
      }
    };
    readHash();
    window.addEventListener("hashchange", readHash);
    return () => window.removeEventListener("hashchange", readHash);
  }, []);

  // Mirror selectedNum -> hash so the URL stays shareable AND each selection
  // change becomes a navigable history entry. That way clicking a relationship
  // link inside the detail panel can be undone with the browser's Back button.
  useEffect(() => {
    const want =
      selectedNum != null ? `#cip-${String(selectedNum).padStart(4, "0")}` : "";
    if (window.location.hash === want) return;
    const url = window.location.pathname + window.location.search + want;
    window.history.pushState(null, "", url);
  }, [selectedNum]);

  const onSelect = useCallback((c: Cip | null | undefined) => {
    // Toggle: clicking the already-selected CIP deselects it.
    setSelectedNum((prev) => {
      if (!c) return null;
      return prev === c.num ? null : c.num;
    });
  }, []);

  const fetchedRel = useMemo(() => {
    if (!fetchedAt) return "";
    const d = new Date(fetchedAt);
    const now = Date.now();
    const diff = (now - d.getTime()) / 1000;
    if (diff < 60) return "just now";
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return (
      d.toLocaleDateString() +
      " " +
      d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    );
  }, [fetchedAt]);

  return (
    <>
      <div className="topbar">
        <div className="brand">
          <div className="brand-mark"></div>
          <div className="brand-name">
            CIP Explorer<span className="sub">{DATA_REPO}</span>
          </div>
        </div>

        <div className="seg">
          <button
            type="button"
            className={view === "groups" ? "active" : ""}
            onClick={() => setView("groups")}
          >
            ⬚ Grouped
          </button>
          <button
            type="button"
            className={view === "graph" ? "active" : ""}
            onClick={() => setView("graph")}
          >
            ◌ Graph
          </button>
        </div>

        {view === "groups" && (
          <div className="seg" style={{ marginLeft: 6 }}>
            <button
              type="button"
              className={groupBy === "group" ? "active" : ""}
              onClick={() => setGroupBy("group")}
            >
              by Layer/Type
            </button>
            <button
              type="button"
              className={groupBy === "status" ? "active" : ""}
              onClick={() => setGroupBy("status")}
            >
              by Status
            </button>
            <button
              type="button"
              className={groupBy === "author" ? "active" : ""}
              onClick={() => setGroupBy("author")}
            >
              by Author
            </button>
          </div>
        )}

        <div className="grow"></div>

        <div className="search">
          <span className="search-icon">⌕</span>
          <input
            ref={searchInputRef}
            placeholder="Search CIPs, authors, status…  (press / to focus)"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              className="search-clear"
              onClick={() => setSearch("")}
              title="Clear search"
              aria-label="Clear search"
            >
              ×
            </button>
          )}
        </div>

        {fetchedAt && (
          <span className="last-updated">updated {fetchedRel}</span>
        )}

        <button
          type="button"
          className={`btn primary ${loading ? "spinning" : ""}`}
          onClick={refresh}
          disabled={loading}
        >
          <span className="icon">↻</span>
          {loading ? "Fetching…" : "Refresh"}
        </button>
      </div>

      <div
        className="layout"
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
              <div className="loader-pulse"></div>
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
                  ></div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* biome-ignore lint/a11y/useSemanticElements: <hr> can't carry pointer/keyboard handlers; this is an interactive split-pane handle, not a content separator. */}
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
        ></div>
        <div className="side">
          <DetailPanel
            cip={selected}
            byNum={byNum}
            onSelect={onSelect}
            onClose={() => setSelectedNum(null)}
          />
        </div>
      </div>
      <Footer />
    </>
  );
}

export default App;
