/**
 * The Planner, same as the website: calendar (day, week or month) and the to-do
 * list on one tab. Phones show one at a time, so a switch at the top flips between them.
 */
import {
  daysFrom,
  formatDate,
  formatTime,
  isOnShownCalendars,
  localTimeZone,
  monthGrid,
  startOfDay,
  startOfWeek,
  stepAnchor,
  viewRange,
  type CalendarView,
  type ItemWithLinks,
  type Occurrence,
} from "@ourly/core";
import { editSeries, keys, setCompleted, updateItem, updateMyProfile, useClient, useOccurrences } from "@ourly/data";
import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { SafeAreaView } from "react-native-safe-area-context";
import { MonthView } from "@/components/planner/MonthView";
import { SearchSheet } from "@/components/planner/SearchSheet";
import { TimeGrid } from "@/components/planner/TimeGrid";
import { TodoPanel } from "@/components/planner/TodoPanel";
import { Button, IconButton, Segmented, Text } from "@/components/ui";
import { useAppData, type AppData } from "@/lib/appData";
import { openEditor } from "@/lib/editor";
import { success, tap } from "@/lib/haptics";
import { usePref } from "@/lib/prefs";
import { fonts, useColors } from "@/lib/theme";

export default function Planner() {
  const app = useAppData();
  const sb = useClient();
  const qc = useQueryClient();
  const c = useColors();
  const { tz, weekStart } = app;
  const [pane, setPane] = usePref<"calendar" | "todos">("plannerPane", "calendar");
  const [view, setView] = usePref<CalendarView>("calendarView", "day");
  const [anchorMs, setAnchorMs] = useState(() => Date.now());
  const anchor = useMemo(() => new Date(anchorMs), [anchorMs]);
  const setAnchor = (d: Date) => setAnchorMs(d.getTime());
  const [hiddenList, setHiddenList] = usePref<string[]>("hiddenCalendars", []);
  const hidden = useMemo(() => new Set(hiddenList), [hiddenList]);
  const [searching, setSearching] = useState(false);

  const toggleCalendar = (id: string) => {
    tap();
    setHiddenList(hidden.has(id) ? hiddenList.filter((x) => x !== id) : [...hiddenList, id]);
  };

  const range = useMemo(() => viewRange(view, anchor, weekStart, tz), [view, anchor, weekStart, tz]);
  const { occurrences, isLoading } = useOccurrences(range);
  const visible = useMemo(
    () => occurrences.filter((o) => !o.item.parent_id && isOnShownCalendars(o.item.calendar_ids, hidden, app.personalCalendar?.id)),
    [occurrences, hidden, app.personalCalendar],
  );
  const showTask = useCallback(
    (item: ItemWithLinks) => isOnShownCalendars(item.calendar_ids, hidden, app.personalCalendar?.id),
    [hidden, app.personalCalendar],
  );
  const unknownTypes = useMemo(() => {
    const names = new Set<string>();
    for (const o of visible) {
      const t = app.colorFor(o.item.type_id);
      if (t.unknown) names.add(t.type?.name ?? "an unknown type");
    }
    return [...names];
  }, [visible, app]);

  const title = useMemo(() => {
    if (view === "month") return formatDate(anchor, tz, { month: "long", year: "numeric" });
    if (view === "day") return formatDate(anchor, tz, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
    const start = startOfWeek(anchor, weekStart, tz);
    const end = daysFrom(start, 7, tz)[6]!;
    const sameMonth = formatDate(start, tz, { month: "short" }) === formatDate(end, tz, { month: "short" });
    const left = formatDate(start, tz, { month: "short", day: "numeric" });
    const right = sameMonth ? formatDate(end, tz, { day: "numeric" }) : formatDate(end, tz, { month: "short", day: "numeric" });
    return `${left} – ${right}, ${formatDate(end, tz, { year: "numeric" })}`;
  }, [view, anchor, tz, weekStart]);

  const toggleDone = async (occ: Occurrence) => {
    if (!occ.completedAt) success();
    else tap();
    try {
      await setCompleted(sb, occ.item, !occ.completedAt, occ.recurring ? occ.originalStart : undefined);
    } catch (e) {
      Alert.alert(occ.completedAt ? "Couldn't un-check it" : "Couldn't check it off", e instanceof Error ? e.message : String(e));
    } finally {
      await qc.invalidateQueries({ queryKey: keys.items });
    }
  };
  // A one-off item just moves; a repeating one moves only that occurrence.
  const move = async (occ: Occurrence, start: Date, end: Date) => {
    try {
      const times = { start_at: start.toISOString(), end_at: end.toISOString() };
      if (occ.recurring) await editSeries(sb, { item: occ.item, originalStart: occ.originalStart, mode: "this", changes: times });
      else await updateItem(sb, occ.item.id, times);
      success();
    } catch (e) {
      Alert.alert("Couldn't move it", e instanceof Error ? e.message : String(e));
      throw e;
    } finally {
      await qc.invalidateQueries({ queryKey: keys.items });
    }
  };

  const step = (dir: 1 | -1) => {
    tap();
    setAnchor(stepAnchor(view, anchor, dir, tz));
  };
  const swipe = Gesture.Pan()
    .activeOffsetX([-30, 30])
    .failOffsetY([-15, 15])
    .runOnJS(true)
    .onEnd((e) => {
      if (Math.abs(e.translationX) > 60) step(e.translationX < 0 ? 1 : -1);
    });

  const days = view === "week" ? daysFrom(startOfWeek(anchor, weekStart, tz), 7, tz) : view === "day" ? daysFrom(startOfDay(anchor, tz), 1, tz) : [];

  const pickResult = (item: ItemWithLinks) => {
    setSearching(false);
    const at = item.start_at ?? item.due_at;
    if (at) setAnchor(new Date(at));
    if (at) setPane("calendar");
    setTimeout(() => openEditor({ mode: "edit", item }), 350);
  };

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: c.bg }}>
      {/* Header */}
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingTop: 4, gap: 4 }}>
        <Text weight="display" size={28} style={{ flex: 1, letterSpacing: -0.5 }} accessibilityRole="header">
          Planner
        </Text>
        <IconButton icon="magnifyingglass" label="Search" onPress={() => setSearching(true)} />
        <IconButton
          icon="plus.circle.fill"
          size={28}
          label="New item"
          onPress={() => openEditor(pane === "todos" ? { mode: "create", isTask: true, when: "none" } : { mode: "create" })}
        />
      </View>
      <View style={{ paddingHorizontal: 16, paddingVertical: 8 }}>
        <Segmented
          value={pane}
          onChange={(v) => {
            tap();
            setPane(v);
          }}
          options={[
            { value: "calendar", label: "Calendar" },
            { value: "todos", label: "To-dos" },
          ]}
        />
      </View>

      {pane === "todos" ? (
        <TodoPanel app={app} show={showTask} />
      ) : (
        <>
          {/* Toolbar: Today, back/forward, title, view switch */}
          <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 12, gap: 2 }}>
            <Button kind="secondary" title="Today" onPress={() => setAnchor(new Date())} style={{ paddingVertical: 6, paddingHorizontal: 10 }} />
            <IconButton icon="chevron.left" label="Previous" onPress={() => step(-1)} />
            <IconButton icon="chevron.right" label="Next" onPress={() => step(1)} />
            <Text weight="semibold" size={15} numberOfLines={1} style={{ flex: 1 }} accessibilityLiveRegion="polite">
              {title}
            </Text>
            {isLoading && (
              <Text tone="muted" size={12}>
                Loading…
              </Text>
            )}
          </View>
          <View style={{ paddingHorizontal: 16, paddingVertical: 6 }}>
            <Segmented
              value={view}
              onChange={(v) => {
                tap();
                setView(v);
              }}
              options={[
                { value: "day", label: "Day" },
                { value: "week", label: "Week" },
                { value: "month", label: "Month" },
              ]}
            />
          </View>

          {app.calendars.length > 1 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 6, gap: 6, alignItems: "center" }}>
              <Text tone="muted" size={12}>
                Show:
              </Text>
              {app.calendars.map((cal) => {
                const on = !hidden.has(cal.id);
                return (
                  <Pressable
                    key={cal.id}
                    accessibilityRole="switch"
                    accessibilityState={{ checked: on }}
                    onPress={() => toggleCalendar(cal.id)}
                    style={{
                      borderRadius: 999,
                      borderWidth: 1,
                      paddingHorizontal: 10,
                      paddingVertical: 4,
                      borderColor: on ? c.accent : c.lineStrong,
                      backgroundColor: on ? c.accentSoft : "transparent",
                    }}
                  >
                    <Text size={12} style={{ color: on ? c.accent : c.inkMuted, fontFamily: fonts.medium }}>
                      {cal.kind === "family" ? "👪 " : ""}
                      {cal.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          <TimeZoneNotice app={app} />

          {unknownTypes.length > 0 && (
            <Pressable
              onPress={() => router.push("/settings")}
              style={{ backgroundColor: "#fffbeb", borderColor: "#fde68a", borderTopWidth: 1, borderBottomWidth: 1, paddingHorizontal: 16, paddingVertical: 6 }}
            >
              <Text size={12} style={{ color: "#78350f" }}>
                ⚠ Some items use event types you don't have ({unknownTypes.join(", ")}), so they show grey. <Text size={12} weight="semibold" style={{ color: "#78350f", textDecorationLine: "underline" }}>Pick colors</Text>
              </Text>
            </Pressable>
          )}

          <View style={{ flex: 1, borderTopWidth: 1, borderColor: c.line }}>
            {view === "month" ? (
              <GestureDetector gesture={swipe}>
                <View style={{ flex: 1, paddingBottom: 84 }}>
                  <MonthView
                    grid={monthGrid(anchor, weekStart, tz)}
                    anchor={anchor}
                    occurrences={visible}
                    app={app}
                    onPickDay={(d) => {
                      tap();
                      setAnchor(d);
                      setView("day");
                    }}
                  />
                </View>
              </GestureDetector>
            ) : (
              <TimeGrid
                key={`${view}-${days[0]?.getTime()}`}
                days={days}
                occurrences={visible}
                app={app}
                detailed={view === "day"}
                onCreate={(start, end, allDay) => openEditor({ mode: "create", start, end, allDay })}
                onOpen={(occ) => openEditor({ mode: "edit", item: occ.item, occurrence: occ })}
                onToggleDone={toggleDone}
                onMove={move}
              />
            )}
          </View>
        </>
      )}
      <SearchSheet app={app} visible={searching} onPick={pickResult} onClose={() => setSearching(false)} />
    </SafeAreaView>
  );
}

/** Offers to switch the profile's time zone when this phone is somewhere else (same as the website). */
function TimeZoneNotice({ app }: { app: AppData }) {
  const sb = useClient();
  const qc = useQueryClient();
  const [dismissed, setDismissed] = usePref<string>("tzDismissed", "");
  const device = localTimeZone();
  const me = app.me;
  if (!me || dismissed === device || device === me.time_zone) return null;
  const now = new Date();
  if (formatTime(now, device) === formatTime(now, me.time_zone)) return null;
  const city = (z: string) => z.split("/").pop()!.replace(/_/g, " ");
  return (
    <View style={{ backgroundColor: "#f0f9ff", borderColor: "#bae6fd", borderTopWidth: 1, paddingHorizontal: 16, paddingVertical: 6, gap: 4 }}>
      <Text size={12} style={{ color: "#0c4a6e" }}>
        Ourly shows {city(me.time_zone)} time ({formatTime(now, me.time_zone)}), but this phone is on {city(device)} time ({formatTime(now, device)}).
      </Text>
      <View style={{ flexDirection: "row", gap: 16 }}>
        <Pressable
          onPress={async () => {
            try {
              await updateMyProfile(sb, me.id, { time_zone: device });
              await qc.invalidateQueries({ queryKey: keys.profile });
            } catch (e) {
              Alert.alert("Couldn't change your time zone", e instanceof Error ? e.message : String(e));
            }
          }}
        >
          <Text size={12} weight="semibold" style={{ color: "#0c4a6e", textDecorationLine: "underline" }}>
            Use {city(device)} time
          </Text>
        </Pressable>
        <Pressable onPress={() => setDismissed(device)}>
          <Text size={12} style={{ color: "#0369a1" }}>
            Keep
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
