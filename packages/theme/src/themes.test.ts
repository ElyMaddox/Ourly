import { describe, expect, it } from "vitest";
import { contrastRatio, DEFAULT_THEME, themeCss, themeFor, themes } from "./themes";

// Same values as core/urgency.ts and theme typeSwatches; kept here so the theme
// package stays dependency-free.
const URGENCY = ["#dc2626", "#ea580c", "#ca8a04", "#2563eb", "#6b7280"];

describe("themes", () => {
  it("have unique keys", () => {
    expect(new Set(themes.map((t) => t.key)).size).toBe(themes.length);
  });

  for (const t of themes) {
    const c = t.colors;
    describe(t.name, () => {
      it("keeps body text readable (AA large on muted, AAA on surface)", () => {
        expect(contrastRatio(c.ink, c.surface)).toBeGreaterThanOrEqual(7);
        expect(contrastRatio(c.ink, c.bg)).toBeGreaterThanOrEqual(7);
        expect(contrastRatio(c.inkMuted, c.surface)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(c.inkMuted, c.surfaceMuted)).toBeGreaterThanOrEqual(4.5);
      });
      it("keeps buttons and accent text readable", () => {
        expect(contrastRatio(c.onAccent, c.accent)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(c.accent, c.accentSoft)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio("#ffffff", c.today)).toBeGreaterThanOrEqual(3);
      });
      it("keeps urgency colors visible as dots and bars", () => {
        for (const u of URGENCY) expect(contrastRatio(u, c.surface)).toBeGreaterThanOrEqual(2.5);
      });
    });
  }

  it("falls back to the default for unknown keys", () => {
    expect(themeFor("nope").key).toBe(DEFAULT_THEME);
    expect(themeFor(null).key).toBe(DEFAULT_THEME);
    expect(themeFor("ember").key).toBe("ember");
  });

  it("emits a rule per theme", () => {
    const css = themeCss();
    for (const t of themes) expect(css).toContain(`html[data-theme="${t.key}"]`);
  });
});
