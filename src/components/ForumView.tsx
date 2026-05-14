// Top-level forum browser. Loads the snapshot via context, renders a flat
// reverse-chronological list of every message across both groups, supports
// an All ↔ Mentions filter and integrates with the Topbar search. Clicking
// a row delegates to the App-level reader (which opens the post in the
// side panel) rather than jumping out to groups.io.

import { useMemo, useState } from "react";
import { useForum } from "../hooks/useForum";
import {
  type ForumMessage,
  matchesAllTokens,
  normalizeForSearch,
  tokenizeQuery,
} from "../utils/forumMentions";

interface ForumViewProps {
  searchQuery: string;
  onOpenPost: (url: string) => void;
}

type FilterMode = "all" | "mentions";
type TimeWindow = "7d" | "30d" | "90d" | "all";

interface TimeWindowOption {
  value: TimeWindow;
  label: string;
  // Cutoff in milliseconds before "now". null means no cutoff.
  cutoffMs: number | null;
}

const TIME_WINDOWS: readonly TimeWindowOption[] = [
  { value: "7d", label: "Last 7 days", cutoffMs: 7 * 86400 * 1000 },
  { value: "30d", label: "Last 30 days", cutoffMs: 30 * 86400 * 1000 },
  { value: "90d", label: "Last 90 days", cutoffMs: 90 * 86400 * 1000 },
  { value: "all", label: "All time", cutoffMs: null },
];

function formatRel(iso: string | null): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const diff = (Date.now() - t) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 86400 * 30) return `${Math.floor(diff / 86400)}d ago`;
  return new Date(t).toLocaleDateString();
}

