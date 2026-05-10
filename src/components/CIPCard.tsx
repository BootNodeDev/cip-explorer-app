import { groupColor } from "../utils/colors";
import type { Cip } from "../utils/types";
import { StatusPill } from "./Pills";

function truncate(s: string, n: number): string {
  if (!s) return "";
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

interface CIPCardProps {
  cip: Cip;
  active: boolean;
  onClick: (cip: Cip) => void;
}

export function CIPCard({ cip, active, onClick }: CIPCardProps) {
  const color = groupColor(cip.group);
  const refCount =
    cip.refs.requires.length +
    cip.refs.replaces.length +
    cip.refs["replaced-by"].length;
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
        {refCount > 0 && <span className="pill pill-refs">⌬ {refCount}</span>}
      </div>
    </button>
  );
}
