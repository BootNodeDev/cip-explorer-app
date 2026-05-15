import { useEffect, useRef } from "react";

const FOCUSABLE_SELECTORS = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

// `aria-modal` alone does not reliably hide background content from assistive
// tech in all browsers; `inert` is the durable cross-browser guarantee. While
// a trap is active, every element outside the dialog's ancestor chain (topbar,
// footer, side panel, etc.) must be unreachable to pointer, keyboard, and AT.
let activeTraps = 0;
let inertedElements: Element[] = [];

function inertBackground(container: HTMLElement): void {
  let node: Element = container;
  while (node !== document.body) {
    const parent = node.parentElement;
    if (!parent) break;
    for (const sibling of Array.from(parent.children)) {
      if (sibling === node) continue;
      if (sibling.hasAttribute("inert")) continue;
      sibling.setAttribute("inert", "");
      inertedElements.push(sibling);
    }
    node = parent;
  }
}

function clearBackgroundInert(): void {
  for (const el of inertedElements) el.removeAttribute("inert");
  inertedElements = [];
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
    if (activeTraps === 1) inertBackground(containerRef.current);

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
      if (activeTraps === 0) clearBackgroundInert();
      previousFocusRef.current?.focus();
      previousFocusRef.current = null;
    };
  }, [active, containerRef]);
}
