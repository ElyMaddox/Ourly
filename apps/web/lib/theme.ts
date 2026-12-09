import { themeFor } from "@ourly/theme";

export const THEME_STORAGE_KEY = "ourly-theme";

/** Switch the whole site to a theme and remember it for the next page load. */
export function applyTheme(key: string | null | undefined) {
  const theme = themeFor(key);
  document.documentElement.dataset.theme = theme.key;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme.colors.bg);
  try { localStorage.setItem(THEME_STORAGE_KEY, theme.key); } catch { /* private mode */ }
}
