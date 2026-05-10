import { groupColor } from "../utils/colors";

interface StatusPillProps {
  status: string | null | undefined;
}

export function StatusPill({ status }: StatusPillProps) {
  const cls = `pill status-${(status || "").toLowerCase().replace(/\s+/g, "-")}`;
  return <span className={cls}>{status || "unknown"}</span>;
}

interface GroupPillProps {
  group: string | null | undefined;
}

export function GroupPill({ group }: GroupPillProps) {
  const c = groupColor(group);
  return (
    <span
      className="pill"
      style={{ background: "transparent", borderColor: c, color: c }}
    >
      {group}
    </span>
  );
}
