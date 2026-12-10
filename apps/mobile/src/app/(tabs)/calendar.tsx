import {
  agendaForDay,
  atMinutes,
  countByDay,
  dateKey,
  formatDate,
  monthGrid,
  startOfDay,
  stepAnchor,
  toWall,
  viewRange,
} from "@ourly/core";
import { useOccurrences } from "@ourly/data";
import { useMemo, useState } from "react";
import { View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { AgendaRow } from "@/components/AgendaRow";
import { MonthGrid } from "@/components/MonthGrid";
import { Screen } from "@/components/Screen";
import { Button, Card, Divider, Empty, ErrorNote, IconButton, SectionLabel, Text } from "@/components/ui";
import { useAppData } from "@/lib/appData";
import { openEditor } from "@/lib/editor";
import { tap } from "@/lib/haptics";
import { useNow } from "@/lib/useNow";

export default function CalendarScreen() {
  const app = useAppData();
  const { tz, weekStart } = app;
  const now = useNow();
  const [selectedMs, setSelectedMs] = useState<number | null>(null);
  const selected = selectedMs === null ? startOfDay(now, tz) : new Date(selectedMs);
  const selMs = selected.getTime();
  const [pulled, setPulled] = useState(false);

  const { grid, range, month } = useMemo(() => {
    const d = new Date(selMs);
    return { grid: monthGrid(d, weekStart, tz), range: viewRange("month", d, weekStart, tz), month: toWall(d, tz).month };
  }, [selMs, weekStart, tz]);
  const occ = useOccurrences(range);
  const counts = useMemo(() => countByDay(occ.occurrences, tz), [occ.occurrences, tz]);
  const agenda = agendaForDay(occ.occurrences, selected, tz);

  const pick = (d: Date) => setSelectedMs(startOfDay(d, tz).getTime());
  const step = (dir: 1 | -1) => {
    tap();
    pick(stepAnchor("month", selected, dir, tz));
  };
  const swipe = Gesture.Pan()
    .activeOffsetX([-30, 30])
    .failOffsetY([-15, 15])
    .runOnJS(true)
    .onEnd((e) => {
      if (Math.abs(e.translationX) > 60) step(e.translationX < 0 ? 1 : -1);
    });

  const isToday = dateKey(selected, tz) === dateKey(now, tz);
  // New events start at 9 AM on the picked day (or the next half hour today).
  const newStart = isToday ? undefined : atMinutes(selected, 9 * 60, tz);

  return (
    <Screen
      title={formatDate(selected, tz, { month: "long", year: "numeric" })}
      action={{ icon: "plus", label: "New event", onPress: () => openEditor({ mode: "create", start: newStart }) }}
      onRefresh={async () => {
        setPulled(true);
        await occ.refetch();
        setPulled(false);
      }}
      refreshing={pulled && occ.isFetching}
    >
      <Card style={{ padding: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
          <IconButton icon="chevron.left" label="Previous month" onPress={() => step(-1)} />
          {!isToday ? <Button kind="plain" title="Today" onPress={() => pick(now)} style={{ paddingVertical: 4 }} /> : <View />}
          <IconButton icon="chevron.right" label="Next month" onPress={() => step(1)} />
        </View>
        <GestureDetector gesture={swipe}>
          <View>
            <MonthGrid
              grid={grid}
              month={month}
              selected={dateKey(selected, tz)}
              today={dateKey(now, tz)}
              counts={counts}
              tz={tz}
              weekStart={weekStart}
              onSelect={pick}
            />
          </View>
        </GestureDetector>
      </Card>

      <ErrorNote error={occ.error} />
      <View>
        <SectionLabel>{formatDate(selected, tz, { weekday: "long", month: "long", day: "numeric" })}</SectionLabel>
        <Card>
          {agenda.length === 0 ? (
            <Empty icon="calendar.badge.plus" title={occ.isLoading ? "Loading…" : "Free day"} body={occ.isLoading ? undefined : "Tap + to add something."} />
          ) : (
            agenda.map((o, i) => (
              <View key={o.key}>
                {i > 0 && <Divider />}
                <AgendaRow occ={o} app={app} day={selected} />
              </View>
            ))
          )}
        </Card>
        {agenda.length > 0 && (
          <Text tone="muted" size={12} style={{ marginTop: 8, textAlign: "center" }}>
            {agenda.length} {agenda.length === 1 ? "item" : "items"}
          </Text>
        )}
      </View>
    </Screen>
  );
}
