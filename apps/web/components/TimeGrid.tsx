"use client";
/** Week and day views: hours down the side, one column per day (Outlook-style). */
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
import { useEffect, useMemo, useRef, useState } from "react";
import type { AppData } from "@/lib/useAppData";
import { Avatar } from "./Avatar";

interface Props {
  days: Date[];
  occurrences: Occurrence[];
  app: AppData;
  detailed?: boolean;
  onCreate: (start: Date, end: Date, allDay: boolean) => void;
  onOpen: (occ: Occurrence) => void;
  onToggleDone: (occ: Occurrence) => void;
  /** Called after a block is dragged to a new time or resized. */
  onMove?: (occ: Occurrence, start: Date, end: Date) => Promise<unknown> | void;
}

/** A block being dragged (move) or stretched (resize), in grid coordinates. */
interface DragState {
  occ: Occurrence;
  mode: "move" | "resize";
  pointerId: number;
  touch: boolean;
  startX: number;
  startY: number;
  /** Minutes between the block's top and where it was grabbed. */
  grabOffset: number;
  fromDay: number;
  fromStart: number;
  fromEnd: number;
  active: boolean;
  day: number;
  start: number;
  end: number;
}

const DAY_MS = 864e5;

function useNow(intervalMs = 60_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

export function TimeGrid({ days, occurrences, app, detailed, onCreate, onOpen, onToggleDone, onMove }: Props) {
  const { tz } = app;
  const scrollRef = useRef<HTMLDivElement>(null);
  const now = useNow();
  const todayKey = dateKey(now, tz);

  // Open at 7 AM, or a little before the current time when today is showing and it's later than that.
  useEffect(() => {
    const showsToday = days.some((d) => dateKey(d, tz) === todayKey);
    const hour = showsToday ? Math.max(7, minutesIntoDay(new Date(), tz) / 60 - 1.5) : 7;
    scrollRef.current?.scrollTo({ top: Math.min(hour, 16) * HOUR_HEIGHT - 8 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dayEnds = useMemo(
    () => days.map((d, i) => days[i + 1] ?? new Date(d.getTime() + DAY_MS)),
    [days],
  );

  // Split occurrences into the all-day strip and per-day timed blocks.
  const { strip, timed } = useMemo(() => {
    const strip: Occurrence[][] = days.map(() => []);
    const timed: { occ: Occurrence; top: number; height: number; key: string }[][] = days.map(() => []);
    for (const occ of occurrences) {
      days.forEach((day, i) => {
        const end = dayEnds[i]!;
        const s = occ.start.getTime();
        const e = occ.end.getTime();
        if (occ.kind === "due") {
          if (s >= day.getTime() && s < end.getTime()) strip[i]!.push(occ);
          return;
        }
        if (!(s < end.getTime() && e > day.getTime())) return;
        if (occ.allDay || e - s >= DAY_MS) {
          strip[i]!.push(occ);
          return;
        }
        const startMin = s <= day.getTime() ? 0 : minutesIntoDay(occ.start, app.tz);
        const endMin = e >= end.getTime() ? 24 * 60 : minutesIntoDay(occ.end, app.tz);
        timed[i]!.push({
          occ,
          key: occ.key,
          top: (startMin / 60) * HOUR_HEIGHT,
          height: Math.max(((endMin - startMin) / 60) * HOUR_HEIGHT, 18),
        });
      });
    }
    return { strip, timed };
  }, [occurrences, days, dayEnds, app.tz]);

  // ---- Drag to move / resize ------------------------------------------------
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const justDragged = useRef(false);
  // After a drop, keep showing the new spot until fresh data arrives.
  const [pending, setPending] = useState<Map<string, { day: number; start: number; end: number }>>(new Map());
  useEffect(() => setPending(new Map()), [occurrences]);

  const minutesAtY = (clientY: number, dayIndex: number) => {
    const col = scrollRef.current?.querySelector<HTMLElement>(`[data-day="${dayIndex}"]`);
    if (!col) return 0;
    return ((clientY - col.getBoundingClientRect().top) / HOUR_HEIGHT) * 60;
  };
  const dayAtX = (clientX: number, fallback: number) => {
    const cols = scrollRef.current?.querySelectorAll<HTMLElement>("[data-day]") ?? [];
    for (const c of cols) {
      const r = c.getBoundingClientRect();
      if (clientX >= r.left && clientX < r.right) return Number(c.dataset.day);
    }
    return fallback;
  };

  const startDrag = (e: React.PointerEvent, occ: Occurrence, dayIndex: number, top: number, height: number, mode: "move" | "resize") => {
    if (!onMove || e.button !== 0) return;
    const fromStart = (top / HOUR_HEIGHT) * 60;
    const fromEnd = fromStart + Math.max(((height / HOUR_HEIGHT) * 60), 15);
    const d: DragState = {
      occ, mode, pointerId: e.pointerId, touch: e.pointerType === "touch",
      startX: e.clientX, startY: e.clientY,
      grabOffset: minutesAtY(e.clientY, dayIndex) - fromStart,
      fromDay: dayIndex, fromStart, fromEnd,
      active: false, day: dayIndex, start: fromStart, end: fromEnd,
    };
    dragRef.current = d;
    setDrag(d);
    if (mode === "resize") e.stopPropagation();
  };

  useEffect(() => {
    if (!drag) return;
    let pressTimer: ReturnType<typeof setTimeout> | null = null;
    const activate = () => {
      const d = dragRef.current;
      if (!d || d.active) return;
      d.active = true;
      setDrag({ ...d });
      navigator.vibrate?.(10);
    };
    // Touch needs a short press first so normal scrolling still works.
    if (drag.touch && !drag.active) pressTimer = setTimeout(activate, 300);

    const onMoveEvt = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d || e.pointerId !== d.pointerId) return;
      if (!d.active) {
        const far = Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 4;
        if (!far) return;
        if (d.touch) { cleanup(); return; } // moved before the press finished: it's a scroll
        d.active = true;
      }
      const length = d.fromEnd - d.fromStart;
      if (d.mode === "move") {
        const day = dayAtX(e.clientX, d.day);
        const start = Math.min(snapMinutes(minutesAtY(e.clientY, day) - d.grabOffset), 24 * 60 - length);
        Object.assign(d, { day, start: Math.max(0, start), end: Math.max(0, start) + length });
      } else {
        const end = Math.max(d.fromStart + 15, snapMinutes(minutesAtY(e.clientY, d.fromDay)));
        Object.assign(d, { end: Math.min(end, 24 * 60) });
      }
      setDrag({ ...d });
    };
    const blockTouchScroll = (e: TouchEvent) => { if (dragRef.current?.active) e.preventDefault(); };
    const onUp = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d || e.pointerId !== d.pointerId) return;
      cleanup();
      if (!d.active) return;
      justDragged.current = true;
      setTimeout(() => { justDragged.current = false; }, 0);
      if (d.day === d.fromDay && d.start === d.fromStart && d.end === d.fromEnd) return;
      const start = atMinutes(days[d.day]!, d.start, tz);
      const end = atMinutes(days[d.day]!, d.end, tz);
      setPending((p) => new Map(p).set(d.occ.key, { day: d.day, start: d.start, end: d.end }));
      void Promise.resolve(onMove?.(d.occ, start, end)).catch(() => setPending(new Map()));
    };
    const onCancel = (e: PointerEvent) => { if (dragRef.current?.pointerId === e.pointerId) cleanup(); };
    function cleanup() {
      if (pressTimer) clearTimeout(pressTimer);
      dragRef.current = null;
      setDrag(null);
    }
    window.addEventListener("pointermove", onMoveEvt);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("touchmove", blockTouchScroll, { passive: false });
    return () => {
      if (pressTimer) clearTimeout(pressTimer);
      window.removeEventListener("pointermove", onMoveEvt);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("touchmove", blockTouchScroll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag !== null]);

  const openUnlessDragged = (occ: Occurrence) => { if (!justDragged.current) onOpen(occ); };

  // Where each timed block is drawn: moved ones go to their pending or dragged spot.
  const placed = useMemo(() => {
    const out: { occ: Occurrence; top: number; height: number; key: string; movable: boolean; ghost?: boolean }[][] = days.map(() => []);
    timed.forEach((list, i) => {
      for (const t of list) {
        const clipped = t.occ.start.getTime() < days[i]!.getTime() || t.occ.end.getTime() > dayEnds[i]!.getTime();
        const p = pending.get(t.key);
        const live = drag?.active && drag.occ.key === t.key ? drag : null;
        const spot = live ?? p;
        if (spot) {
          out[spot.day]!.push({ ...t, top: (spot.start / 60) * HOUR_HEIGHT, height: Math.max(((spot.end - spot.start) / 60) * HOUR_HEIGHT, 18), movable: false, ghost: !!live });
        } else {
          out[i]!.push({ ...t, movable: !clipped && !!onMove });
        }
      }
    });
    return out;
  }, [timed, pending, drag, days, dayEnds, onMove]);

  const handleGridClick = (dayIndex: number, e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const minutes = Math.floor(((e.clientY - rect.top) / HOUR_HEIGHT) * 2) * 30;
    const start = new Date(days[dayIndex]!.getTime() + minutes * 60_000);
    onCreate(start, new Date(start.getTime() + 60 * 60_000), false);
  };

  const cols = `56px repeat(${days.length}, minmax(0, 1fr))`;
  const hasStrip = strip.some((s) => s.length);

  return (
    <div className="flex h-full flex-col">
      {/* Day headers */}
      <div className="grid border-b border-line" style={{ gridTemplateColumns: cols }}>
        <div />
        {days.map((d) => {
          const isToday = dateKey(d, tz) === todayKey;
          return (
            <button key={d.toISOString()} onClick={() => onCreate(d, new Date(d.getTime() + DAY_MS), true)}
              title="Add an all-day item" className="flex flex-col items-center py-1.5 hover:bg-surface-muted">
              <span className={`text-[11px] font-medium uppercase ${isToday ? "text-today" : "text-ink-muted"}`}>
                {formatDate(d, tz, { weekday: "short" })}
              </span>
              <span className={`flex h-8 min-w-8 items-center justify-center rounded-full px-1 text-lg font-semibold ${isToday ? "bg-today text-white" : ""}`}>
                {formatDate(d, tz, { day: "numeric" })}
              </span>
              {detailed && <span className="text-xs text-ink-muted">{formatDate(d, tz, { month: "long", year: "numeric" })}</span>}
            </button>
          );
        })}
      </div>

      {/* All-day and due strip */}
      {hasStrip && (
        <div className="grid border-b border-line bg-surface-muted/60" style={{ gridTemplateColumns: cols }}>
          <div className="px-1 py-1 text-right text-[10px] text-ink-muted">all day</div>
          {strip.map((list, i) => (
            <div key={i} className="space-y-0.5 border-l border-line p-0.5">
              {list.map((occ) => (
                <Chip key={occ.key} occ={occ} app={app} onOpen={onOpen} onToggleDone={onToggleDone} />
              ))}
            </div>
          ))}
        </div>
      )}

      {/* Hours */}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
        <div className="relative grid" style={{ gridTemplateColumns: cols, height: HOUR_HEIGHT * 24 }}>
          <div className="relative">
            {Array.from({ length: 24 }, (_, h) => (
              <div key={h} className="absolute right-1.5 -translate-y-1/2 text-[10px] text-ink-muted" style={{ top: h * HOUR_HEIGHT }}>
                {h === 0 ? "" : formatTime(new Date(Date.UTC(2000, 0, 1, h)), "UTC").replace(":00", "")}
              </div>
            ))}
          </div>
          {days.map((day, i) => {
            const slots = layoutColumns(
              placed[i]!.map((t) => ({ key: t.key, start: t.top, end: t.top + t.height })),
              0,
            );
            const slotByKey = new Map(slots.map((s) => [s.key, s]));
            const isToday = dateKey(day, tz) === todayKey;
            return (
              <div key={day.toISOString()} data-day={i} className={`relative border-l border-line ${isToday ? "bg-accent-soft/30" : ""} ${drag?.active ? "cursor-grabbing" : ""}`}
                onClick={(e) => handleGridClick(i, e)}
                style={{
                  backgroundImage: `repeating-linear-gradient(to bottom, var(--color-line) 0, var(--color-line) 1px, transparent 1px, transparent ${HOUR_HEIGHT}px)`,
                }}>
                {placed[i]!.map((t) => {
                  const slot = t.ghost ? { column: 0, columns: 1 } : slotByKey.get(t.key) ?? { column: 0, columns: 1 };
                  const times = t.ghost && drag ? { start: atMinutes(days[drag.day]!, drag.start, tz), end: atMinutes(days[drag.day]!, drag.end, tz) } : undefined;
                  return (
                    <Block key={t.key} occ={t.occ} app={app} detailed={detailed} ghost={t.ghost} times={times}
                      style={{
                        top: t.top,
                        height: t.height - 2,
                        left: `calc(${(slot.column / slot.columns) * 100}% + 2px)`,
                        width: `calc(${100 / slot.columns}% - 4px)`,
                      }}
                      onPointerDown={t.movable ? (e, mode) => startDrag(e, t.occ, i, t.top, t.height, mode) : undefined}
                      onOpen={openUnlessDragged} onToggleDone={onToggleDone} />
                  );
                })}
                {isToday && (
                  <div className="pointer-events-none absolute right-0 left-0 z-10 border-t-2 border-today"
                    style={{ top: (minutesIntoDay(now, tz) / 60) * HOUR_HEIGHT }}>
                    <div className="-mt-[5px] -ml-[5px] h-2 w-2 rounded-full bg-today" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function occMeta(occ: Occurrence, app: AppData) {
  const { color, unknown, type } = app.colorFor(occ.item.type_id);
  const shared = occ.item.calendar_ids.some((id) => app.familyCalendarIds.has(id));
  const assignees = occ.item.assignee_ids.map((id) => app.people.get(id)).filter((p) => !!p);
  const creator = app.people.get(occ.item.created_by);
  return { color, unknown, type, shared, assignees, creator };
}

function Block({ occ, app, style, detailed, ghost, times, onOpen, onToggleDone, onPointerDown }: {
  occ: Occurrence; app: AppData; style: React.CSSProperties; detailed?: boolean;
  /** Being dragged right now: drawn on top, showing the new times. */
  ghost?: boolean;
  times?: { start: Date; end: Date };
  onOpen: (o: Occurrence) => void; onToggleDone: (o: Occurrence) => void;
  onPointerDown?: (e: React.PointerEvent, mode: "move" | "resize") => void;
}) {
  const start = times?.start ?? occ.start;
  const end = times?.end ?? occ.end;
  const { color, unknown, type, shared, assignees, creator } = occMeta(occ, app);
  const done = !!occ.completedAt;
  const short = (style.height as number) < 36;
  return (
    <div role="button" tabIndex={0} onClick={() => onOpen(occ)} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onOpen(occ); } }}
      onPointerDown={onPointerDown && ((e) => {
        if ((e.target as HTMLElement).closest("input")) return;
        onPointerDown(e, "move");
      })}
      onContextMenu={onPointerDown && ((e) => e.preventDefault())}
      className={`group/block absolute cursor-pointer select-none overflow-hidden rounded-md border-l-4 px-1.5 py-0.5 text-xs [-webkit-touch-callout:none] ${ghost ? "z-20 cursor-grabbing shadow-lg ring-2 ring-accent/40" : "z-[1] shadow-sm hover:z-[2] hover:shadow"} ${done ? "opacity-60" : ""}`}
      style={{ ...style, background: `color-mix(in srgb, ${color} 20%, var(--color-surface))`, borderColor: color, color: "var(--color-ink)" }}
      title={`${occ.title}${type ? ` · ${type.name}` : ""}${creator ? ` · created by ${creator.display_name}` : ""}`}>
      <div className="flex items-start gap-1">
        {occ.item.is_task && (
          <input type="checkbox" checked={done} onClick={(e) => e.stopPropagation()} onChange={() => onToggleDone(occ)}
            className="mt-0.5 h-3 w-3 shrink-0 accent-current" aria-label={`Done: ${occ.title}`} />
        )}
        <span className={`min-w-0 flex-1 truncate font-semibold ${done ? "line-through" : ""}`}>
          {unknown && <span title="Unknown event type" className="mr-0.5">⚠</span>}
          {occ.title}
        </span>
        {shared && <span title="Family calendar" className="shrink-0 text-[10px]">👪</span>}
      </div>
      {!short && (
        <div className="truncate text-[11px] text-ink-muted">
          {formatTime(start, app.tz)} – {formatTime(end, app.tz)}
          {occ.recurring && " ↻"}
        </div>
      )}
      {!short && assignees.length > 0 && (
        <div className="mt-0.5 flex -space-x-1">
          {assignees.map((p) => <Avatar key={p.id} name={p.display_name} color={p.avatar_color} size={16} />)}
        </div>
      )}
      {detailed && !short && occ.item.notes && <p className="mt-1 line-clamp-3 text-[11px] text-ink-muted">{occ.item.notes}</p>}
      {/* Bottom edge: drag to change the length. */}
      {onPointerDown && (
        <div aria-hidden title="Drag to change length"
          className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize touch-none"
          onPointerDown={(e) => { e.stopPropagation(); onPointerDown(e, "resize"); }}>
          <div className="mx-auto mt-0.5 h-0.5 w-6 rounded-full bg-ink/30 opacity-0 group-hover/block:opacity-100" />
        </div>
      )}
    </div>
  );
}

export function Chip({ occ, app, onOpen, onToggleDone, compact }: {
  occ: Occurrence; app: AppData; compact?: boolean;
  onOpen: (o: Occurrence) => void; onToggleDone?: (o: Occurrence) => void;
}) {
  const { color, unknown, shared, assignees } = occMeta(occ, app);
  const done = !!occ.completedAt;
  const due = occ.kind === "due";
  return (
    <div role="button" tabIndex={0} onClick={(e) => { e.stopPropagation(); onOpen(occ); }}
      onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); e.stopPropagation(); onOpen(occ); } }}
      className={`flex cursor-pointer items-center gap-1 truncate rounded px-1 py-px text-[11px] leading-4 ${done ? "opacity-60" : ""}`}
      style={due ? { border: `1px dashed ${color}`, background: "var(--color-surface)" } : { background: `color-mix(in srgb, ${color} 27%, var(--color-surface))` }}>
      {occ.item.is_task && onToggleDone ? (
        <input type="checkbox" checked={done} onClick={(e) => e.stopPropagation()} onChange={() => onToggleDone(occ)}
          className="h-3 w-3 shrink-0" aria-label={`Done: ${occ.title}`} />
      ) : (
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />
      )}
      {unknown && <span title="Unknown event type">⚠</span>}
      <span className={`truncate font-medium ${done ? "line-through" : ""}`}>
        {due && !occ.allDay && !compact ? `Due ${formatTime(occ.start, app.tz)} · ` : due ? "Due · " : ""}
        {!due && !occ.allDay && !compact ? `${formatTime(occ.start, app.tz)} ` : ""}
        {occ.title}
      </span>
      {shared && <span className="ml-auto shrink-0">👪</span>}
      {!compact && assignees.length > 0 && (
        <span className="flex shrink-0 -space-x-1">
          {assignees.map((p) => <Avatar key={p.id} name={p.display_name} color={p.avatar_color} size={14} />)}
        </span>
      )}
    </div>
  );
}
