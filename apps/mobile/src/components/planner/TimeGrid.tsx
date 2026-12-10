/**
 * Day and week views, like the website: hours down the side, one column per day.
 * Tap an empty slot to add an item there, tap a day header for an all-day item.
 * Press and hold a block, then drag it to move it (across days in week view);
 * press and hold its bottom edge to change its length. Moves snap to 15 minutes.
 */
import {
  atMinutes,
  dateKey,
  formatDate,
  formatTime,
  layoutColumns,
  minutesIntoDay,
  snapMinutes,
  type Occurrence,
} from "@ourly/core";
import { HOUR_HEIGHT } from "@ourly/theme";
import { SymbolView } from "expo-symbols";
import { useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { Pressable, View } from "react-native";
import { Gesture, GestureDetector, ScrollView } from "react-native-gesture-handler";
import type { AppData } from "@/lib/appData";
import { mix } from "@/lib/colors";
import { tap } from "@/lib/haptics";
import { fonts, useColors } from "@/lib/theme";
import { useNow } from "@/lib/useNow";
import { AvatarStack } from "../Avatar";
import { Checkbox, Text } from "../ui";

const DAY_MS = 864e5;
const GUTTER = 44;
const H = HOUR_HEIGHT * 1.15; // a little taller than the website for fingers

interface Props {
  days: Date[];
  occurrences: Occurrence[];
  app: AppData;
  detailed?: boolean;
  onCreate: (start: Date, end: Date, allDay: boolean) => void;
  onOpen: (occ: Occurrence) => void;
  onToggleDone: (occ: Occurrence) => void;
  onMove?: (occ: Occurrence, start: Date, end: Date) => Promise<unknown>;
}

interface Drag {
  key: string;
  occ: Occurrence;
  mode: "move" | "resize";
  fromDay: number;
  fromStart: number;
  fromEnd: number;
  day: number;
  start: number;
  end: number;
}

interface Spot {
  day: number;
  start: number;
  end: number;
}

export function TimeGrid({ days, occurrences, app, detailed, onCreate, onOpen, onToggleDone, onMove }: Props) {
  const c = useColors();
  const { tz } = app;
  const now = useNow();
  const todayKey = dateKey(now, tz);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const [width, setWidth] = useState(0);
  const colW = width > 0 ? (width - GUTTER) / days.length : 0;

  // Open at 7 AM, or a little before now when today is showing.
  const scrolled = useRef(false);
  useEffect(() => {
    if (scrolled.current || !width) return;
    scrolled.current = true;
    const showsToday = days.some((d) => dateKey(d, tz) === todayKey);
    const hour = showsToday ? Math.max(7, minutesIntoDay(new Date(), tz) / 60 - 1.5) : 7;
    setTimeout(() => scrollRef.current?.scrollTo({ y: Math.min(hour, 16) * H - 8, animated: false }), 0);
  }, [width, days, tz, todayKey]);

  const dayEnds = useMemo(() => days.map((d, i) => days[i + 1] ?? new Date(d.getTime() + DAY_MS)), [days]);

  const { strip, timed } = useMemo(() => {
    const strip: Occurrence[][] = days.map(() => []);
    const timed: { occ: Occurrence; start: number; end: number; clipped: boolean }[][] = days.map(() => []);
    for (const occ of occurrences) {
      days.forEach((day, i) => {
        const end = dayEnds[i]!.getTime();
        const s = occ.start.getTime();
        const e = occ.end.getTime();
        if (occ.kind === "due") {
          if (s >= day.getTime() && s < end) strip[i]!.push(occ);
          return;
        }
        if (!(s < end && e > day.getTime())) return;
        if (occ.allDay || e - s >= DAY_MS) {
          strip[i]!.push(occ);
          return;
        }
        const startMin = s <= day.getTime() ? 0 : minutesIntoDay(occ.start, tz);
        const endMin = e >= end ? 24 * 60 : minutesIntoDay(occ.end, tz);
        timed[i]!.push({ occ, start: startMin, end: Math.max(endMin, startMin + 15), clipped: s < day.getTime() || e > end });
      });
    }
    return { strip, timed };
  }, [occurrences, days, dayEnds, tz]);

  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  // After a drop, show the new spot until fresh data arrives.
  const [pending, setPending] = useState<Map<string, Spot>>(new Map());
  useEffect(() => setPending(new Map()), [occurrences]);

  function begin(occ: Occurrence, key: string, day: number, start: number, end: number, mode: Drag["mode"]) {
    const d: Drag = { key, occ, mode, fromDay: day, fromStart: start, fromEnd: end, day, start, end };
    dragRef.current = d;
    setDrag(d);
    tap();
  }
  function update(tx: number, ty: number) {
    const d = dragRef.current;
    if (!d) return;
    const length = d.fromEnd - d.fromStart;
    let next: Drag;
    if (d.mode === "move") {
      const day = colW ? Math.max(0, Math.min(days.length - 1, d.fromDay + Math.round(tx / colW))) : d.fromDay;
      const start = Math.max(0, Math.min(snapMinutes(d.fromStart + (ty / H) * 60), 24 * 60 - length));
      next = { ...d, day, start, end: start + length };
    } else {
      const end = Math.min(24 * 60, Math.max(d.fromStart + 15, snapMinutes(d.fromEnd + (ty / H) * 60)));
      next = { ...d, end };
    }
    if (next.day !== d.day || next.start !== d.start || next.end !== d.end) {
      if (next.day !== d.day || next.start !== d.start) tap();
      dragRef.current = next;
      setDrag(next);
    }
  }
  function finish() {
    const d = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (!d || !onMove) return;
    if (d.day === d.fromDay && d.start === d.fromStart && d.end === d.fromEnd) return;
    const start = atMinutes(days[d.day]!, d.start, tz);
    const end = atMinutes(days[d.day]!, d.end, tz);
    setPending((p) => new Map(p).set(d.key, { day: d.day, start: d.start, end: d.end }));
    onMove(d.occ, start, end).catch(() => setPending(new Map()));
  }

  // Where each block is drawn: moved ones at their pending spot.
  const placed = useMemo(() => {
    const out: { occ: Occurrence; key: string; start: number; end: number; movable: boolean; day: number }[][] = days.map(() => []);
    timed.forEach((list, i) => {
      for (const t of list) {
        const p = pending.get(t.occ.key);
        if (p) out[p.day]!.push({ occ: t.occ, key: t.occ.key, start: p.start, end: p.end, movable: false, day: p.day });
        else out[i]!.push({ occ: t.occ, key: t.occ.key, start: t.start, end: t.end, movable: !t.clipped && !!onMove, day: i });
      }
    });
    return out;
  }, [timed, pending, days, onMove]);

  const hasStrip = strip.some((s) => s.length);

  return (
    <View style={{ flex: 1 }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {/* Day headers: tap for an all-day item. */}
      <View style={{ flexDirection: "row", borderBottomWidth: 1, borderColor: c.line, backgroundColor: c.surface }}>
        <View style={{ width: GUTTER }} />
        {days.map((d) => {
          const isToday = dateKey(d, tz) === todayKey;
          return (
            <Pressable
              key={d.toISOString()}
              accessibilityLabel={`Add an all-day item on ${formatDate(d, tz, { weekday: "long", month: "long", day: "numeric" })}`}
              onPress={() => onCreate(d, new Date(d.getTime() + DAY_MS), true)}
              style={({ pressed }) => ({ flex: 1, alignItems: "center", paddingVertical: 6, backgroundColor: pressed ? c.surfaceMuted : "transparent" })}
            >
              <Text size={11} weight="medium" style={{ textTransform: "uppercase", color: isToday ? c.today : c.inkMuted }}>
                {formatDate(d, tz, { weekday: "short" })}
              </Text>
              <View
                style={{
                  minWidth: 30,
                  height: 30,
                  borderRadius: 15,
                  paddingHorizontal: 4,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: isToday ? c.today : "transparent",
                }}
              >
                <Text size={17} weight="semibold" style={{ color: isToday ? "#fff" : c.ink }}>
                  {formatDate(d, tz, { day: "numeric" })}
                </Text>
              </View>
              {detailed && (
                <Text size={12} tone="muted">
                  {formatDate(d, tz, { month: "long", year: "numeric" })}
                </Text>
              )}
            </Pressable>
          );
        })}
      </View>

      {/* All-day and due strip */}
      {hasStrip && (
        <View style={{ flexDirection: "row", borderBottomWidth: 1, borderColor: c.line, backgroundColor: c.surfaceMuted, maxHeight: 140 }}>
          <View style={{ width: GUTTER, paddingTop: 4, paddingRight: 4 }}>
            <Text size={10} tone="muted" style={{ textAlign: "right" }}>
              all day
            </Text>
          </View>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexDirection: "row" }}>
            {strip.map((list, i) => (
              <View key={i} style={{ flex: 1, minWidth: 0, borderLeftWidth: 1, borderColor: c.line, padding: 2, gap: 2 }}>
                {list.map((occ) => (
                  <OccChip key={occ.key} occ={occ} app={app} compact={days.length > 1} onOpen={onOpen} onToggleDone={onToggleDone} />
                ))}
              </View>
            ))}
          </ScrollView>
        </View>
      )}

      {/* Hours */}
      <ScrollView ref={scrollRef} style={{ flex: 1, backgroundColor: c.surface }} scrollEnabled={!drag} contentContainerStyle={{ paddingBottom: 100 }}>
        <View style={{ height: H * 24, flexDirection: "row" }}>
          <View style={{ width: GUTTER }}>
            {Array.from({ length: 24 }, (_, h) =>
              h === 0 ? null : (
                <Text
                  key={h}
                  size={10}
                  tone="muted"
                  style={{ position: "absolute", right: 6, top: h * H - 7, fontVariant: ["tabular-nums"] }}
                >
                  {formatTime(new Date(Date.UTC(2000, 0, 1, h)), "UTC").replace(":00", "")}
                </Text>
              ),
            )}
          </View>
          {days.map((day, i) => {
            const isToday = dateKey(day, tz) === todayKey;
            const list = placed[i]!;
            const slots = layoutColumns(
              list.map((t) => ({ key: t.key, start: t.start, end: t.end })),
              0,
            );
            const slotByKey = new Map(slots.map((s) => [s.key, s]));
            return (
              <View
                key={day.toISOString()}
                style={{ flex: 1, borderLeftWidth: 1, borderColor: c.line, backgroundColor: isToday ? mix(c.accentSoft, c.surface, 0.35) : "transparent" }}
              >
                {/* Empty slots: tap to add at that half hour. */}
                <Pressable
                  accessibilityLabel={`Add an item on ${formatDate(day, tz, { weekday: "long" })}`}
                  style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}
                  onPress={(e) => {
                    const minutes = Math.floor((e.nativeEvent.locationY / H) * 2) * 30;
                    const start = atMinutes(day, minutes, tz);
                    onCreate(start, new Date(start.getTime() + 60 * 60_000), false);
                  }}
                >
                  {Array.from({ length: 24 }, (_, h) => (
                    <View key={h} pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: h * H, height: 1, backgroundColor: c.line }} />
                  ))}
                </Pressable>
                {list.map((t) => {
                  const slot = slotByKey.get(t.key) ?? { column: 0, columns: 1 };
                  const dragging = drag?.key === t.key;
                  const top = (t.start / 60) * H;
                  const height = Math.max(((t.end - t.start) / 60) * H, 20);
                  const left = colW ? (slot.column / slot.columns) * colW : 0;
                  const w = colW ? colW / slot.columns : 0;
                  return (
                    <Block
                      key={t.key}
                      occ={t.occ}
                      app={app}
                      detailed={detailed}
                      faded={dragging}
                      style={{ top, height: height - 2, left: left + 2, width: Math.max(w - 4, 8) }}
                      onOpen={onOpen}
                      onToggleDone={onToggleDone}
                      onDragStart={t.movable ? (mode) => begin(t.occ, t.key, i, t.start, t.end, mode) : undefined}
                      onDrag={update}
                      onDragEnd={finish}
                    />
                  );
                })}
                {isToday && (
                  <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: (minutesIntoDay(now, tz) / 60) * H, height: 2, backgroundColor: c.today, zIndex: 5 }}>
                    <View style={{ position: "absolute", left: -4, top: -3, width: 8, height: 8, borderRadius: 4, backgroundColor: c.today }} />
                  </View>
                )}
              </View>
            );
          })}
          {/* The block being dragged, at its new spot. */}
          {drag && colW > 0 && (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                left: GUTTER + drag.day * colW + 2,
                width: colW - 4,
                top: (drag.start / 60) * H,
                height: Math.max(((drag.end - drag.start) / 60) * H, 20) - 2,
                zIndex: 20,
                borderRadius: 6,
                borderLeftWidth: 4,
                borderColor: app.colorFor(drag.occ.item.type_id).color,
                backgroundColor: mix(app.colorFor(drag.occ.item.type_id).color, c.surface, 0.3),
                paddingHorizontal: 5,
                paddingVertical: 2,
                shadowColor: "#000",
                shadowOpacity: 0.25,
                shadowRadius: 8,
                shadowOffset: { width: 0, height: 4 },
              }}
            >
              <Text size={12} weight="semibold" numberOfLines={1}>
                {drag.occ.title}
              </Text>
              <Text size={11} tone="muted" numberOfLines={1}>
                {formatTime(atMinutes(days[drag.day]!, drag.start, tz), tz)} – {formatTime(atMinutes(days[drag.day]!, drag.end, tz), tz)}
              </Text>
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

