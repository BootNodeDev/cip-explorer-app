import type { CSSProperties, ReactNode } from "react";
import { useRef } from "react";
import { useFocusTrap } from "../../hooks/useFocusTrap";
import { type Snap, useBottomSheet } from "./useBottomSheet";

interface BottomSheetProps {
  open: boolean;
  snap: Snap;
  onSnapChange: (snap: Snap) => void;
  onDismiss: () => void;
  ariaLabel: string;
  children: ReactNode;
}

export default function BottomSheet({
  open,
  snap,
  onSnapChange,
  onDismiss,
  ariaLabel,
  children,
}: BottomSheetProps) {
  const { heightStyle, grabberHandlers, isDragging } = useBottomSheet({
    open,
    snap,
    onSnapChange,
    onDismiss,
  });

  const sheetRef = useRef<HTMLDivElement>(null);
  useFocusTrap(sheetRef, open);

  return (
    <>
      {open && (
        <div
          className="bs-scrim"
          onClick={onDismiss}
          aria-hidden="true"
          data-dragging={isDragging || undefined}
        />
      )}
      <div
        className={`bs-sheet${open ? " bs-open" : ""}${snap === "auto" ? " bs-auto" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        style={{ "--sheet-h": heightStyle } as CSSProperties}
        ref={sheetRef}
      >
        {snap !== "auto" && (
          <button
            type="button"
            className="bs-grabber"
            aria-label="Drag to resize, tap to expand"
            {...grabberHandlers}
          >
            <span className="bs-grabber-bar" />
          </button>
        )}
        <div className="bs-content">{children}</div>
      </div>
    </>
  );
}
