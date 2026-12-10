import { addWallDays, fromWall, toWall, weekdayOf, type WallTime } from "./tz";

export type CalendarView = "day" | "week" | "month";

const midnight = { hour: 0, minute: 0, second: 0 };

/** First day (midnight, in tz) of the week containing `date`. */
export function startOfWeek(date: Date, weekStart: number, tz: string): Date {
  const w = toWall(date, tz);
  const back = (w.weekday - weekStart + 7) % 7;
  return fromWall({ ...addWallDays(w, -back), ...midnight }, tz);
}

/** Midnight of each of the `count` days starting at `from`'s calendar day. */
export function daysFrom(from: Date, count: number, tz: string): Date[] {
  const w = toWall(from, tz);
  return Array.from({ length: count }, (_, i) => fromWall({ ...addWallDays(w, i), ...midnight }, tz));
}

/** 6 rows x 7 days covering the month containing `date`. */
export function monthGrid(date: Date, weekStart: number, tz: string): Date[][] {
  const w = toWall(date, tz);
  const first: WallTime = { ...w, day: 1, ...midnight };
  const back = (weekdayOf(first.year, first.month, 1) - weekStart + 7) % 7;
  const gridStart = addWallDays(first, -back);
  return Array.from({ length: 6 }, (_, r) =>
    Array.from({ length: 7 }, (_, c) => fromWall({ ...addWallDays(gridStart, r * 7 + c), ...midnight }, tz)),
  );
}

/** The date range a view shows around `anchor`. */
export function viewRange(view: CalendarView, anchor: Date, weekStart: number, tz: string): { start: Date; end: Date } {
  if (view === "day") {
    const [start, end] = daysFrom(anchor, 2, tz) as [Date, Date];
    return { start, end };
  }
  if (view === "week") {
    const start = startOfWeek(anchor, weekStart, tz);
    return { start, end: daysFrom(start, 8, tz)[7]! };
  }
  const grid = monthGrid(anchor, weekStart, tz);
  const last = grid[5]![6]!;
  return { start: grid[0]![0]!, end: daysFrom(last, 2, tz)[1]! };
}

/** Move the anchor date one view-length forward (+1) or back (-1). */
export function stepAnchor(view: CalendarView, anchor: Date, dir: 1 | -1, tz: string): Date {
  const w = toWall(anchor, tz);
  if (view === "day") return fromWall(addWallDays(w, dir), tz);
  if (view === "week") return fromWall(addWallDays(w, 7 * dir), tz);
  const monthIndex = w.month - 1 + dir;
  const year = w.year + Math.floor(monthIndex / 12);
  const month = (((monthIndex % 12) + 12) % 12) + 1;
  return fromWall({ ...w, year, month, day: 1 }, tz);
}

/** Minutes since midnight (in tz) for an instant. */
export function minutesIntoDay(date: Date, tz: string): number {
  const w = toWall(date, tz);
  return w.hour * 60 + w.minute;
}

export function formatTime(date: Date, tz: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(date);
}

export function formatDate(date: Date, tz: string, opts: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: tz, ...opts }).format(date);
}

/**
 * Calendar filter: an item stays visible only while every calendar it is on is shown,
 * so switching a calendar off always removes everything on it. Items with no calendar
 * count as being on `fallbackId` (the viewer's personal calendar).
 */
export function isOnShownCalendars(calendarIds: readonly string[], hidden: ReadonlySet<string>, fallbackId?: string): boolean {
  const ids = calendarIds.length ? calendarIds : fallbackId ? [fallbackId] : [];
  return ids.every((id) => !hidden.has(id));
}

/** Round minutes to the nearest `step` (15 by default), kept within one day. */
export function snapMinutes(minutes: number, step = 15): number {
  return Math.min(24 * 60, Math.max(0, Math.round(minutes / step) * step));
}

/** The instant `minutes` after midnight on `day`'s calendar date in `tz` (DST-safe). */
export function atMinutes(day: Date, minutes: number, tz: string): Date {
  const w = toWall(day, tz);
  const m = Math.max(0, Math.min(24 * 60, Math.round(minutes)));
  if (m === 24 * 60) return fromWall(addWallDays({ ...w, hour: 0, minute: 0, second: 0 }, 1), tz);
  return fromWall({ ...w, hour: Math.floor(m / 60), minute: m % 60, second: 0 }, tz);
}
