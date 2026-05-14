import DetailPanel from "../DetailPanel";
import type { ThemePreference } from "../hooks/useTheme";
import type { Cip } from "../utils/types";
import BottomSheet from "./BottomSheet";
import type { Snap } from "./BottomSheet/useBottomSheet";
import ForumPostReader from "./ForumPostReader";
import OverflowMenu from "./OverflowMenu";

interface MobileOverlaysProps {
  view: "groups" | "graph" | "forum";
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
  forumPostUrl: string | null;
  forumPostBackLabel: string;
  onOpenForumPost: (url: string) => void;
  onCloseForumPost: () => void;
}

// On mobile the side pane is replaced by a draggable bottom sheet. The
// sheet's content depends on what's "selected": a forum post takes
// precedence over a CIP. In graph view the sheet is suppressed when only a
// CIP is selected (the layout uses an inline split-pane for that case) —
// the reader still gets the sheet though, so reading a forum post from
// graph view is consistent with the other views.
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
  forumPostUrl,
  forumPostBackLabel,
  onOpenForumPost,
  onCloseForumPost,
}: MobileOverlaysProps) {
  const readerOpen = forumPostUrl !== null;
  const cipSheetOpen = view !== "graph" && selected !== null && !readerOpen;

  return (
    <>
      {readerOpen && forumPostUrl && (
        <BottomSheet
          open={true}
          snap={sheetSnap}
          onSnapChange={onSheetSnapChange}
          onDismiss={onCloseForumPost}
          ariaLabel="Forum post"
        >
          <ForumPostReader
            url={forumPostUrl}
            backLabel={forumPostBackLabel}
            onBack={onCloseForumPost}
          />
        </BottomSheet>
      )}
      {cipSheetOpen && (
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
            onOpenForumPost={onOpenForumPost}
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
