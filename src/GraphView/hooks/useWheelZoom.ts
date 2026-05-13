import {
  type MutableRefObject,
  type RefObject,
  useEffect,
  useRef,
} from "react";
import type { GraphState, Transform } from "../types";

interface UseWheelZoomOptions {
  svgRef: RefObject<SVGSVGElement | null>;
  // Provides synchronous access to the current viewport size; reading
  // through React state would lag the wheel event by a frame.
  viewportRef: MutableRefObject<GraphState>;
  transform: Transform;
  setTransform: (next: Transform) => void;
  minScale?: number;
  maxScale?: number;
  // Sensitivity for a real mouse wheel (one notch ≈ deltaY 100). Lower = slower.
  sensitivity?: number;
  // Sensitivity for ctrl-modified wheel events: macOS trackpad pinch and
  // explicit Ctrl+wheel. These emit small per-event deltas (~1–5) so they
  // need a much larger multiplier to feel responsive.
  pinchSensitivity?: number;
}

// Cursor-anchored wheel zoom on a non-passive listener. React's synthetic
// onWheel registers passively, so a passive `preventDefault` is a no-op —
// and on macOS trackpads, that lets the browser zoom the page during a
// pinch gesture instead.
export function useWheelZoom({
  svgRef,
  viewportRef,
  transform,
  setTransform,
  minScale = 0.2,
  maxScale = 3,
  sensitivity = 0.001,
  pinchSensitivity = 0.01,
}: UseWheelZoomOptions): void {
  const transformRef = useRef(transform);
  useEffect(() => {
    transformRef.current = transform;
  }, [transform]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    const handleWheel = (event: WheelEvent): void => {
      event.preventDefault();

      const current = transformRef.current;
      const multiplier = event.ctrlKey ? pinchSensitivity : sensitivity;
      const nextScale = Math.max(
        minScale,
        Math.min(maxScale, current.k * (1 + -event.deltaY * multiplier)),
      );

      const rect = svg.getBoundingClientRect();
      const mouseX = event.clientX - rect.left;
      const mouseY = event.clientY - rect.top;
      const centerX = viewportRef.current.width / 2;
      const centerY = viewportRef.current.height / 2;

      // Anchor zoom on the cursor: convert mouse to world coords under the
      // current transform, then back to screen coords under the next scale.
      const worldX = (mouseX - centerX - current.x) / current.k;
      const worldY = (mouseY - centerY - current.y) / current.k;

      setTransform({
        x: mouseX - centerX - worldX * nextScale,
        y: mouseY - centerY - worldY * nextScale,
        k: nextScale,
      });
    };

    svg.addEventListener("wheel", handleWheel, { passive: false });
    return () => svg.removeEventListener("wheel", handleWheel);
  }, [
    svgRef,
    viewportRef,
    setTransform,
    minScale,
    maxScale,
    sensitivity,
    pinchSensitivity,
  ]);
}