function occMeta(occ: Occurrence, app: AppData) {
  const { color, unknown, type } = app.colorFor(occ.item.type_id);
  const shared = occ.item.calendar_ids.some((id) => app.familyCalendarIds.has(id));
  const assignees = occ.item.assignee_ids.map((id) => app.people.get(id)).filter((p) => !!p);
  return { color, unknown, type, shared, assignees };
}

function Block({
  occ,
  app,
  detailed,
  faded,
  style,
  onOpen,
  onToggleDone,
  onDragStart,
  onDrag,
  onDragEnd,
}: {
  occ: Occurrence;
  app: AppData;
  detailed?: boolean;
  faded?: boolean;
  style: { top: number; height: number; left: number; width: number };
  onOpen: (o: Occurrence) => void;
  onToggleDone: (o: Occurrence) => void;
  onDragStart?: (mode: "move" | "resize") => void;
  onDrag: (tx: number, ty: number) => void;
  onDragEnd: () => void;
}) {
  const c = useColors();
  const { color, unknown, shared, assignees } = occMeta(occ, app);
  const done = !!occ.completedAt;
  const short = style.height < 38;
  const narrow = style.width < 60;

  const pan = (mode: "move" | "resize", hold: number) =>
    Gesture.Pan()
      .enabled(!!onDragStart)
      .activateAfterLongPress(hold)
      .runOnJS(true)
      .onStart(() => onDragStart?.(mode))
      .onUpdate((e) => onDrag(e.translationX, e.translationY))
      .onEnd(() => onDragEnd())
      .onFinalize((_, ok) => {
        if (!ok) onDragEnd();
      });
  const move = pan("move", 300);
  const resize = pan("resize", 150);

  return (
    <>
      <GestureDetector gesture={move}>
        <Pressable
          onPress={() => onOpen(occ)}
          accessibilityRole="button"
          accessibilityLabel={`${occ.title}, ${formatTime(occ.start, app.tz)} to ${formatTime(occ.end, app.tz)}`}
          accessibilityHint={onDragStart ? "Press and hold, then drag to move it." : undefined}
          style={({ pressed }) => ({
            position: "absolute",
            ...style,
            zIndex: 2,
            overflow: "hidden",
            borderRadius: 6,
            borderLeftWidth: 4,
            borderColor: color,
            backgroundColor: mix(color, c.surface, pressed ? 0.3 : 0.2),
            paddingHorizontal: narrow ? 3 : 5,
            paddingVertical: 2,
            opacity: faded ? 0.35 : done ? 0.6 : 1,
          })}
        >
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 4 }}>
            {occ.item.is_task && !narrow && (
              <View style={{ transform: [{ scale: 0.65 }], marginLeft: -4, marginTop: -3, marginRight: -6 }}>
                <Checkbox checked={done} color={color} onPress={() => onToggleDone(occ)} label={`Done: ${occ.title}`} />
              </View>
            )}
            <Text
              size={12}
              weight="semibold"
              numberOfLines={short ? 1 : narrow ? 3 : 2}
              style={{ flex: 1, textDecorationLine: done ? "line-through" : "none" }}
            >
              {unknown ? "⚠ " : ""}
              {occ.title}
            </Text>
            {shared && !narrow && <SymbolView name="person.2.fill" size={10} tintColor={c.inkMuted} />}
          </View>
          {!short && !narrow && (
            <Text size={11} tone="muted" numberOfLines={1}>
              {formatTime(occ.start, app.tz)} – {formatTime(occ.end, app.tz)}
              {occ.recurring ? " ↻" : ""}
            </Text>
          )}
          {!short && assignees.length > 0 && (
            <View style={{ marginTop: 2 }}>
              <AvatarStack people={assignees} size={16} />
            </View>
          )}
          {detailed && !short && occ.item.notes ? (
            <Text size={11} tone="muted" numberOfLines={3} style={{ marginTop: 2 }}>
              {occ.item.notes}
            </Text>
          ) : null}
        </Pressable>
      </GestureDetector>
      {onDragStart && style.height >= 30 && (
        <GestureDetector gesture={resize}>
          <View
            accessibilityLabel="Press and hold, then drag to change the length"
            style={{ position: "absolute", left: style.left, width: style.width, top: style.top + style.height - 10, height: 12, zIndex: 3, alignItems: "center", justifyContent: "flex-end" }}
          >
            <View style={{ width: 20, height: 3, borderRadius: 2, backgroundColor: c.ink, opacity: 0.25, marginBottom: 3 }} />
          </View>
        </GestureDetector>
      )}
    </>
  );
}

