import type { ItemType, UserTypeColor } from "./types";

export const UNKNOWN_TYPE_COLOR = "#9ca3af";

export interface ResolvedTypeColor {
  color: string;
  /** True when the viewer doesn't have this type: show grey and flag it. */
  unknown: boolean;
  type: ItemType | null;
}

/**
 * The color a viewer sees for an item's type.
 *  - Their own pick, if they made one.
 *  - Built-in types fall back to the default palette.
 *  - Their own custom types fall back to the type's default color.
 *  - Someone else's custom type the viewer hasn't added: grey + unknown.
 */
export function resolveTypeColor(
  typeId: string | null,
  viewerId: string,
  types: Map<string, ItemType>,
  viewerColors: Map<string, string>,
): ResolvedTypeColor {
  if (!typeId) return { color: UNKNOWN_TYPE_COLOR, unknown: false, type: null };
  const type = types.get(typeId) ?? null;
  const picked = viewerColors.get(typeId);
  if (picked) return { color: picked, unknown: false, type };
  if (!type) return { color: UNKNOWN_TYPE_COLOR, unknown: true, type: null };
  if (type.owner_id === null || type.owner_id === viewerId) {
    return { color: type.default_color, unknown: false, type };
  }
  return { color: UNKNOWN_TYPE_COLOR, unknown: true, type };
}

export function colorMap(rows: UserTypeColor[], viewerId: string): Map<string, string> {
  return new Map(rows.filter((r) => r.user_id === viewerId).map((r) => [r.type_id, r.color]));
}

/** Black or white text, whichever reads better on `hex`. */
export function readableTextColor(hex: string): "#000000" | "#ffffff" {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return "#000000";
  const [r, g, b] = [m[1], m[2], m[3]].map((h) => {
    const c = parseInt(h!, 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.4 ? "#000000" : "#ffffff";
}

/** Mix `hex` with white; amount 0 = unchanged, 1 = white. */
export function tint(hex: string, amount: number): string {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return hex;
  const mix = (h: string) =>
    Math.round(parseInt(h, 16) + (255 - parseInt(h, 16)) * amount)
      .toString(16)
      .padStart(2, "0");
  return `#${mix(m[1]!)}${mix(m[2]!)}${mix(m[3]!)}`;
}
