import { useForum } from "../hooks/useForum";
import { groupColor } from "../utils/colors";
import type { Cip, CipRefs } from "../utils/types";
import { StatusPill } from "./Pills";

function truncate(s: string, n: number): string {
  if (!s) return "";
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

function pad(n: number): string {
  return `cip-${String(n).padStart(4, "0")}`;
}

function describeRefs(refs: CipRefs): string {
  const parts: string[] = [];
  if (refs.requires.length) {
    parts.push(`Requires ${refs.requires.map(pad).join(", ")}`);
  }
  if (refs.replaces.length) {
    parts.push(`Replaces ${refs.replaces.map(pad).join(", ")}`);
  }
  if (refs["replaced-by"].length) {
    parts.push(`Replaced by ${refs["replaced-by"].map(pad).join(", ")}`);
  }
  return parts.join(" · ");
}

interface CIPCardProps {
  cip: Cip;
  active: boolean;
  onClick: (cip: Cip) => void;
}

export function CIPCard({ cip, active, onClick }: CIPCardProps) {
  const { mentionsIndex } = useForum();
  const color = groupColor(cip.group);
  const refCount =
    cip.refs.requires.length +
    cip.refs.replaces.length +
    cip.refs["replaced-by"].length;
  const refsTooltip = refCount > 0 ? describeRefs(cip.refs) : "";
  const forumCount = mentionsIndex.get(cip.num) ?? 0;
  return (
    <button
      type="button"
      className={`cip-card${active ? " active" : ""}`}
      style={{ "--card-color": color } as React.CSSProperties}
      onClick={() => onClick(cip)}
      aria-pressed={active}
      aria-label={`${cip.id} — ${cip.title}${cip.status ? ` (${cip.status})` : ""}`}
      data-cip-num={cip.num}
    >
      <div className="cip-num">
        <span>{cip.id}</span>
        <span className="dot-sep">·</span>
        <span>{cip.author ? truncate(cip.author, 30) : "—"}</span>
      </div>
      <div className="cip-title">{cip.title}</div>
      <div className="cip-meta">
        {cip.status && <StatusPill status={cip.status} />}
        {cip.type && cip.type !== cip.group && (
          <span className="pill type">{cip.type}</span>
        )}
        {refCount > 0 && (
          <span className="pill pill-refs" title={refsTooltip}>
            ⌬ {refCount}
          </span>
        )}
        {cip.officialIndex && (
          <span
            className="pill pill-official"
            title={`Listed in the official CIP index · ${cip.officialIndex.section}`}
          >
            📘 official
          </span>
        )}
        {forumCount > 0 && (
          <span
            className="pill pill-forum"
            title={`${forumCount} forum ${forumCount === 1 ? "post mentions" : "posts mention"} this CIP`}
          >
            💬 {forumCount}
          </span>
        )}
      </div>
    </button>
  );
}
