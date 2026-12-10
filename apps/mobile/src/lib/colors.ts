/** Blend `fg` into `bg` (both "#rrggbb"); `amount` 0..1 is how much of `fg` shows. Like CSS color-mix. */
export function mix(fg: string, bg: string, amount: number): string {
  const p = (h: string) => {
    const s = h.replace("#", "");
    const full = s.length === 3 ? s.split("").map((c) => c + c).join("") : s.slice(0, 6);
    const n = parseInt(full, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as const;
  };
  try {
    const a = p(fg);
    const b = p(bg);
    const out = a.map((v, i) => Math.round(v * amount + b[i]! * (1 - amount)));
    return `#${out.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  } catch {
    return fg;
  }
}
