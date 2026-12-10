import { dateKey, formatDate, toWall } from "@ourly/core";
import { Pressable, View } from "react-native";
import { tap } from "@/lib/haptics";
import { useColors } from "@/lib/theme";
import { Text } from "./ui";

const LETTERS = ["S", "M", "T", "W", "T", "F", "S"];

/** Compact month: tap a day to pick it. Dots show how busy each day is. */
export function MonthGrid({
  grid,
  month,
  selected,
  today,
  counts,
  tz,
  weekStart,
  onSelect,
}: {
  grid: Date[][];
  /** 1-12, the month being shown (other days are dimmed). */
  month: number;
  selected: string;
  today: string;
  counts: Map<string, number>;
  tz: string;
  weekStart: number;
  onSelect: (day: Date) => void;
}) {
  const c = useColors();
  return (
    <View>
      <View style={{ flexDirection: "row", marginBottom: 4 }}>
        {Array.from({ length: 7 }, (_, i) => (
          <Text key={i} tone="muted" size={12} weight="semibold" style={{ flex: 1, textAlign: "center" }}>
            {LETTERS[(weekStart + i) % 7]}
          </Text>
        ))}
      </View>
      {grid.map((week, r) => (
        <View key={r} style={{ flexDirection: "row" }}>
          {week.map((d) => {
            const k = dateKey(d, tz);
            const w = toWall(d, tz);
            const inMonth = w.month === month;
            const isSel = k === selected;
            const isToday = k === today;
            const n = counts.get(k) ?? 0;
            return (
              <Pressable
                key={k}
                accessibilityRole="button"
                accessibilityState={{ selected: isSel }}
                accessibilityLabel={`${formatDate(d, tz, { weekday: "long", month: "long", day: "numeric" })}${n ? `, ${n} items` : ""}`}
                onPress={() => {
                  tap();
                  onSelect(d);
                }}
                style={{ flex: 1, alignItems: "center", paddingVertical: 4 }}
              >
                <View
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 17,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: isSel ? (isToday ? c.today : c.accent) : "transparent",
                  }}
                >
                  <Text
                    size={16}
                    weight={isToday || isSel ? "bold" : "regular"}
                    style={{
                      color: isSel ? c.onAccent : isToday ? c.today : inMonth ? c.ink : c.inkMuted,
                      opacity: inMonth || isSel ? 1 : 0.5,
                      fontVariant: ["tabular-nums"],
                    }}
                  >
                    {w.day}
                  </Text>
                </View>
                <View style={{ flexDirection: "row", gap: 2, height: 5, marginTop: 1 }}>
                  {Array.from({ length: Math.min(n, 3) }, (_, i) => (
                    <View key={i} style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: inMonth ? c.accent : c.lineStrong }} />
                  ))}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}
