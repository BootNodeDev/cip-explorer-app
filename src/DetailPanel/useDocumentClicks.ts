import { type RefObject, useEffect } from "react";
import type { Cip } from "../utils/types";

interface ImageClick {
  src: string;
  alt: string;
}
interface PdfClick {
  src: string;
  sourceUrl: string;
  title: string;
}

interface UseDocumentClicksOpts {
  rootRef: RefObject<HTMLDivElement | null>;
  cip: Cip | null | undefined;
  byNum: Map<number, Cip>;
  onSelect: (cip: Cip) => void;
  onImage: (img: ImageClick) => void;
  onPdf: (pdf: PdfClick) => void;
}

const ANCHOR_SCROLL_DELAY_MS = 80;

// Single delegated click listener attached to the .detail wrapper. The
// markdown renderer encodes intent in `data-md-*` attributes; this hook
// reads them and routes to image lightbox / PDF lightbox / cross-CIP
// navigation / same-page anchor scroll. Modifier-clicks fall through so
// users can still ⌘-click to open in a new tab.
export function useDocumentClicks({
  rootRef,
  cip,
  byNum,
  onSelect,
  onImage,
  onPdf,
}: UseDocumentClicksOpts): void {
  // biome-ignore lint/correctness/useExhaustiveDependencies: `cip` is a *structural* dependency — the .detail wrapper only mounts when cip is truthy, so the listener has to rebind on the null↔selected transition even though the handler body doesn't read cip.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const onClick = (event: MouseEvent): void => {
      if (
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        event.button === 1
      ) {
        return;
      }

      const target = event.target as Element | null;
      if (!target) return;

      const markdownRoot = target.closest(".md");
      if (!markdownRoot || !root.contains(markdownRoot)) return;

      const image = target.closest("img") as HTMLImageElement | null;
      if (image && markdownRoot.contains(image)) {
        event.preventDefault();
        onImage({ src: image.currentSrc || image.src, alt: image.alt || "" });
        return;
      }

      const anchor = target.closest("a") as HTMLAnchorElement | null;
      if (!anchor || !markdownRoot.contains(anchor)) return;

      const pdfAttr = anchor.getAttribute("data-md-pdf");
      if (pdfAttr) {
        event.preventDefault();
        onPdf({
          src: pdfAttr,
          sourceUrl: anchor.getAttribute("data-md-pdf-source") || anchor.href,
          title: anchor.textContent || "",
        });
        return;
      }

      const cipAttr = anchor.getAttribute("data-md-cip");
      const anchorAttr = anchor.getAttribute("data-md-anchor");

      if (cipAttr) {
        const targetCip = byNum.get(parseInt(cipAttr, 10));
        if (targetCip) {
          event.preventDefault();
          onSelect(targetCip);
          if (anchorAttr) scheduleAnchorScroll(anchorAttr);
          return;
        }
      }

      if (anchorAttr && !cipAttr) {
        event.preventDefault();
        scrollToAnchor(root, anchorAttr);
      }
    };

    root.addEventListener("click", onClick);
    return () => root.removeEventListener("click", onClick);
  }, [byNum, onSelect, onImage, onPdf, cip]);
}

// Delayed so the new CIP's body has time to mount before we look up its
// in-body anchor target.
function scheduleAnchorScroll(anchorId: string): void {
  setTimeout(() => {
    const element = document.querySelector(`[id="${CSS.escape(anchorId)}"]`);
    if (!element || !("scrollIntoView" in element)) return;

    (element as HTMLElement).scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }, ANCHOR_SCROLL_DELAY_MS);
}

function scrollToAnchor(root: HTMLElement, anchorId: string): void {
  const element =
    root.querySelector(`[id="${CSS.escape(anchorId)}"]`) ||
    document.querySelector(`[id="${CSS.escape(anchorId)}"]`);
  if (!element || !("scrollIntoView" in element)) return;

  (element as HTMLElement).scrollIntoView({
    behavior: "smooth",
    block: "start",
  });
}
