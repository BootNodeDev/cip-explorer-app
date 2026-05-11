import { useEffect, useState } from "react";

export type Breakpoint = "mobile" | "tablet" | "desktop";

const MOBILE_MAX = 640;
const TABLET_MAX = 900;
// Low-height viewports (landscape phones) need the mobile sheet pattern even
// when width exceeds 900 (iPhone 15 Pro Max: 932, Pixel 8 Pro: 915).
const SHORT_HEIGHT = 500;

const readBreakpoint = (): Breakpoint => {
  if (typeof window === "undefined") return "desktop";
  if (window.matchMedia(`(max-height: ${SHORT_HEIGHT}px)`).matches) {
    return "mobile";
  }
  if (window.matchMedia(`(max-width: ${MOBILE_MAX}px)`).matches)
    return "mobile";
  if (window.matchMedia(`(max-width: ${TABLET_MAX}px)`).matches)
    return "tablet";
  return "desktop";
};

export function useViewportBreakpoint(): Breakpoint {
  const [bp, setBp] = useState<Breakpoint>(readBreakpoint);

  useEffect(() => {
    const mobile = window.matchMedia(`(max-width: ${MOBILE_MAX}px)`);
    const tablet = window.matchMedia(`(max-width: ${TABLET_MAX}px)`);
    const short = window.matchMedia(`(max-height: ${SHORT_HEIGHT}px)`);
    const update = (): void => setBp(readBreakpoint());
    mobile.addEventListener("change", update);
    tablet.addEventListener("change", update);
    short.addEventListener("change", update);
    return () => {
      mobile.removeEventListener("change", update);
      tablet.removeEventListener("change", update);
      short.removeEventListener("change", update);
    };
  }, []);

  return bp;
}
