import type { RefObject } from "react";
import type { ThemePreference } from "../hooks/useTheme";
import { DATA_REPO } from "../utils/config";
import type { GroupBy } from "./GroupedView";
import ThemeToggle from "./ThemeToggle";

type View = "groups" | "graph" | "forum";

interface TopbarProps {
  view: View;
  onChangeView: (v: View) => void;
  groupBy: GroupBy;
  onChangeGroupBy: (g: GroupBy) => void;
  search: string;
  onChangeSearch: (s: string) => void;
  searchInputRef: RefObject<HTMLInputElement>;
  loading: boolean;
  onRefresh: () => void;
  fetchedAt: string | null;
  fetchedRel: string;
  isMobile: boolean;
  onOpenOverflow: () => void;
  themePreference: ThemePreference;
  onToggleTheme: () => void;
}

function Brand() {
  return (
    <div className="brand">
      <div className="brand-mark" />
      <div className="brand-name">
        CIP Explorer<span className="sub">{DATA_REPO}</span>
      </div>
    </div>
  );
}

function ViewToggle({
  view,
  onChange,
}: {
  view: View;
  onChange: (v: View) => void;
}) {
  return (
    <div className="seg">
      <button
        type="button"
        className={view === "groups" ? "active" : ""}
        onClick={() => onChange("groups")}
      >
        ⬚ Grouped
      </button>
      <button
        type="button"
        className={view === "graph" ? "active" : ""}
        onClick={() => onChange("graph")}
      >
        ◌ Graph
      </button>
      <button
        type="button"
        className={view === "forum" ? "active" : ""}
        onClick={() => onChange("forum")}
      >
        💬 Forum
      </button>
    </div>
  );
}

function GroupByToggle({
  groupBy,
  onChange,
  compact,
}: {
  groupBy: GroupBy;
  onChange: (g: GroupBy) => void;
  compact?: boolean;
}) {
  const labels = compact
    ? { group: "Type", status: "Status", author: "Author" }
    : {
        group: "by Layer/Type",
        status: "by Status",
        author: "by Author",
      };
  return (
    <div
      className={`seg${compact ? "" : " desktop-only"}`}
      style={compact ? { flex: "none" } : { marginLeft: 6 }}
    >
      <button
        type="button"
        className={groupBy === "group" ? "active" : ""}
        onClick={() => onChange("group")}
      >
        {labels.group}
      </button>
      <button
        type="button"
        className={groupBy === "status" ? "active" : ""}
        onClick={() => onChange("status")}
      >
        {labels.status}
      </button>
      <button
        type="button"
        className={groupBy === "author" ? "active" : ""}
        onClick={() => onChange("author")}
      >
        {labels.author}
      </button>
    </div>
  );
}

function SearchInput({
  inputRef,
  value,
  onChange,
  placeholder,
}: {
  inputRef: RefObject<HTMLInputElement>;
  value: string;
  onChange: (s: string) => void;
  placeholder: string;
}) {
  return (
    <div className="search">
      <span className="search-icon">⌕</span>
      <input
        ref={inputRef}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label="Search CIPs, authors, status"
      />
      {value && (
        <button
          type="button"
          className="search-clear"
          onClick={() => onChange("")}
          aria-label="Clear search"
          title="Clear search"
        >
          ×
        </button>
      )}
    </div>
  );
}

function DesktopRow(props: TopbarProps) {
  const {
    view,
    onChangeView,
    groupBy,
    onChangeGroupBy,
    search,
    onChangeSearch,
    searchInputRef,
    loading,
    onRefresh,
    fetchedAt,
    fetchedRel,
  } = props;
  return (
    <div className="topbar-row row-1">
      <Brand />
      <ViewToggle view={view} onChange={onChangeView} />
      {view === "groups" && (
        <GroupByToggle groupBy={groupBy} onChange={onChangeGroupBy} />
      )}
      <div className="grow" />
      <SearchInput
        inputRef={searchInputRef}
        value={search}
        onChange={onChangeSearch}
        placeholder="Search CIPs, authors, status…  (press / to focus)"
      />
      {fetchedAt && <span className="last-updated">updated {fetchedRel}</span>}
      <ThemeToggle
        preference={props.themePreference}
        onToggle={props.onToggleTheme}
      />
      <button
        type="button"
        className={`btn primary desktop-only ${loading ? "spinning" : ""}`}
        onClick={onRefresh}
        disabled={loading}
      >
        <span className="icon">↻</span>
        {loading ? "Fetching…" : "Refresh"}
      </button>
    </div>
  );
}

function MobileRows(props: TopbarProps) {
  const {
    view,
    onChangeView,
    groupBy,
    onChangeGroupBy,
    search,
    onChangeSearch,
    searchInputRef,
    onOpenOverflow,
  } = props;
  return (
    <>
      <div className="topbar-row row-1">
        <Brand />
        <ViewToggle view={view} onChange={onChangeView} />
        <div className="grow" />
        <button
          type="button"
          className="icon-btn"
          aria-label="More options"
          onClick={onOpenOverflow}
        >
          ⋯
        </button>
      </div>
      <div className="topbar-row row-2">
        <SearchInput
          inputRef={searchInputRef}
          value={search}
          onChange={onChangeSearch}
          placeholder="Search…"
        />
        {view === "groups" && (
          <GroupByToggle groupBy={groupBy} onChange={onChangeGroupBy} compact />
        )}
      </div>
    </>
  );
}

export default function Topbar(props: TopbarProps) {
  return (
    <div className="topbar">
      {props.isMobile ? <MobileRows {...props} /> : <DesktopRow {...props} />}
    </div>
  );
}
