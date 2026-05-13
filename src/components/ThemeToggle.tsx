import type { ThemePreference } from "../hooks/useTheme";

const GLYPH: Record<ThemePreference, string> = {
  dark: "🌙",
  light: "☀",
};

const NEXT_LABEL: Record<ThemePreference, string> = {
  dark: "Switch to light mode",
  light: "Switch to dark mode",
};

interface ThemeToggleProps {
  preference: ThemePreference;
  onToggle: () => void;
  variant?: "icon" | "row";
}

export default function ThemeToggle({
  preference,
  onToggle,
  variant = "icon",
}: ThemeToggleProps) {
  if (variant === "row") {
    return (
      <button
        type="button"
        className="theme-toggle-row"
        onClick={onToggle}
        aria-label={NEXT_LABEL[preference]}
      >
        <span className="theme-toggle-glyph">{GLYPH[preference]}</span>
        <span className="theme-toggle-label">Theme: {preference}</span>
      </button>
    );
  }
  return (
    <button
      type="button"
      className="icon-btn theme-toggle"
      onClick={onToggle}
      aria-label={NEXT_LABEL[preference]}
      title={NEXT_LABEL[preference]}
    >
      {GLYPH[preference]}
    </button>
  );
}
