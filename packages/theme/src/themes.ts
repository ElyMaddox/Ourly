/**
 * Color themes. Each profile picks one (profiles.theme); the web app applies it
 * site-wide through CSS variables, and the iPhone app can read the same values.
 *
 * Event-type and urgency colors are not part of a theme: they stay the same in
 * every theme so a color always means the same thing. Themes only set the paper,
 * ink, lines and accent around them.
 */
export interface ThemeColors {
  /** Page background. */
  bg: string;
  /** Cards, panels, dialogs, the calendar grid. */
  surface: string;
  /** Hover fills, segmented controls, quiet wells. */
  surfaceMuted: string;
  line: string;
  lineStrong: string;
  ink: string;
  inkMuted: string;
  accent: string;
  /** Text and icons placed on `accent`. */
  onAccent: string;
  accentSoft: string;
  /** The today marker on the calendar. */
  today: string;
}

export interface Theme {
  key: string;
  name: string;
  /** One line shown under the name in the picker. */
  blurb: string;
  dark: boolean;
  colors: ThemeColors;
}

export const themes = [
  {
    key: "hearth",
    name: "Hearth",
    blurb: "Warm paper and deep teal",
    dark: false,
    colors: {
      bg: "#faf3eb", surface: "#fffcf8", surfaceMuted: "#f3e9de",
      line: "#eadfd2", lineStrong: "#d9c9b8",
      ink: "#2d241e", inkMuted: "#6f6054",
      accent: "#1f6e68", onAccent: "#ffffff", accentSoft: "#dcedea",
      today: "#d6453d",
    },
  },
  {
    key: "meadow",
    name: "Meadow",
    blurb: "Sage and garden green",
    dark: false,
    colors: {
      bg: "#f1f5eb", surface: "#fbfdf8", surfaceMuted: "#e6eddc",
      line: "#dbe4cf", lineStrong: "#c4d1b5",
      ink: "#1e2a1f", inkMuted: "#56655a",
      accent: "#336a3f", onAccent: "#ffffff", accentSoft: "#dcecdc",
      today: "#c9483a",
    },
  },
  {
    key: "marigold",
    name: "Marigold",
    blurb: "Sunny butter and amber",
    dark: false,
    colors: {
      bg: "#fcf3e0", surface: "#fffcf3", surfaceMuted: "#f5e8cb",
      line: "#eedebb", lineStrong: "#dfc999",
      ink: "#2f2412", inkMuted: "#6f5f40",
      accent: "#9a530a", onAccent: "#ffffff", accentSoft: "#f7e3c2",
      today: "#cf412d",
    },
  },
  {
    key: "lagoon",
    name: "Lagoon",
    blurb: "Sea glass and harbor blue",
    dark: false,
    colors: {
      bg: "#ecf3f4", surface: "#f9fdfd", surfaceMuted: "#dfeaec",
      line: "#d1e0e3", lineStrong: "#b6ccd1",
      ink: "#15282d", inkMuted: "#506569",
      accent: "#1b6687", onAccent: "#ffffff", accentSoft: "#d8eaf2",
      today: "#d4464b",
    },
  },
  {
    key: "lilac",
    name: "Lilac",
    blurb: "Soft lavender and plum",
    dark: false,
    colors: {
      bg: "#f5f0f8", surface: "#fdfbfe", surfaceMuted: "#ebe3f1",
      line: "#e1d7e9", lineStrong: "#cbbcd8",
      ink: "#2a2133", inkMuted: "#665a73",
      accent: "#6a47a8", onAccent: "#ffffff", accentSoft: "#e9e0f6",
      today: "#d4405a",
    },
  },
  {
    key: "blush",
    name: "Blush",
    blurb: "Rosewater and berry",
    dark: false,
    colors: {
      bg: "#fbefee", surface: "#fffaf9", surfaceMuted: "#f4e1df",
      line: "#edd6d3", lineStrong: "#dfbdb9",
      ink: "#33201f", inkMuted: "#765b58",
      accent: "#a3365a", onAccent: "#ffffff", accentSoft: "#f6dce3",
      today: "#d0493f",
    },
  },
  {
    key: "ember",
    name: "Ember",
    blurb: "Dark, lamplit, honey glow",
    dark: true,
    colors: {
      bg: "#1c1a1f", surface: "#252229", surfaceMuted: "#2f2b34",
      line: "#3a353f", lineStrong: "#4d4655",
      ink: "#efe9f0", inkMuted: "#aba1b1",
      accent: "#e5a85a", onAccent: "#2a1c09", accentSoft: "#3d3125",
      today: "#f06a5f",
    },
  },
] as const satisfies readonly Theme[];

export type ThemeKey = (typeof themes)[number]["key"];

export const DEFAULT_THEME: ThemeKey = "hearth";

/** The theme for a stored key; unknown or missing keys get the default. */
export function themeFor(key: string | null | undefined): Theme {
  return themes.find((t) => t.key === key) ?? themes.find((t) => t.key === DEFAULT_THEME)!;
}

const cssVar: Record<keyof ThemeColors, string> = {
  bg: "--color-bg",
  surface: "--color-surface",
  surfaceMuted: "--color-surface-muted",
  line: "--color-line",
  lineStrong: "--color-line-strong",
  ink: "--color-ink",
  inkMuted: "--color-ink-muted",
  accent: "--color-accent",
  onAccent: "--color-on-accent",
  accentSoft: "--color-accent-soft",
  today: "--color-today",
};

/** CSS that sets every theme's variables under html[data-theme="key"]. */
export function themeCss(): string {
  return themes
    .map((t) => {
      const vars = (Object.keys(cssVar) as (keyof ThemeColors)[])
        .map((k) => `${cssVar[k]}:${t.colors[k]};`)
        .join("");
      return `html[data-theme="${t.key}"]{${vars}color-scheme:${t.dark ? "dark" : "light"};}`;
    })
    .join("\n");
}

/** WCAG contrast ratio between two #rrggbb colors. */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
    if (!m) throw new Error(`Not a hex color: ${hex}`);
    const [r, g, bl] = [m[1]!, m[2]!, m[3]!].map((h) => {
      const c = parseInt(h, 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}
