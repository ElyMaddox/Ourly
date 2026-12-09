import { readableTextColor } from "@ourly/core";

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return ((parts[0]![0] ?? "") + (parts.length > 1 ? parts.at(-1)![0] ?? "" : "")).toUpperCase();
}

export function Avatar({ name, color, size = 20, title }: { name: string; color: string; size?: number; title?: string }) {
  return (
    <span
      title={title ?? name}
      className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold ring-2 ring-surface"
      style={{ width: size, height: size, background: color, color: readableTextColor(color), fontSize: Math.max(9, size * 0.42) }}
    >
      {initials(name)}
    </span>
  );
}
