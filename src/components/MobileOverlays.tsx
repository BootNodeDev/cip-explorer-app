import DetailPanel from "../DetailPanel";
import type { ThemePreference } from "../hooks/useTheme";
import type { Cip } from "../utils/types";
import BottomSheet from "./BottomSheet";
import type { Snap } from "./BottomSheet/useBottomSheet";
import OverflowMenu from "./OverflowMenu";

interface MobileOverlaysProps {
  view: "groups" | "graph";
  selected: Cip | null;
  byNum: Map<number, Cip>;
  onSelect: (cip: Cip | null | undefined) => void;
  onClose: () => void;
  sheetSnap: Snap;
  onSheetSnapChange: (snap: Snap) => void;
  overflowOpen: boolean;
  onCloseOverflow: () => void;
  fetchedRel: string;
  loading: boolean;
  onRefresh: () => void;
  themePreference: ThemePreference;
  onToggleTheme: () => void;
}

// Detail sheet shows for grouped view only; graph view uses an inline split.
export default function MobileOverlays({
  view,
  selected,
  byNum,
  onSelect,
  onClose,
  sheetSnap,
  onSheetSnapChange,
  overflowOpen,
  onCloseOverflow,
  fetchedRel,
  loading,
  onRefresh,
  themePreference,
  onToggleTheme,
}: MobileOverlaysProps) {
  return (
    <>
      {view === "groups" && (
        <BottomSheet
          open={selected !== null}
          snap={sheetSnap}
          onSnapChange={onSheetSnapChange}
          onDismiss={onClose}
          ariaLabel="CIP detail"
        >
          <DetailPanel
            cip={selected}
            byNum={byNum}
            onSelect={onSelect}
            onClose={onClose}
          />
        </BottomSheet>
      )}
      <OverflowMenu
        open={overflowOpen}
        onClose={onCloseOverflow}
        fetchedAtLabel={fetchedRel}
        loading={loading}
        onRefresh={onRefresh}
        themePreference={themePreference}
        onToggleTheme={onToggleTheme}
      />
    </>
  );
}
