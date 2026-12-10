"use client";
/** Month overview: colored chips on wide screens, colored bars on phones. Tap a day for its week. */
import { dateKey, formatDate, toWall, type Occurrence } from "@ourly/core";
import { useMemo } from "react";
import type { AppData } from "@/lib/useAppData";
import { Chip } from "./TimeGrid";

const DAY_MS = 864e5;

export function MonthGrid({ grid, anchor, occurrences, app, onPickDay, onOpen, onToggleDone }: {
  grid: Date[][];
  anchor: Date;
  occurrences: Occurrence[];
  app: AppData;
  onPickDay: (d: Date) => void;
  onOpen: (o: Occurrence) => void;
  onToggleDone: (o: Occurrence) => void;
}) {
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
    <div className="flex h-full flex-col">
      <div className="grid grid-cols-7 border-b border-line">
        {grid[0]!.map((d) => (
          <div key={d.toISOString()} className="py-1.5 text-center text-[11px] font-medium uppercase text-ink-muted">
            {formatDate(d, tz, { weekday: "short" })}
          </div>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-7 grid-rows-6">
        {grid.flat().map((d) => {
          const key = dateKey(d, tz);
          const list = byDay.get(key) ?? [];
          const inMonth = toWall(d, tz).month === month;
          const isToday = key === todayKey;
          return (
            <div key={key} role="button" tabIndex={0} onClick={() => onPickDay(d)} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onPickDay(d); } }} aria-label={formatDate(d, tz, { weekday: "long", month: "long", day: "numeric" }) + (list.length ? `, ${list.length} item${list.length === 1 ? "" : "s"}` : "")}
              className={`flex min-h-0 cursor-pointer flex-col gap-0.5 overflow-hidden border-r border-b border-line p-1 hover:bg-surface-muted ${inMonth ? "" : "bg-surface-muted/50 text-ink-muted"}`}>
              <div className="flex justify-end">
                <span className={`flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-semibold ${isToday ? "bg-today text-white" : ""}`}>
                  {formatDate(d, tz, { day: "numeric" })}
                </span>
              </div>
              {/* Phones: colored bars */}
              <div className="flex flex-wrap gap-0.5 sm:hidden">
                {list.slice(0, 6).map((o) => (
                  <span key={o.key} className="h-1.5 w-3 rounded-full" style={{ background: app.colorFor(o.item.type_id).color }} />
                ))}
              </div>
              {/* Wider screens: chips */}
              <div className="hidden min-h-0 flex-col gap-0.5 sm:flex">
                {list.slice(0, 3).map((o) => (
                  <Chip key={o.key} occ={o} app={app} compact onOpen={onOpen} onToggleDone={onToggleDone} />
                ))}
                {list.length > 3 && <span className="px-1 text-[11px] text-ink-muted">+{list.length - 3} more</span>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
