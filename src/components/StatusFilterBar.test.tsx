import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Cip } from "../utils/types";
import {
  type SetStatusFilter,
  type StatusFilter,
  StatusFilterBar,
} from "./StatusFilterBar";

vi.mock("../hooks/useViewportBreakpoint", () => ({
  useViewportBreakpoint: vi.fn(() => "desktop"),
}));

vi.mock("./BottomSheet", () => ({
  default: ({
    open,
    children,
    ariaLabel,
  }: {
    open: boolean;
    children: React.ReactNode;
    ariaLabel: string;
  }) =>
    open ? (
      <div data-testid="mock-bottom-sheet" role="dialog" aria-label={ariaLabel}>
        {children}
      </div>
    ) : null,
}));

import { useViewportBreakpoint } from "../hooks/useViewportBreakpoint";

const mockedUseViewportBreakpoint = vi.mocked(useViewportBreakpoint);

function makeCip(num: number, status: string): Cip {
  return {
    num,
    id: `CIP-${num}`,
    title: `CIP ${num}`,
    author: "",
    type: "",
    status,
    layer: "",
    category: "",
    group: "",
    created: "",
    body: "",
    refs: { backRefs: [], replaces: [], replacedBy: [], related: [] } as never,
    raw: "",
    sourceLinks: [],
  };
}

const SAMPLE: Cip[] = [
  makeCip(1, "approved"),
  makeCip(2, "approved"),
  makeCip(3, "approved"),
  makeCip(4, "final"),
  makeCip(5, "final"),
  makeCip(6, "draft"),
];

function Harness({
  initial = new Set<string>(),
  variant,
}: {
  initial?: StatusFilter;
  variant?: "toolbar" | "inline";
}) {
  const [filter, setFilter] = useState<StatusFilter>(initial);
  const setStatusFilter: SetStatusFilter = (next) => {
    setFilter((prev) => (typeof next === "function" ? next(prev) : next));
  };
  const filtered = filter.size
    ? SAMPLE.filter((c) => filter.has(c.status))
    : SAMPLE;
  return (
    <StatusFilterBar
      cips={filtered}
      allCips={SAMPLE}
      statusFilter={filter}
      setStatusFilter={setStatusFilter}
      variant={variant}
    />
  );
}

describe("StatusFilterBar", () => {
  beforeEach(() => {
    mockedUseViewportBreakpoint.mockReturnValue("desktop");
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("renders the total proposal count", () => {
    render(<Harness />);
    expect(screen.getByText(/6 proposals/)).toBeDefined();
  });

  it("count text stays constant when a filter is active", () => {
    render(<Harness initial={new Set(["approved"])} />);
    expect(screen.getByText(/6 proposals/)).toBeDefined();
  });

  it("trigger badge shows the filtered count when filters are active", () => {
    render(<Harness initial={new Set(["approved", "final"])} />);
    const trigger = screen.getByRole("button", { expanded: false });
    expect(trigger.textContent).toContain("(5)");
  });

  it("opens panel on trigger click and lists statuses", () => {
    render(<Harness />);
    expect(screen.queryByRole("listbox")).toBeNull();
    fireEvent.click(screen.getByRole("button", { expanded: false }));
    expect(screen.getByRole("listbox")).toBeDefined();
    expect(screen.getByLabelText(/approved/)).toBeDefined();
    expect(screen.getByLabelText(/final/)).toBeDefined();
    expect(screen.getByLabelText(/draft/)).toBeDefined();
  });

  it("toggling a checkbox updates the trigger badge", () => {
    render(<Harness />);
    const trigger = screen.getByRole("button", { expanded: false });
    fireEvent.click(trigger);
    fireEvent.click(screen.getByLabelText(/approved/));
    expect(trigger.textContent).toContain("(3)");
    fireEvent.click(screen.getByLabelText(/approved/));
    expect(trigger.textContent).not.toContain("(");
  });

  it("Escape closes the desktop popover", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { expanded: false }));
    expect(screen.getByRole("listbox")).toBeDefined();
    act(() => {
      fireEvent.keyDown(document, { key: "Escape" });
    });
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("outside click closes the desktop popover", () => {
    render(
      <div>
        <Harness />
        <div data-testid="outside">outside</div>
      </div>,
    );
    fireEvent.click(screen.getByRole("button", { expanded: false }));
    expect(screen.getByRole("listbox")).toBeDefined();
    fireEvent.mouseDown(screen.getByTestId("outside"));
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("clear button is disabled when no filters active", () => {
    render(<Harness />);
    const clear = screen.getByRole("button", { name: /clear filters/i });
    expect((clear as HTMLButtonElement).disabled).toBe(true);
  });

  it("clear button is enabled when filters exist", () => {
    render(<Harness initial={new Set(["approved"])} />);
    const clear = screen.getByRole("button", { name: /clear filters/i });
    expect((clear as HTMLButtonElement).disabled).toBe(false);
  });

  it("clear button clears all selections", () => {
    render(<Harness initial={new Set(["approved", "final"])} />);
    fireEvent.click(screen.getByRole("button", { name: /clear filters/i }));
    expect(screen.getByText(/6 proposals/)).toBeDefined();
  });

  it('variant="inline" renders the list inline without trigger', () => {
    render(<Harness variant="inline" />);
    expect(screen.queryByRole("button", { expanded: false })).toBeNull();
    expect(screen.getByLabelText(/approved/)).toBeDefined();
    expect(
      screen.getByRole("button", { name: /clear filters/i }),
    ).toBeDefined();
  });

  it("uses BottomSheet on mobile breakpoint", () => {
    mockedUseViewportBreakpoint.mockReturnValue("mobile");
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { expanded: false }));
    expect(screen.getByTestId("mock-bottom-sheet")).toBeDefined();
    expect(screen.getByLabelText(/approved/)).toBeDefined();
  });
});
