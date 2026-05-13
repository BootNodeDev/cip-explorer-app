import { groupColor } from "../utils/colors";
import type { Cip } from "../utils/types";

interface LegendProps {
  cips: Cip[];
  hiddenGroups: Set<string>;
  setHiddenGroups: (
    update: Set<string> | ((prev: Set<string>) => Set<string>),
  ) => void;
  showMentions: boolean;
  setShowMentions: (update: boolean | ((prev: boolean) => boolean)) => void;
  pinnedCount: number;
  onUnpinAll: () => void;
}

export function Legend({
  cips,
  hiddenGroups,
  setHiddenGroups,
  showMentions,
  setShowMentions,
  pinnedCount,
  onUnpinAll,
}: LegendProps) {
  const allGroups = Array.from(
    new Set(cips.map((c) => c.group || "Other")),
  ).sort();
  const allGroupSet = new Set(allGroups);
  const allHidden =
    allGroups.length > 0 && hiddenGroups.size === allGroups.length;

  return (
    <div className="graph-legend">
      <div className="graph-legend-head">
        <span>Layer / Type</span>
        <span className="legend-toggle">
          <button
            type="button"
            className={`legend-tog${hiddenGroups.size === 0 ? " on" : ""}`}
            onClick={() => setHiddenGroups(new Set())}
            title="Show all groups"
          >
            all
          </button>
          <button
            type="button"
            className={`legend-tog${allHidden ? " on" : ""}`}
            onClick={() => setHiddenGroups(allGroupSet)}
            title="Hide all groups"
          >
            none
          </button>
        </span>
      </div>
      {allGroups.map((k) => {
        const hidden = hiddenGroups.has(k);
        const count = cips.filter((c) => (c.group || "Other") === k).length;
        const visibleGroups = allGroups.filter((g) => !hiddenGroups.has(g));
        const isolated = visibleGroups.length === 1 && visibleGroups[0] === k;
        return (
          <div className={`legend-row-wrap${hidden ? " off" : ""}`} key={k}>
            <button
              type="button"
              className="legend-row legend-btn"
              onClick={() =>
                setHiddenGroups((prev) => {
                  const next = new Set(prev);
                  if (next.has(k)) next.delete(k);
                  else next.add(k);
                  return next;
                })
              }
              title={hidden ? `Show ${k}` : `Hide ${k}`}
            >
              <span
                className="swatch"
                style={{
                  background: groupColor(k),
                  opacity: hidden ? 0.25 : 1,
                }}
              ></span>
              <span style={{ flex: 1, textAlign: "left" }}>{k}</span>
              <span className="legend-count">{count}</span>
            </button>
            <button
              type="button"
              className={`legend-only${isolated ? " active" : ""}`}
              onClick={(e) => {
                e.stopPropagation();
                if (isolated) {
                  setHiddenGroups(new Set());
                } else {
                  setHiddenGroups(new Set(allGroups.filter((g) => g !== k)));
                }
              }}
              title={isolated ? "Show all groups" : `Show only ${k}`}
            >
              only
            </button>
          </div>
        );
      })}
      <div className="legend-spacer"></div>
      <div className="legend-row kind-requires">
        <span className="edge"></span>
        <span className="legend-edge-label">requires</span>
      </div>
      <div className="legend-row kind-replaces">
        <span className="edge dashed"></span>
        <span className="legend-edge-label">replaces / superseded</span>
      </div>
      <button
        type="button"
        className={`legend-row legend-btn kind-mentions${!showMentions ? " off" : ""}`}
        onClick={() => setShowMentions((v) => !v)}
        title={showMentions ? "Hide mentions edges" : "Show mentions edges"}
        style={{ marginTop: 2 }}
      >
        <span
          className="edge dotted"
          style={{ opacity: showMentions ? 1 : 0.4 }}
        ></span>
        <span className="legend-edge-label grow">
          mentions {showMentions ? "" : "(off)"}
        </span>
      </button>
      {pinnedCount > 0 && (
        <button
          type="button"
          className="legend-row legend-btn legend-unpin"
          onClick={onUnpinAll}
          title="Release all pinned nodes back to the simulation"
          style={{ marginTop: 4 }}
        >
          <span className="legend-pin-glyph">📌</span>
          <span className="legend-edge-label grow">
            unpin all ({pinnedCount})
          </span>
        </button>
      )}
    </div>
  );
}
