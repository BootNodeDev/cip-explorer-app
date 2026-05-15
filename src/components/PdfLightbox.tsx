import { useEffect, useRef } from "react";
import { useFocusTrap } from "../hooks/useFocusTrap";

interface PdfLightboxProps {
  src: string | null | undefined;
  sourceUrl?: string | null;
  title?: string | null;
  onClose: () => void;
}

// Full-viewport modal that embeds a PDF via iframe. PDFs are served through
// jsDelivr (a GitHub CDN) because raw.githubusercontent.com sets
// X-Frame-Options: deny + Content-Type: application/octet-stream, which
// would block both the iframe and inline rendering.
//
// `sourceUrl` is the human-readable github.com blob URL, surfaced as an
// "Open in new tab" link so users can fall back if the iframe fails.
export function PdfLightbox({
  src,
  sourceUrl,
  title,
  onClose,
}: PdfLightboxProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, !!src);

  useEffect(() => {
    if (!src) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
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
    // biome-ignore lint/a11y/useKeyWithClickEvents: backdrop dismiss is a mouse-only affordance; keyboard close goes through Esc or the × button.
    <div
      className="pdf-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={title || "PDF preview"}
      onClick={handleBackdrop}
      ref={dialogRef}
    >
      <div className="pdf-lightbox-frame">
        <div className="pdf-lightbox-toolbar">
          <span className="pdf-lightbox-title" title={title || undefined}>
            {title || "PDF"}
          </span>
          {sourceUrl && (
            <a
              className="pdf-lightbox-source"
              href={sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open in new tab ↗
            </a>
          )}
          <button
            type="button"
            className="pdf-lightbox-close"
            onClick={onClose}
            aria-label="Close PDF preview"
            title="Close (Esc)"
          >
            ×
          </button>
        </div>
        <iframe
          src={src}
          title={title || "PDF preview"}
          className="pdf-lightbox-iframe"
        />
      </div>
    </div>
  );
}
