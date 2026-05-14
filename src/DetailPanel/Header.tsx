import { GroupPill, StatusPill } from "../components/Pills";
import { REPO_HTML_URL } from "../utils/config";
import type { Cip } from "../utils/types";

export type Tab = "overview" | "body" | "discovery";

interface HeaderProps {
  cip: Cip;
  tab: Tab;
  setTab: (t: Tab) => void;
  onClose?: (() => void) | undefined;
  // Count of items across all Discovery sources (forum mentions, future
  // GitHub conversations, etc). Drives the tab badge. 0 → no badge.
  discoveryCount: number;
  // True while at least one Discovery source is still resolving. Doesn't
  // gate the count (which reflects what we've got so far) but lets the
  // tab pulse if we want to surface "data is still coming in".
  discoveryLoading: boolean;
}

function Header({
  cip,
  tab,
  setTab,
  onClose,
  discoveryCount,
  discoveryLoading,
}: HeaderProps) {
  const ghUrl = `${REPO_HTML_URL}/blob/main/${cip.id}/${cip.id}.md`;
  return (
    <div className="detail-header">
      <div className="detail-num">
        <span>{cip.id.toUpperCase()}</span>
        <span className="dot-sep">·</span>
        <GroupPill group={cip.group} />
        <span className="detail-num-end">
          <StatusPill status={cip.status} />
          {onClose && (
            <button
              type="button"
              className="detail-close"
              onClick={onClose}
              title="Close (Esc)"
              aria-label="Close detail"
            >
              ×
            </button>
          )}
        </span>
      </div>
      <div className="detail-title">{cip.title}</div>
      <div className="detail-meta">
        {cip.type && cip.type !== cip.group && (
          <span className="pill">{cip.type}</span>
        )}
        {cip.layer && <span className="pill">layer · {cip.layer}</span>}
        {cip.category && <span className="pill">{cip.category}</span>}
      </div>

      <div className="detail-source-row">
        {cip.sourceLinks.map((link) => (
          <a
            key={link.href}
            className="open-gh"
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
          >
            ↗ {link.label}
          </a>
        ))}
        <a className="open-gh" href={ghUrl} target="_blank" rel="noopener">
          ↗ View on GitHub
        </a>
      </div>

      <div className="detail-tabs">
        <button
          type="button"
          className={`detail-tab ${tab === "overview" ? "active" : ""}`}
          onClick={() => setTab("overview")}
        >
          Overview
        </button>
        <button
          type="button"
          className={`detail-tab ${tab === "body" ? "active" : ""}`}
          onClick={() => setTab("body")}
        >
          Full Text
        </button>
        <button
          type="button"
          className={`detail-tab ${tab === "discovery" ? "active" : ""}${
            discoveryLoading ? " loading" : ""
          }`}
          onClick={() => setTab("discovery")}
          title="Forum mentions, GitHub conversations, and other off-spec context"
        >
          Discovery <span className="tab-beta">beta</span>
          {discoveryCount > 0 && (
            <span className="tab-badge">{discoveryCount}</span>
          )}
        </button>
      </div>
    </div>
  );
}

export default Header;
