// Discovery [beta] tab — the home for off-spec context about a CIP. Today
// that's just forum mentions (groups.io + Canton Network Forum). The
// component is structured so future sources (GitHub conversations, vote
// outcomes, related-CIP cross-refs, Splice release notes) can land here
// as additional rows in the same merged list, each tagged with a source
// chip and ordered by recency.

import { useMemo, useState } from "react";
import type { ForumMessage } from "../utils/forumMentions";

interface DiscoveryTabProps {
  cipNum: number;
  merged: ForumMessage[];
  // Group slugs whose data is still loading. Used for both the header
  // hint and the per-chip "(searching…)" annotation.
  loadingSources: ReadonlySet<string>;
  // All source slugs we tried, even those that returned 0 results. Drives
  // the filter chip strip — chips show only for sources we actually
  // searched, so the UI doesn't list dead sections.
  searchedSources: ReadonlySet<string>;
  getGroupLabel: (slug: string) => string;
  onOpenPost: (url: string) => void;
}

const ALL_SOURCES = "__all__";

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

function truncate(s: string, n: number): string {
  if (!s) return "";
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

function DiscoveryTab({
  cipNum,
  merged,
  loadingSources,
  searchedSources,
  getGroupLabel,
  onOpenPost,
}: DiscoveryTabProps) {
  const [activeSource, setActiveSource] = useState<string>(ALL_SOURCES);

  // Per-source counts drive the chip labels. Computed off `merged` so they
  // stay in lockstep with whatever the parent has fetched so far.
  const countsBySource = useMemo<Map<string, number>>(() => {
    const counts = new Map<string, number>();
    for (const m of merged) {
      counts.set(m.group, (counts.get(m.group) ?? 0) + 1);
    }
    return counts;
  }, [merged]);

  const filtered = useMemo<ForumMessage[]>(() => {
    if (activeSource === ALL_SOURCES) return merged;
    return merged.filter((m) => m.group === activeSource);
  }, [merged, activeSource]);

  // Sort sources alphabetically by label for a stable chip order regardless
  // of which source happens to return first.
  const sourceList = useMemo<string[]>(() => {
    return [...searchedSources].sort((a, b) =>
      getGroupLabel(a).localeCompare(getGroupLabel(b)),
    );
  }, [searchedSources, getGroupLabel]);

  const anyLoading = loadingSources.size > 0;
  const cipLabel = `cip-${String(cipNum).padStart(4, "0")}`;

  // --- Empty state -----------------------------------------------------

  if (merged.length === 0 && !anyLoading) {
    const sourceLabels = sourceList.map((s) => getGroupLabel(s)).join(", ");
    return (
      <div className="detail-section flush">
        <div className="discovery-empty">
          <div className="discovery-empty-title">
            No discovery results for {cipLabel}
          </div>
          <div className="discovery-empty-body">
            Nothing in {sourceLabels} references this CIP yet. Discovery indexes
            community discussion and other off-spec context — when people start
            talking about this proposal, it'll show up here.
          </div>
        </div>
      </div>
    );
  }

  if (merged.length === 0 && anyLoading) {
    return (
      <div className="detail-section flush">
        <div className="discovery-loading">
          <div className="loader-pulse" />
          <div className="loader-text">Searching discovery sources…</div>
        </div>
      </div>
    );
  }

  // --- Populated -------------------------------------------------------

  return (
    <div className="detail-section flush">
      <div className="discovery-bar">
        <button
          type="button"
          className={`discovery-chip${activeSource === ALL_SOURCES ? " active" : ""}`}
          onClick={() => setActiveSource(ALL_SOURCES)}
        >
          All <span className="discovery-chip-count">{merged.length}</span>
        </button>
        {sourceList.map((slug) => {
          const count = countsBySource.get(slug) ?? 0;
          const isLoading = loadingSources.has(slug);
          return (
            <button
              key={slug}
              type="button"
              className={`discovery-chip group-${slug}${activeSource === slug ? " active" : ""}`}
              onClick={() => setActiveSource(slug)}
              disabled={count === 0 && !isLoading}
              title={isLoading ? "Still searching…" : undefined}
            >
              {getGroupLabel(slug)}{" "}
              <span className="discovery-chip-count">
                {isLoading && count === 0 ? "…" : count}
              </span>
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <div className="discovery-empty-filter">
          No results in {getGroupLabel(activeSource)} for {cipLabel}.
        </div>
      ) : (
        <div className="discovery-list">
          {filtered.map((m: ForumMessage) => (
            <button
              key={m.url}
              type="button"
              className="discovery-row"
              onClick={() => onOpenPost(m.url)}
              title={m.subject}
            >
              <div className="discovery-row-meta">
                <span className={`forum-group-chip group-${m.group}`}>
                  {getGroupLabel(m.group)}
                </span>
                <span className="discovery-row-author">{m.author}</span>
                <span className="discovery-row-dot">·</span>
                <span className="discovery-row-date">
                  {formatRel(m.publishedAt)}
                </span>
              </div>
              <div className="discovery-row-subject">
                {truncate(m.subject, 100)}
              </div>
              {m.bodyText && (
                <div className="discovery-row-excerpt">
                  {truncate(m.bodyText.replace(/\s+/g, " ").trim(), 200)}
                </div>
              )}
            </button>
          ))}
        </div>
      )}

      {anyLoading && filtered.length > 0 && (
        <div className="discovery-footnote">Still searching some sources…</div>
      )}
    </div>
  );
}

export default DiscoveryTab;
