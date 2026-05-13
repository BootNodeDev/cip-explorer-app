import { useCallback, useEffect, useState } from "react";

export type ThemePreference = "dark" | "light";

const STORAGE_KEY = "cip-explorer.theme";
const DARK_META = "#0e1116";
const LIGHT_META = "#fafbfd";

export function loadStoredTheme(): ThemePreference | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === "dark" || raw === "light") return raw;
    return null;
  } catch (_e) {
    return null;
  }
}

export function saveStoredTheme(preference: ThemePreference): void {
  try {
    localStorage.setItem(STORAGE_KEY, preference);
  } catch (_e) {
    /* quota */
  }
}

function initialPreference(): ThemePreference {
  return loadStoredTheme() ?? "dark";
}

function applyTheme(preference: ThemePreference): void {
  document.documentElement.setAttribute("data-theme", preference);
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute(
      "content",
      preference === "light" ? LIGHT_META : DARK_META,
    );
  }
  const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
  if (colorSchemeMeta) colorSchemeMeta.setAttribute("content", preference);
}

interface UseThemeApi {
  preference: ThemePreference;
  setPreference: (next: ThemePreference) => void;
  toggle: () => void;
}

export function useTheme(): UseThemeApi {
  const [preference, setPreferenceState] =
    useState<ThemePreference>(initialPreference);

  useEffect(() => {
    applyTheme(preference);
  }, [preference]);

  const setPreference = useCallback((next: ThemePreference): void => {
    saveStoredTheme(next);
    setPreferenceState(next);
  }, []);

  const toggle = useCallback((): void => {
    setPreferenceState((current) => {
      const next = current === "dark" ? "light" : "dark";
      saveStoredTheme(next);
      return next;
    });
  }, []);

  return { preference, setPreference, toggle };
}
