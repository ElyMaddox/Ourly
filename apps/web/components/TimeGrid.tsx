"use client";
/** Week and day views: hours down the side, one column per day (Outlook-style). */
import {
  dateKey,
  formatDate,
  formatTime,
  layoutColumns,
  minutesIntoDay,
  tint,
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

export function TimeGrid({ days, occurrences, app, detailed, onCreate, onOpen, onToggleDone }: Props) {
  const { tz } = app;
  const scrollRef = useRef<HTMLDivElement>(null);
  const now = useNow();
  const todayKey = dateKey(now, tz);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: HOUR_HEIGHT * 7 - 8 });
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
              timed[i]!.map((t) => ({ key: t.key, start: t.top, end: t.top + t.height })),
              0,
            );
            const slotByKey = new Map(slots.map((s) => [s.key, s]));
            const isToday = dateKey(day, tz) === todayKey;
            return (
              <div key={day.toISOString()} className={`relative border-l border-line ${isToday ? "bg-accent-soft/30" : ""}`}
                onClick={(e) => handleGridClick(i, e)}
                style={{
                  backgroundImage: `repeating-linear-gradient(to bottom, var(--color-line) 0, var(--color-line) 1px, transparent 1px, transparent ${HOUR_HEIGHT}px)`,
                }}>
                {timed[i]!.map((t) => {
                  const slot = slotByKey.get(t.key) ?? { column: 0, columns: 1 };
                  return (
                    <Block key={t.key} occ={t.occ} app={app} detailed={detailed}
                      style={{
                        top: t.top,
                        height: t.height - 2,
                        left: `calc(${(slot.column / slot.columns) * 100}% + 2px)`,
                        width: `calc(${100 / slot.columns}% - 4px)`,
                      }}
                      onOpen={onOpen} onToggleDone={onToggleDone} />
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

function Block({ occ, app, style, detailed, onOpen, onToggleDone }: {
  occ: Occurrence; app: AppData; style: React.CSSProperties; detailed?: boolean;
  onOpen: (o: Occurrence) => void; onToggleDone: (o: Occurrence) => void;
}) {
  const { color, unknown, type, shared, assignees, creator } = occMeta(occ, app);
  const done = !!occ.completedAt;
  const short = (style.height as number) < 36;
  return (
    <div role="button" tabIndex={0} onClick={() => onOpen(occ)} onKeyDown={(e) => e.key === "Enter" && onOpen(occ)}
      className={`absolute z-[1] cursor-pointer overflow-hidden rounded-md border-l-4 px-1.5 py-0.5 text-xs shadow-sm hover:z-[2] hover:shadow ${done ? "opacity-60" : ""}`}
      style={{ ...style, background: tint(color, 0.82), borderColor: color, color: "#1f2328" }}
      title={`${occ.title}${type ? ` · ${type.name}` : ""}${creator ? ` · created by ${creator.display_name}` : ""}`}>
      {occ.item.is_task && !done && occ.item.progress > 0 && (
        <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0" style={{ width: `${occ.item.progress}%`, background: color, opacity: 0.22 }} />
      )}
      <div className="relative flex items-start gap-1">
        {occ.item.is_task && (
          <input type="checkbox" checked={done} onClick={(e) => e.stopPropagation()} onChange={() => onToggleDone(occ)}
            className="mt-0.5 h-3 w-3 shrink-0 accent-current" aria-label="Done" />
        )}
        <span className={`min-w-0 flex-1 truncate font-semibold ${done ? "line-through" : ""}`}>
          {unknown && <span title="Unknown event type" className="mr-0.5">⚠</span>}
          {occ.title}
        </span>
        {shared && <span title="Family calendar" className="shrink-0 text-[10px]">👪</span>}
      </div>
      {!short && (
        <div className="truncate text-[11px] text-ink-muted">
          {formatTime(occ.start, app.tz)} – {formatTime(occ.end, app.tz)}
          {occ.recurring && " ↻"}
        </div>
      )}
      {!short && assignees.length > 0 && (
        <div className="mt-0.5 flex -space-x-1">
          {assignees.map((p) => <Avatar key={p.id} name={p.display_name} color={p.avatar_color} size={16} />)}
        </div>
      )}
      {detailed && !short && occ.item.notes && <p className="mt-1 line-clamp-3 text-[11px] text-ink-muted">{occ.item.notes}</p>}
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
      onKeyDown={(e) => e.key === "Enter" && onOpen(occ)}
      className={`flex cursor-pointer items-center gap-1 truncate rounded px-1 py-px text-[11px] leading-4 ${done ? "opacity-60" : ""}`}
      style={due ? { border: `1px dashed ${color}`, background: "#fff" } : { background: tint(color, 0.75) }}>
      {occ.item.is_task && onToggleDone ? (
        <input type="checkbox" checked={done} onClick={(e) => e.stopPropagation()} onChange={() => onToggleDone(occ)}
          className="h-3 w-3 shrink-0" aria-label="Done" />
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
