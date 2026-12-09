/**
 * Time-zone helpers built on Intl, no dependencies.
 * "Wall time" is the clock-on-the-wall reading in a given IANA time zone.
 */

export interface WallTime {
  year: number;
  /** 1-12 */
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export interface WallTimeWithWeekday extends WallTime {
  /** 0 = Sunday ... 6 = Saturday */
  weekday: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();
const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

function formatter(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      weekday: "short",
    });
    formatters.set(tz, f);
  }
  return f;
}

export function toWall(date: Date, tz: string): WallTimeWithWeekday {
  const parts = formatter(tz).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "0";
  return {
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    hour: Number(get("hour")) % 24,
    minute: Number(get("minute")),
    second: Number(get("second")),
    weekday: WEEKDAYS[get("weekday")] ?? 0,
  };
}

function wallAsUtcMs(w: WallTime): number {
  return Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
}

/** Offset of `tz` from UTC at `date`, in milliseconds (e.g. -6h for CST). */
export function tzOffsetMs(date: Date, tz: string): number {
  const ms = Math.floor(date.getTime() / 1000) * 1000;
  return wallAsUtcMs(toWall(new Date(ms), tz)) - ms;
}

/**
 * Convert a wall time in `tz` to an instant. Times skipped by a DST jump move
 * forward; repeated times resolve to the first occurrence.
 */
export function fromWall(w: WallTime, tz: string): Date {
  const guess = wallAsUtcMs(w);
  const off1 = tzOffsetMs(new Date(guess), tz);
  let t = guess - off1;
  const off2 = tzOffsetMs(new Date(t), tz);
  if (off2 !== off1) {
    const t2 = guess - off2;
    // Prefer a candidate that reads back as the requested wall time.
    if (wallAsUtcMs(toWall(new Date(t2), tz)) === guess) t = t2;
    else if (wallAsUtcMs(toWall(new Date(t), tz)) !== guess) t = Math.max(t, t2);
  }
  return new Date(t);
}

/** Add whole calendar days to a wall time (month/year roll over). */
export function addWallDays(w: WallTime, days: number): WallTime {
  const d = new Date(Date.UTC(w.year, w.month - 1, w.day + days));
  return { ...w, year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

/** 0 = Sunday ... 6 = Saturday, for a calendar date. */
export function weekdayOf(year: number, month: number, day: number): number {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Midnight at the start of the day containing `date`, in `tz`. */
export function startOfDay(date: Date, tz: string): Date {
  const w = toWall(date, tz);
  return fromWall({ ...w, hour: 0, minute: 0, second: 0 }, tz);
}

/** Same wall-clock time `days` later in `tz` (DST-safe). */
export function addDays(date: Date, days: number, tz: string): Date {
  return fromWall(addWallDays(toWall(date, tz), days), tz);
}

/** Calendar-date key such as "2026-12-08" for `date` in `tz`. */
export function dateKey(date: Date, tz: string): string {
  const w = toWall(date, tz);
  return `${w.year}-${String(w.month).padStart(2, "0")}-${String(w.day).padStart(2, "0")}`;
}

export function localTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}
