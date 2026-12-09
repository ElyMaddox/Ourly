import type { UrgencyLevel } from "./types";

export interface UrgencyInfo {
  level: UrgencyLevel;
  key: "urgent" | "high" | "medium" | "low" | "someday";
  label: string;
  color: string;
}

/** Preset urgency scale. Separate from event-type colors on purpose. */
export const URGENCY_LEVELS: readonly UrgencyInfo[] = [
  { level: 1, key: "urgent", label: "Urgent", color: "#dc2626" },
  { level: 2, key: "high", label: "High", color: "#ea580c" },
  { level: 3, key: "medium", label: "Medium", color: "#ca8a04" },
  { level: 4, key: "low", label: "Low", color: "#2563eb" },
  { level: 5, key: "someday", label: "Someday", color: "#6b7280" },
] as const;

/** Tasks with no urgency set are treated as Medium. */
export const DEFAULT_URGENCY: UrgencyLevel = 3;

export function urgencyInfo(level: UrgencyLevel | null | undefined): UrgencyInfo {
  return URGENCY_LEVELS.find((u) => u.level === (level ?? DEFAULT_URGENCY)) ?? URGENCY_LEVELS[2]!;
}
