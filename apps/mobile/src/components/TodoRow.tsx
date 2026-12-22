/**
 * One to-do. Like the website, the row itself is the progress bar: it fills
 * left to right in the urgency color. Tap to edit, tick to finish, press and
 * hold for quick actions (progress, urgency, delete).
 */
import {
  URGENCY_LEVELS,
  clampProgress,
  formatDate,
  formatTime,
  occurrenceOnDay,
  progressAt,
  shownProgress,
  upcomingOccurrence,
  urgencyInfo,
  type ItemWithLinks,
  type Occurrence,
  type TodoNode,
  type UrgencyLevel,
} from "@ourly/core";
import { deleteItem, keys, scheduleItem, setCachedOccurrenceDone, setCompleted, setProgress, setUrgency, useClient, useTaskOverrides, useTodos } from "@ourly/data";
import { useEffect, useMemo, useRef, useState } from "react";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useQueryClient } from "@tanstack/react-query";
import { SymbolView } from "expo-symbols";
import { ActionSheetIOS, Alert, Pressable, View } from "react-native";
import type { AppData } from "@/lib/appData";
import { openEditor } from "@/lib/editor";
import { success, tap } from "@/lib/haptics";
import { useColors } from "@/lib/theme";
import { Checkbox, Divider, Text } from "./ui";

/**
 * Change a cached to-do right away, then save and refetch.
 * A repeating to-do shows (and ticks off) one occurrence: today's on "today"
 * lists, otherwise the next one coming up, same as the website.
 */
export function useTodoActions(tz: string, which: "today" | "next") {
  const sb = useClient();
  const qc = useQueryClient();
  const { data: tasks } = useTodos(3);
  const overrides = useTaskOverrides();
  const occurrences = useMemo(() => {
    const map = new Map<string, Occurrence | null>();
    const now = new Date();
    for (const t of tasks ?? []) {
      if (!t.rrule || t.parent_id) continue;
      map.set(t.id, which === "today" ? occurrenceOnDay(t, overrides, now, tz) : upcomingOccurrence(t, overrides, now, tz));
    }
    return map;
  }, [tasks, overrides, which, tz]);

  async function optimistic(id: string, patch: Partial<ItemWithLinks>, save: () => Promise<unknown>) {
    await qc.cancelQueries({ queryKey: keys.tasks });
    qc.setQueryData<ItemWithLinks[]>(keys.tasks, (old) => old?.map((t) => (t.id === id ? { ...t, ...patch } : t)));
    try {
      await save();
    } catch (e) {
      Alert.alert("Couldn't save", e instanceof Error ? e.message : String(e));
    } finally {
      void qc.invalidateQueries({ queryKey: keys.items });
    }
  }

  return {
    occurrence(item: ItemWithLinks): Occurrence | null {
      return occurrences.get(item.id) ?? null;
    },
    toggle(item: ItemWithLinks, occ?: Occurrence | null) {
      if (occ) {
        const done = !occ.completedAt;
        if (done) success();
        else tap();
        void optimistic(item.id, {}, async () => {
          await setCachedOccurrenceDone(qc, item.id, occ.originalStart, done);
          await setCompleted(sb, item, done, occ.originalStart);
        });
        return;
      }
      const done = !item.completed_at;
      if (done) success();
      else tap();
      void optimistic(item.id, { completed_at: done ? new Date().toISOString() : null }, () => setCompleted(sb, item, done));
    },
    progress(item: ItemWithLinks, value: number) {
      tap();
      void optimistic(item.id, { progress: value }, () => setProgress(sb, item.id, value));
    },
    urgency(item: ItemWithLinks, level: UrgencyLevel) {
      tap();
      void optimistic(item.id, { urgency: level }, () => setUrgency(sb, item.id, level));
    },
    /** Opens the editor on "Time block" so a time can be picked. */
    schedule(item: ItemWithLinks) {
      openEditor({ mode: "edit", item, focusSchedule: true });
    },
    unschedule(item: ItemWithLinks) {
      tap();
      void optimistic(item.id, { start_at: null, end_at: null, rrule: null }, () => scheduleItem(sb, item.id, null, null));
    },
    remove(item: ItemWithLinks) {
      Alert.alert(`Delete "${item.title}"?`, item.rrule ? "This deletes every repeat." : undefined, [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            qc.setQueryData<ItemWithLinks[]>(keys.tasks, (old) => old?.filter((t) => t.id !== item.id));
            try {
              await deleteItem(sb, item.id);
            } catch (e) {
              Alert.alert("Couldn't delete", e instanceof Error ? e.message : String(e));
            }
            void qc.invalidateQueries({ queryKey: keys.items });
          },
        },
      ]);
    },
  };
}

export type TodoActions = ReturnType<typeof useTodoActions>;

