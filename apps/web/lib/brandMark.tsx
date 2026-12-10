import { DEFAULT_THEME, themeFor } from "@ourly/theme";

/**
 * The Ourly mark for app icons: a ring (the "O", and a day going round) with a
 * dot for "now", on the default theme's accent. Plain inline styles because it
 * is drawn by next/og's ImageResponse, not the browser.
 */
export function BrandMark({ size, rounded }: { size: number; rounded: boolean }) {
  const { accent, onAccent } = themeFor(DEFAULT_THEME).colors;
  const ring = Math.round(size * 0.5);
  const stroke = Math.max(2, Math.round(size * 0.09));
  const dot = Math.max(2, Math.round(size * 0.12));
  return (
    <div style={{ width: size, height: size, display: "flex", alignItems: "center", justifyContent: "center", background: accent, borderRadius: rounded ? size * 0.22 : 0 }}>
      <div style={{ width: ring, height: ring, borderRadius: ring, border: `${stroke}px solid ${onAccent}`, display: "flex", alignItems: "flex-start", justifyContent: "flex-end" }}>
        <div style={{ width: dot, height: dot, borderRadius: dot, background: onAccent, marginTop: -dot * 0.6, marginRight: -dot * 0.6 }} />
      </div>
    </div>
  );
}
