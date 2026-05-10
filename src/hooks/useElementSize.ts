import { type RefObject, useEffect, useRef, useState } from "react";

export interface ElementSize {
  width: number;
  height: number;
}

interface UseElementSizeOptions {
  // Invoked synchronously inside the ResizeObserver callback, BEFORE the
  // React state update. Use it to mirror the size into a mutable ref that
  // event handlers can read on the same frame the resize happens.
  onMeasure?: (size: ElementSize) => void;
  // Sub-pixel jitter under this threshold is ignored to avoid render churn.
  threshold?: number;
}

// Tracks an element's bounding box across mounts and resizes. Returns the
// committed size for rendering; `onMeasure` covers the synchronous-read case.
export function useElementSize(
  ref: RefObject<HTMLElement | null>,
  { onMeasure, threshold = 0.5 }: UseElementSizeOptions = {},
): ElementSize {
  const [size, setSize] = useState<ElementSize>({ width: 0, height: 0 });

  const onMeasureRef = useRef(onMeasure);
  useEffect(() => {
    onMeasureRef.current = onMeasure;
  }, [onMeasure]);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    let lastSize: ElementSize = { width: 0, height: 0 };

    const measure = (): void => {
      const rect = element.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const next: ElementSize = { width: rect.width, height: rect.height };
      onMeasureRef.current?.(next);

      if (
        Math.abs(lastSize.width - next.width) < threshold &&
        Math.abs(lastSize.height - next.height) < threshold
      ) {
        return;
      }
      lastSize = next;
      setSize(next);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, threshold]);

  return size;
}
