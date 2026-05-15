import { useEffect, useRef } from "react";

const FOCUSABLE_SELECTORS = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

// Elements made inert while a modal is open. `aria-modal` alone does not
// reliably hide background content from assistive tech in all browsers;
// `inert` is the durable cross-browser guarantee. Each entry is the id of
// a page-level region that must be unreachable when a dialog is open.
const BACKGROUND_INERT_IDS = ["main"];

let activeTraps = 0;

function setBackgroundInert(value: boolean): void {
  for (const id of BACKGROUND_INERT_IDS) {
    const el = document.getElementById(id);
    if (!el) continue;
    if (value) el.setAttribute("inert", "");
    else el.removeAttribute("inert");
  }
}

export function useFocusTrap(
  containerRef: React.RefObject<HTMLElement | null>,
  active: boolean,
): void {
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!active || !containerRef.current) return;

    previousFocusRef.current = document.activeElement as HTMLElement;

    activeTraps += 1;
    if (activeTraps === 1) setBackgroundInert(true);

    const focusables = Array.from(
      containerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTORS),
    );

    const firstFocusable = focusables[0];
    if (firstFocusable) {
      firstFocusable.focus();
    } else {
      containerRef.current.focus();
    }

    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key !== "Tab" || !containerRef.current) return;

      const focusableEls = Array.from(
        containerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTORS),
      );
      if (focusableEls.length === 0) return;

      const first = focusableEls[0];
      const last = focusableEls[focusableEls.length - 1];

      if (!first || !last) return;

      if (e.shiftKey) {
        if (document.activeElement === first) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      activeTraps = Math.max(0, activeTraps - 1);
      if (activeTraps === 0) setBackgroundInert(false);
      previousFocusRef.current?.focus();
      previousFocusRef.current = null;
    };
  }, [active, containerRef]);
}
