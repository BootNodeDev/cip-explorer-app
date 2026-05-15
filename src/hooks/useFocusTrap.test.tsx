import { act, cleanup, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { useFocusTrap } from "./useFocusTrap";

function TrappedDialog({ active }: { active: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref, active);
  return (
    <div>
      <button type="button" id="outside">
        outside
      </button>
      <div ref={ref}>
        <button type="button" id="first">
          first
        </button>
        <button type="button" id="middle">
          middle
        </button>
        <button type="button" id="last">
          last
        </button>
      </div>
    </div>
  );
}

function makeMain() {
  const main = document.createElement("div");
  main.id = "main";
  document.body.appendChild(main);
  return main;
}

describe("useFocusTrap", () => {
  afterEach(() => {
    cleanup();
    document.getElementById("main")?.remove();
    document.body.removeAttribute("inert");
  });

  it("focuses the first focusable inside the container on activation", () => {
    render(<TrappedDialog active={true} />);
    expect(document.activeElement?.id).toBe("first");
  });

  it("cycles focus on Tab from last to first", () => {
    render(<TrappedDialog active={true} />);
    const last = document.getElementById("last") as HTMLButtonElement;
    last.focus();
    expect(document.activeElement?.id).toBe("last");

    const event = new KeyboardEvent("keydown", {
      key: "Tab",
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      document.dispatchEvent(event);
    });
    expect(document.activeElement?.id).toBe("first");
  });

  it("cycles focus on Shift+Tab from first to last", () => {
    render(<TrappedDialog active={true} />);
    const first = document.getElementById("first") as HTMLButtonElement;
    first.focus();

    const event = new KeyboardEvent("keydown", {
      key: "Tab",
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      document.dispatchEvent(event);
    });
    expect(document.activeElement?.id).toBe("last");
  });

  it("restores focus to the previously focused element on deactivation", () => {
    const outside = document.createElement("button");
    outside.id = "trigger";
    document.body.appendChild(outside);
    outside.focus();
    expect(document.activeElement?.id).toBe("trigger");

    const { rerender } = render(<TrappedDialog active={true} />);
    expect(document.activeElement?.id).toBe("first");

    rerender(<TrappedDialog active={false} />);
    expect(document.activeElement?.id).toBe("trigger");

    outside.remove();
  });

  it("sets inert on #main while a trap is active and clears it on cleanup", () => {
    const main = makeMain();
    const { rerender } = render(<TrappedDialog active={true} />);
    expect(main.hasAttribute("inert")).toBe(true);

    rerender(<TrappedDialog active={false} />);
    expect(main.hasAttribute("inert")).toBe(false);
  });

  it("inerts every body-level sibling outside the dialog's ancestor chain", () => {
    const topbar = document.createElement("header");
    topbar.id = "topbar";
    const footer = document.createElement("footer");
    footer.id = "site-footer";
    document.body.appendChild(topbar);
    document.body.appendChild(footer);

    const { rerender } = render(<TrappedDialog active={true} />);
    expect(topbar.hasAttribute("inert")).toBe(true);
    expect(footer.hasAttribute("inert")).toBe(true);

    rerender(<TrappedDialog active={false} />);
    expect(topbar.hasAttribute("inert")).toBe(false);
    expect(footer.hasAttribute("inert")).toBe(false);

    topbar.remove();
    footer.remove();
  });
});
