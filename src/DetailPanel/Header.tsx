import { GroupPill, StatusPill } from "../components/Pills";
import { REPO_HTML_URL } from "../utils/config";
import type { Cip } from "../utils/types";

type Tab = "overview" | "body";

interface HeaderProps {
  cip: Cip;
  tab: Tab;
  setTab: (t: Tab) => void;
  onClose?: (() => void) | undefined;
}

function Header({ cip, tab, setTab, onClose }: HeaderProps) {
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
      <h2 className="detail-title">{cip.title}</h2>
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
        <a
          className="open-gh"
          href={ghUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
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
      </div>
    </div>
  );
}

export default Header;
