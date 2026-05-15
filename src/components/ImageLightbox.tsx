import { useEffect, useRef } from "react";
import { useFocusTrap } from "../hooks/useFocusTrap";

interface ImageLightboxProps {
  src: string | null | undefined;
  alt?: string | null;
  onClose: () => void;
}

// Full-viewport overlay that displays a single image, scaled to fit. Click the
// backdrop or press Esc to close. Click the image itself does nothing — that
// keeps text selection / right-click-save working as expected.
export function ImageLightbox({ src, alt, onClose }: ImageLightboxProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, !!src);

  useEffect(() => {
    if (!src) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    // Lock background scrolling while open.
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [src, onClose]);

  if (!src) return null;

  const handleBackdrop = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) onClose();
  };

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: backdrop dismiss is a mouse-only affordance; keyboard close goes through the dedicated × button or Esc.
    <div
      className="image-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={alt || "Image preview"}
      onClick={handleBackdrop}
      ref={dialogRef}
    >
      <button
        type="button"
        className="image-lightbox-close"
        onClick={onClose}
        aria-label="Close image preview"
        title="Close (Esc)"
      >
        ×
      </button>
      <img src={src} alt={alt || "Image preview"} />
    </div>
  );
}
