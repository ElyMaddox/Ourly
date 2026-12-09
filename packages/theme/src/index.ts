/** Design tokens shared by the website and the iPhone app. */
export const palette = {
  ink: "#1f2328",
  inkMuted: "#59636e",
  line: "#e5e7eb",
  lineStrong: "#d1d5db",
  surface: "#ffffff",
  surfaceMuted: "#f6f7f9",
  accent: "#2f6fec",
  accentSoft: "#e8effd",
  today: "#e5484d",
  warning: "#b45309",
} as const;

/** Swatches offered when picking a type color. */
export const typeSwatches = [
  "#dc2626", "#ea580c", "#ca8a04", "#65a30d", "#16a34a", "#0d9488",
  "#0891b2", "#2563eb", "#4f46e5", "#7c3aed", "#c026d3", "#db2777",
  "#be123c", "#a16207", "#4d7c0f", "#64748b",
] as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radius = { sm: 6, md: 8, lg: 12, pill: 999 } as const;

export const fontSize = { xs: 11, sm: 13, md: 15, lg: 18, xl: 24, xxl: 32 } as const;

/** Height of one hour in the week and day grids, in px. */
export const HOUR_HEIGHT = 48;

export * from "./themes";