function formatSnapshotAge(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  return new Date(t).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function excerpt(s: string, n: number): string {
  if (!s) return "";
  const flat = s.replace(/\s+/g, " ").trim();
  return flat.length > n ? `${flat.slice(0, n - 1)}…` : flat;
}

// Pre-normalize each message's searchable text once per snapshot. Without
// this every keystroke re-normalizes the full body of every message; the
// cost is small but adds up when typing fast through a 200-msg corpus.
// The cache key is messages identity — useMemo handles invalidation.
interface NormalizedMessage {
  msg: ForumMessage;
  haystack: string;
}

function buildHaystacks(
  messages: readonly ForumMessage[],
): NormalizedMessage[] {
  return messages.map((msg) => ({
    msg,
    haystack: normalizeForSearch(
      `${msg.subject}\n${msg.author}\n${msg.bodyText}`,
    ),
  }));
}

function applyFilters(
  normalized: readonly NormalizedMessage[],
  mode: FilterMode,
  timeWindow: TimeWindow,
  query: string,
): ForumMessage[] {
  const tokens = tokenizeQuery(query);
  const windowDef = TIME_WINDOWS.find((w) => w.value === timeWindow);
  const cutoff =
    windowDef?.cutoffMs != null ? Date.now() - windowDef.cutoffMs : null;
  const out: ForumMessage[] = [];
  for (const { msg, haystack } of normalized) {
    if (mode === "mentions" && msg.cipRefs.length === 0) continue;
    if (cutoff !== null) {
      const t = msg.publishedAt ? Date.parse(msg.publishedAt) : 0;
      if (!Number.isFinite(t) || t < cutoff) continue;
    }
    if (tokens.length === 0) {
      out.push(msg);
      continue;
    }
    if (matchesAllTokens(haystack, tokens)) {
      out.push(msg);
    }
  }
  return out;
}

function ForumRow({
  msg,
  onClick,
}: {
  msg: ForumMessage;
  onClick: (url: string) => void;
}) {
  const { getGroupLabel } = useForum();
  return (
    <button
      type="button"
      className="forum-row"
      onClick={() => onClick(msg.url)}
    >
      <div className="forum-row-head">
        <span className={`forum-row-group group-${msg.group}`}>
          {getGroupLabel(msg.group)}
        </span>
        <span className="forum-row-author">{msg.author}</span>
        <span className="forum-row-date">· {formatRel(msg.publishedAt)}</span>
        {msg.cipRefs.length > 0 && (
          <span className="forum-row-refs">
            {msg.cipRefs.map((n) => (
              <span key={n} className="forum-row-ref">
                cip-{String(n).padStart(4, "0")}
              </span>
            ))}
          </span>
        )}
      </div>
      <div className="forum-row-subject">{msg.subject}</div>
      <div className="forum-row-excerpt">{excerpt(msg.bodyText, 240)}</div>
    </button>
  );
}

function ForumView({ searchQuery, onOpenPost }: ForumViewProps) {
  const { snapshot, loading, error, refresh } = useForum();
  const [filter, setFilter] = useState<FilterMode>("all");
  const [timeWindow, setTimeWindow] = useState<TimeWindow>("30d");

  const messages = snapshot?.messages ?? [];
  const normalized = useMemo(() => buildHaystacks(messages), [messages]);
  const filtered = useMemo(
    () => applyFilters(normalized, filter, timeWindow, searchQuery),
    [normalized, filter, timeWindow, searchQuery],
  );

  if (!snapshot && loading) {
    return (
      <div className="forum-view">
        <div className="forum-view-inner">
          <div className="loader">
            <div className="loader-pulse" />
            <div className="loader-text">Fetching forum snapshot…</div>
          </div>
        </div>
      </div>
    );
  }

  if (!snapshot && error) {
    return (
      <div className="forum-view">
        <div className="forum-view-inner">
          <div className="forum-empty">
            Couldn't load the forum snapshot: <code>{error}</code>
            <div style={{ marginTop: 12 }}>
              <button type="button" className="btn primary" onClick={refresh}>
                Try again
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!snapshot || messages.length === 0) {
    return (
      <div className="forum-view">
        <div className="forum-view-inner">
          <div className="forum-empty">No forum messages in the snapshot.</div>
        </div>
      </div>
    );
  }

  return (
    <div className="forum-view">
      <div className="forum-view-inner">
        <div className="forum-view-header">
          <div className="forum-view-header-top">
            <div className="forum-view-title">Global Synchronizer Forum</div>
            <div className="forum-view-meta">
              {messages.length} posts across{" "}
              {snapshot.groups.map((g) => g.label).join(" + ")} · snapshot{" "}
              {formatSnapshotAge(snapshot.generatedAt)}
              {snapshot.partial && " · partial"}
            </div>
          </div>
          <div className="forum-view-scope">
            All three sources merged here. forum.canton.network is indexed by a
            daily background job and served from storage — no per-CIP search
            needed. Mention pills on CIP cards count this same data, so what you
            see in <strong>Discovery</strong> matches what you see here.
          </div>
        </div>

        <div className="forum-filter">
          <div className="seg">
            <button
              type="button"
              className={filter === "all" ? "active" : ""}
              onClick={() => setFilter("all")}
            >
              All
            </button>
            <button
              type="button"
              className={filter === "mentions" ? "active" : ""}
              onClick={() => setFilter("mentions")}
            >
              Mentions CIPs
            </button>
          </div>
          <div className="seg forum-filter-time">
            {TIME_WINDOWS.map((w) => (
              <button
                key={w.value}
                type="button"
                className={timeWindow === w.value ? "active" : ""}
                onClick={() => setTimeWindow(w.value)}
                title={w.label}
              >
                {w.value === "all" ? "All time" : w.value}
              </button>
            ))}
          </div>
          <div className="forum-filter-count">
            {filtered.length} of {messages.length}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="forum-empty">
            No posts match
            {searchQuery ? ` "${searchQuery}"` : " the current filter"}.
          </div>
        ) : (
          filtered.map((m) => (
            <ForumRow key={m.url} msg={m} onClick={onOpenPost} />
          ))
        )}
      </div>
    </div>
  );
}

export default ForumView;