function describeWhen(item: ItemWithLinks, startAt: Date | null, dueAt: Date | null, tz: string): string | null {
  const day = (d: Date) => formatDate(d, tz, { weekday: "short", month: "short", day: "numeric" });
  if (startAt) return `${day(startAt)}${item.all_day ? "" : ` ${formatTime(startAt, tz)}`}`;
  if (dueAt) return `Due ${day(dueAt)}${item.all_day ? "" : ` ${formatTime(dueAt, tz)}`}`;
  return null;
}

function showMenu(item: ItemWithLinks, actions: TodoActions) {
  const done = !!item.completed_at;
  const opts: { label: string; run: () => void; destructive?: boolean }[] = [
    { label: "Edit", run: () => openEditor({ mode: "edit", item }) },
    ...(done || item.parent_id
      ? []
      : item.start_at
        ? [{ label: "Unschedule", run: () => actions.unschedule(item) }]
        : [{ label: "Schedule…", run: () => actions.schedule(item) }]),
    {
      label: "Move to urgency…",
      run: () => {
        const labels = [...URGENCY_LEVELS.map((u) => `${u.level === (item.urgency ?? 3) ? "✓ " : ""}${u.label}`), "Cancel"];
        ActionSheetIOS.showActionSheetWithOptions(
          {
            title: "Urgency",
            options: labels,
            cancelButtonIndex: labels.length - 1,
          },
          (j) => {
            const u = URGENCY_LEVELS[j];
            if (u) actions.urgency(item, u.level);
          },
        );
      },
    },
    ...[0, 25, 50, 75].map((p) => ({
      label: `Progress ${p}%`,
      run: () => actions.progress(item, p),
    })),
    { label: "Delete", run: () => actions.remove(item), destructive: true },
  ];
  const labels = [...opts.map((o) => o.label), "Cancel"];
  ActionSheetIOS.showActionSheetWithOptions(
    {
      title: item.title,
      options: labels,
      destructiveButtonIndex: opts.findIndex((o) => o.destructive),
      cancelButtonIndex: labels.length - 1,
    },
    (i) => opts[i]?.run(),
  );
}

/**
 * The strip along the bottom of a row: drag sideways to set progress in 5% notches,
 * or tap to jump to a spot. Vertical swipes still scroll the list.
 */
function ProgressStrip({ item, value, color, onChange }: { item: ItemWithLinks; value: number; color: string; onChange: (v: number) => void }) {
  const c = useColors();
  const [width, setWidth] = useState(1);
  const [drag, setDrag] = useState<number | null>(null);
  const from = useRef(value);
  const shown = drag ?? value;
  // Keep the dragged value on screen until the list catches up.
  useEffect(() => {
    if (drag !== null && drag === value) setDrag(null);
  }, [value, drag]);
  const last = useRef(value);
  const pan = Gesture.Pan()
    .activeOffsetX([-6, 6])
    .failOffsetY([-12, 12])
    .runOnJS(true)
    .onStart(() => {
      from.current = value;
      last.current = value;
      setDrag(value);
    })
    .onUpdate((e) => {
      const v = clampProgress(from.current + (e.translationX / width) * 100);
      if (v !== last.current) {
        last.current = v;
        tap();
      }
      setDrag(v);
    })
    .onEnd((e) => {
      const v = clampProgress(from.current + (e.translationX / width) * 100);
      if (v === value) setDrag(null);
      else onChange(v);
    });
  const press = Gesture.Tap()
    .runOnJS(true)
    .onEnd((e, ok) => {
      if (!ok) return;
      const v = progressAt(e.x, width);
      if (v !== value) {
        setDrag(v);
        onChange(v);
      }
    });
  return (
    <GestureDetector gesture={Gesture.Exclusive(pan, press)}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={`Progress for ${item.title}`}
        accessibilityValue={{ min: 0, max: 100, now: shown, text: `${shown}%` }}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === "increment") onChange(clampProgress(value + 10));
          if (e.nativeEvent.actionName === "decrement") onChange(clampProgress(value - 10));
        }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width || 1)}
        style={{
          height: 18,
          marginTop: -6,
          justifyContent: "center",
          paddingHorizontal: 0,
        }}
      >
        <View
          style={{
            height: 5,
            borderRadius: 3,
            backgroundColor: c.line,
            marginHorizontal: 14,
          }}
        >
          <View
            style={{
              width: `${shown}%`,
              height: 5,
              borderRadius: 3,
              backgroundColor: color,
            }}
          />
          <View
            style={{
              position: "absolute",
              left: `${shown}%`,
              top: -5,
              width: 15,
              height: 15,
              marginLeft: -7,
              borderRadius: 8,
              backgroundColor: color,
              borderWidth: 2,
              borderColor: c.surface,
              opacity: drag !== null ? 1 : 0.85,
              transform: [{ scale: drag !== null ? 1.2 : 1 }],
            }}
          />
        </View>
      </View>
    </GestureDetector>
  );
}

