/** Month overview, like the website on a phone: colored bars per item. Tap a day to open it in the day view. */
import { dateKey, formatDate, toWall, type Occurrence } from "@ourly/core";
import { useMemo } from "react";
import { Pressable, View } from "react-native";
import type { AppData } from "@/lib/appData";
import { useColors } from "@/lib/theme";
import { Text } from "../ui";

const DAY_MS = 864e5;

export function MonthView({
  grid,
  anchor,
  occurrences,
  app,
  onPickDay,
}: {
  grid: Date[][];
  anchor: Date;
  occurrences: Occurrence[];
  app: AppData;
  onPickDay: (d: Date) => void;
}) {
  const c = useColors();
  const { tz } = app;
  const month = toWall(anchor, tz).month;
  const todayKey = dateKey(new Date(), tz);

  const byDay = useMemo(() => {
    const map = new Map<string, Occurrence[]>();
    for (const row of grid) {
      for (const d of row) {
        const end = d.getTime() + DAY_MS;
        map.set(
          dateKey(d, tz),
          occurrences.filter((o) =>
            o.kind === "due" || o.start.getTime() === o.end.getTime()
              ? o.start.getTime() >= d.getTime() && o.start.getTime() < end
              : o.start.getTime() < end && o.end.getTime() > d.getTime(),
          ),
        );
      }
    }
    return map;
  }, [grid, occurrences, tz]);

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <View style={{ flexDirection: "row", borderBottomWidth: 1, borderColor: c.line }}>
        {grid[0]!.map((d) => (
          <Text key={d.toISOString()} size={11} weight="medium" tone="muted" style={{ flex: 1, textAlign: "center", paddingVertical: 6, textTransform: "uppercase" }}>
            {formatDate(d, tz, { weekday: "short" })}
          </Text>
        ))}
      </View>
      <View style={{ flex: 1 }}>
        {grid.map((row, r) => (
          <View key={r} style={{ flex: 1, flexDirection: "row" }}>
            {row.map((d) => {
              const key = dateKey(d, tz);
              const list = byDay.get(key) ?? [];
              const inMonth = toWall(d, tz).month === month;
              const isToday = key === todayKey;
              return (
                <Pressable
                  key={key}
                  onPress={() => onPickDay(d)}
                  accessibilityLabel={
                    formatDate(d, tz, { weekday: "long", month: "long", day: "numeric" }) +
                    (list.length ? `, ${list.length} item${list.length === 1 ? "" : "s"}` : "")
                  }
                  style={({ pressed }) => ({
                    flex: 1,
                    borderRightWidth: 1,
                    borderBottomWidth: 1,
                    borderColor: c.line,
                    padding: 3,
                    gap: 3,
                    overflow: "hidden",
                    backgroundColor: pressed ? c.surfaceMuted : inMonth ? "transparent" : c.bg,
                  })}
                >
                  <View style={{ alignItems: "flex-end" }}>
                    <View
                      style={{
                        minWidth: 24,
                        height: 24,
                        borderRadius: 12,
                        paddingHorizontal: 3,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: isToday ? c.today : "transparent",
                      }}
                    >
                      <Text size={12} weight="semibold" style={{ color: isToday ? "#fff" : inMonth ? c.ink : c.inkMuted }}>
                        {formatDate(d, tz, { day: "numeric" })}
                      </Text>
                    </View>
                  </View>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 2 }}>
                    {list.slice(0, 6).map((o) => (
                      <View key={o.key} style={{ height: 6, width: 12, borderRadius: 3, backgroundColor: app.colorFor(o.item.type_id).color }} />
                    ))}
                  </View>
                  {list.length > 6 && (
                    <Text size={10} tone="muted">
                      +{list.length - 6}
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}
