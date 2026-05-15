import type { Cip } from "../utils/types";

type RelKind =
  | "requires"
  | "required-by"
  | "replaces"
  | "replaced-by"
  | "obsoletes"
  | "mentions"
  | "mentioned-by";

const REL_ARROWS: Record<RelKind, string> = {
  requires: "→ requires",
  "required-by": "← required by",
  replaces: "⇠ replaces",
  "replaced-by": "⇢ replaced by",
  obsoletes: "✕ obsoletes",
  mentions: "· mentions",
  "mentioned-by": "· mentioned by",
};

interface RelLinkProps {
  kind: RelKind;
  num: number;
  title?: string | null;
  onClick: () => void;
}

function RelLink({ kind, num, title, onClick }: RelLinkProps) {
  return (
    <button
      type="button"
      className="rel-link"
      onClick={onClick}
      title={title || ""}
    >
      <span className="rel-arrow">{REL_ARROWS[kind]}</span>
      <span className="rel-num">cip-{String(num).padStart(4, "0")}</span>
      {title && <span className="rel-title">{title}</span>}
    </button>
  );
}

interface InboundBuckets {
  inboundRequiredBy: Cip[];
  inboundReplaces: Cip[];
  inboundReplacedBy: Cip[];
  inboundMentions: Cip[];
}

// Walk the corpus once collecting every CIP that points at `cip`. Direction
// matters: when other.replaces.includes(cip), cip is replaced BY other; when
// other["replaced-by"].includes(cip), cip REPLACES other. Outbound dedupes
// are handled by the caller — we only emit inbound entries that aren't
// already in cip's own metadata, since well-authored CIPs encode both sides.
function collectInbound(cip: Cip, byNum: Map<number, Cip>): InboundBuckets {
  const ownReplaces = new Set(cip.refs.replaces);
  const ownReplacedBy = new Set(cip.refs["replaced-by"]);

  const inboundRequiredBy: Cip[] = [];
  const inboundReplaces: Cip[] = [];
  const inboundReplacedBy: Cip[] = [];
  const inboundMentions: Cip[] = [];

  byNum.forEach((other) => {
    if (other.num === cip.num) return;
    if (other.refs.requires.includes(cip.num)) {
      inboundRequiredBy.push(other);
    }
    // other.replaces ∋ cip → cip is replaced BY other
    if (
      other.refs.replaces.includes(cip.num) &&
      !ownReplacedBy.has(other.num)
    ) {
      inboundReplacedBy.push(other);
    }
    // other.replaced-by ∋ cip → cip REPLACES other
    if (
      other.refs["replaced-by"].includes(cip.num) &&
      !ownReplaces.has(other.num)
    ) {
      inboundReplaces.push(other);
    }
    if ((other.refs.mentions || []).includes(cip.num)) {
      inboundMentions.push(other);
    }
  });
  return {
    inboundRequiredBy,
    inboundReplaces,
    inboundReplacedBy,
    inboundMentions,
  };
}

interface RelationshipsProps {
  cip: Cip;
  byNum: Map<number, Cip>;
  onSelect: (cip: Cip) => void;
}

function Relationships({ cip, byNum, onSelect }: RelationshipsProps) {
  const refs = cip.refs;
  const {
    inboundRequiredBy,
    inboundReplaces,
    inboundReplacedBy,
    inboundMentions,
  } = collectInbound(cip, byNum);
  const mentionsOut = refs.mentions || [];

  const hasRels =
    refs.requires.length > 0 ||
    refs.replaces.length > 0 ||
    refs["replaced-by"].length > 0 ||
    inboundRequiredBy.length > 0 ||
    inboundReplaces.length > 0 ||
    inboundReplacedBy.length > 0;

  const hasMentions = mentionsOut.length > 0 || inboundMentions.length > 0;

  return (
    <>
      {hasRels && (
        <div className="detail-section">
          <h3>Relationships</h3>
          <div className="rel-list">
            {refs.requires.map((n) => {
              const target = byNum.get(n);
              return (
                <RelLink
                  key={`req-${n}`}
                  kind="requires"
                  num={n}
                  title={target?.title}
                  onClick={() => target && onSelect(target)}
                />
              );
            })}
            {refs.replaces.map((n) => {
              const target = byNum.get(n);
              return (
                <RelLink
                  key={`rep-${n}`}
                  kind="replaces"
                  num={n}
                  title={target?.title}
                  onClick={() => target && onSelect(target)}
                />
              );
            })}
            {inboundReplaces.map((o) => (
              <RelLink
                key={`irepi-${o.num}`}
                kind="replaces"
                num={o.num}
                title={o.title}
                onClick={() => onSelect(o)}
              />
            ))}
            {refs["replaced-by"].map((n) => {
              const target = byNum.get(n);
              return (
                <RelLink
                  key={`repd-${n}`}
                  kind="replaced-by"
                  num={n}
                  title={target?.title}
                  onClick={() => target && onSelect(target)}
                />
              );
            })}
            {inboundReplacedBy.map((o) => (
              <RelLink
                key={`irepd-${o.num}`}
                kind="replaced-by"
                num={o.num}
                title={o.title}
                onClick={() => onSelect(o)}
              />
            ))}
            {inboundRequiredBy.map((o) => (
              <RelLink
                key={`irb-${o.num}`}
                kind="required-by"
                num={o.num}
                title={o.title}
                onClick={() => onSelect(o)}
              />
            ))}
          </div>
        </div>
      )}

      {hasMentions && (
        <div className="detail-section">
          <h3>
            Mentions <span className="h4-meta-note">· detected from prose</span>
          </h3>
          <div className="rel-list">
            {mentionsOut.map((n) => {
              const target = byNum.get(n);
              return (
                <RelLink
                  key={`menO-${n}`}
                  kind="mentions"
                  num={n}
                  title={target?.title}
                  onClick={() => target && onSelect(target)}
                />
              );
            })}
            {inboundMentions.map((o) => (
              <RelLink
                key={`menI-${o.num}`}
                kind="mentioned-by"
                num={o.num}
                title={`(${o.title}) mentions this`}
                onClick={() => onSelect(o)}
              />
            ))}
          </div>
        </div>
      )}
    </>
  );
}

export default Relationships;