/** A small pill for all-day items and due dates (dashed when it's a due date), like the website's chips. */
export function OccChip({
  occ,
  app,
  compact,
  onOpen,
  onToggleDone,
}: {
  occ: Occurrence;
  app: AppData;
  compact?: boolean;
  onOpen: (o: Occurrence) => void;
  onToggleDone?: (o: Occurrence) => void;
}) {
  const c = useColors();
  const { color, unknown, shared, assignees } = occMeta(occ, app);
  const done = !!occ.completedAt;
  const due = occ.kind === "due";
  const prefix = due && !occ.allDay && !compact ? `Due ${formatTime(occ.start, app.tz)} · ` : due ? "Due · " : !occ.allDay && !compact ? `${formatTime(occ.start, app.tz)} ` : "";
  return (
    <Pressable
      onPress={() => onOpen(occ)}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        borderRadius: 5,
        paddingHorizontal: 4,
        paddingVertical: 2,
        opacity: done ? 0.6 : 1,
        ...(due
          ? { borderWidth: 1, borderStyle: "dashed" as const, borderColor: color, backgroundColor: c.surface }
          : { backgroundColor: mix(color, c.surface, 0.27) }),
      }}
    >
      {occ.item.is_task && onToggleDone && !compact ? (
        <View style={{ transform: [{ scale: 0.6 }], margin: -5 }}>
          <Checkbox checked={done} color={color} onPress={() => onToggleDone(occ)} label={`Done: ${occ.title}`} />
        </View>
      ) : (
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} />
      )}
      <Text
        size={11}
        numberOfLines={1}
        style={{ flex: 1, fontFamily: fonts.medium, textDecorationLine: done ? "line-through" : "none" }}
      >
        {unknown ? "⚠ " : ""}
        {compact ? "" : prefix}
        {occ.title}
      </Text>
      {shared && !compact && <SymbolView name="person.2.fill" size={10} tintColor={c.inkMuted} />}
      {!compact && assignees.length > 0 && <AvatarStack people={assignees} size={14} />}
    </Pressable>
  );
}
