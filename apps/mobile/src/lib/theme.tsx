import { themeFor, type Theme } from "@ourly/theme";
import { createContext, useContext, type ReactNode } from "react";

export const fonts = {
  regular: "Figtree_400Regular",
  medium: "Figtree_500Medium",
  semibold: "Figtree_600SemiBold",
  bold: "Figtree_700Bold",
  display: "BricolageGrotesque_700Bold",
  displaySemi: "BricolageGrotesque_600SemiBold",
} as const;

const ThemeContext = createContext<Theme>(themeFor(null));

/** The signed-in person's theme (profiles.theme), same palettes as the website. */
export function ThemeProvider({ themeKey, children }: { themeKey: string | null | undefined; children: ReactNode }) {
  return <ThemeContext.Provider value={themeFor(themeKey)}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  return useContext(ThemeContext);
}

export function useColors() {
  return useContext(ThemeContext).colors;
}