export function TodoRow({
  node,
  app,
  actions,
  depth = 0,
  last,
}: {
  node: TodoNode<ItemWithLinks>;
  app: AppData;
  actions: TodoActions;
  depth?: number;
  last?: boolean;
}) {
  const c = useColors();
  const { item } = node;
  const occ = depth === 0 ? actions.occurrence(item) : null;
  const done = occ ? !!occ.completedAt : !!item.completed_at;
  const fill = urgencyInfo(item.urgency).color;
  const progress = done ? 100 : shownProgress({ ...item, completed_at: null });
  const [dragged, setDragged] = useState<number | null>(null);
  useEffect(() => setDragged(null), [item.progress]);
  const fillWidth = dragged ?? progress;
  const { color: typeColor, type, unknown } = app.colorFor(item.type_id);
  const startAt = occ ? (occ.kind === "block" ? occ.start : null) : item.start_at ? new Date(item.start_at) : null;
  const dueAt = occ ? (occ.kind === "due" ? occ.start : null) : item.due_at ? new Date(item.due_at) : null;
  const when = describeWhen(item, startAt, dueAt, app.tz);
  const overdue = !done && !!dueAt && dueAt.getTime() < Date.now();
  const shared = item.calendar_ids.some((id) => app.familyCalendarIds.has(id));
  const assignees = item.assignee_ids.map((id) => app.people.get(id)).filter((p) => !!p);
  const subDone = node.children.filter((ch) => ch.item.completed_at).length;

  return (
    <>
      <View style={{ backgroundColor: c.surface }}>
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            bottom: 0,
            width: `${fillWidth}%`,
            backgroundColor: fill,
            opacity: done ? 0.08 : 0.16,
          }}
        />
        <Pressable
          onPress={() => openEditor({ mode: "edit", item, occurrence: occ ?? undefined })}
          onLongPress={() => {
            tap();
            showMenu(item, actions);
          }}
          accessibilityHint="Opens the to-do. Press and hold to schedule, change urgency or delete."
          style={({ pressed }) => ({
            backgroundColor: pressed ? "rgba(0,0,0,0.04)" : "transparent",
          })}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              paddingVertical: 12,
              paddingRight: 14,
              paddingLeft: 14 + depth * 26,
            }}
          >
            <Checkbox checked={done} color={fill} onPress={() => actions.toggle(item, occ)} label={`Done: ${item.title}`} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text
                numberOfLines={2}
                weight={done ? "regular" : "medium"}
                tone={done ? "muted" : "ink"}
                style={done ? { textDecorationLine: "line-through" } : undefined}
              >
                {occ?.title ?? item.title}
              </Text>
              {(type || when || item.rrule || shared || node.children.length > 0) && (
                <View
                  style={{
                    flexDirection: "row",
                    flexWrap: "wrap",
                    alignItems: "center",
                    columnGap: 10,
                    rowGap: 2,
                    marginTop: 2,
                  }}
                >
                  {type && (
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 4,
                      }}
                    >
                      <View
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: 4,
                          backgroundColor: typeColor,
                        }}
                      />
                      <Text tone="muted" size={12}>
                        {unknown ? "⚠ " : ""}
                        {type.name}
                      </Text>
                    </View>
                  )}
                  {when && (
                    <Text size={12} tone={overdue ? "danger" : "muted"} weight={overdue ? "semibold" : "regular"}>
                      {when}
                    </Text>
                  )}
                  {item.rrule && <SymbolView name="repeat" size={12} tintColor={c.inkMuted} />}
                  {shared && <SymbolView name="person.2.fill" size={12} tintColor={c.inkMuted} />}
                  {node.children.length > 0 && (
                    <Text tone="muted" size={12}>
                      {subDone}/{node.children.length} subtasks
                    </Text>
                  )}
                </View>
              )}
            </View>
            {fillWidth > 0 && fillWidth < 100 && (
              <Text size={12} weight="bold" style={{ color: fill, fontVariant: ["tabular-nums"] }}>
                {fillWidth}%
              </Text>
            )}
            {assignees.length > 0 && (
              <View style={{ flexDirection: "row" }}>
                {assignees.map((p, i) => (
                  <View
                    key={p.id}
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 11,
                      backgroundColor: p.avatar_color,
                      alignItems: "center",
                      justifyContent: "center",
                      marginLeft: i ? -6 : 0,
                      borderWidth: 1.5,
                      borderColor: c.surface,
                    }}
                  >
                    <Text size={10} weight="bold" style={{ color: "#fff" }}>
                      {p.display_name.slice(0, 1).toUpperCase()}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        </Pressable>
        {!done && (
          <ProgressStrip
            item={item}
            value={progress}
            color={fill}
            onChange={(v) => {
              setDragged(v);
              actions.progress(item, v);
            }}
          />
        )}
      </View>
      {node.children.map((ch) => (
        <View key={ch.item.id}>
          <Divider inset={14 + (depth + 1) * 26} />
          <TodoRow node={ch} app={app} actions={actions} depth={depth + 1} />
        </View>
      ))}
      {!last && depth === 0 ? <Divider /> : null}
    </>
  );
}
