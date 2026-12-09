/**
 * Repeating items, stored as a subset of iCalendar RRULE:
 *   FREQ=DAILY|WEEKLY|MONTHLY|YEARLY; INTERVAL; BYDAY (weekly only); COUNT; UNTIL
 * Occurrences are generated in the series' own time zone, so a 9:00 block stays
 * at 9:00 across daylight-saving changes.
 */
import { addWallDays, daysInMonth, fromWall, toWall, weekdayOf, type WallTime } from "./tz";

export type Frequency = "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
export const WEEKDAY_CODES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"] as const;
export type WeekdayCode = (typeof WEEKDAY_CODES)[number];

export interface Rule {
  freq: Frequency;
  interval: number;
  /** Weekdays, 0 = Sunday ... 6 = Saturday. WEEKLY: which days each week. DAILY: only these days. */
  byDay?: number[];
  count?: number;
  until?: Date;
}

function formatUntil(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function parseUntil(s: string): Date {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})Z?)?$/.exec(s);
  if (!m) throw new Error(`Bad UNTIL: ${s}`);
  const [, y, mo, d, h = "23", mi = "59", se = "59"] = m;
  return new Date(Date.UTC(+y!, +mo! - 1, +d!, +h, +mi, +se));
}

export function parseRule(text: string): Rule {
  const fields = new Map<string, string>();
  for (const part of text.replace(/^RRULE:/i, "").split(";")) {
    const [k, v] = part.split("=");
    if (k && v) fields.set(k.toUpperCase(), v.toUpperCase());
  }
  const freq = fields.get("FREQ") as Frequency | undefined;
  if (!freq || !["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(freq)) {
    throw new Error(`Unsupported FREQ in rule: ${text}`);
  }
  const rule: Rule = { freq, interval: Math.max(1, Number(fields.get("INTERVAL") ?? 1) || 1) };
  const byDay = fields.get("BYDAY");
  if (byDay) {
    rule.byDay = byDay
      .split(",")
      .map((c) => WEEKDAY_CODES.indexOf(c as WeekdayCode))
      .filter((n) => n >= 0)
      .sort((a, b) => a - b);
  }
  const count = fields.get("COUNT");
  if (count) rule.count = Math.max(1, Number(count));
  const until = fields.get("UNTIL");
  if (until) rule.until = parseUntil(until);
  return rule;
}

export function formatRule(rule: Rule): string {
  const parts = [`FREQ=${rule.freq}`];
  if (rule.interval > 1) parts.push(`INTERVAL=${rule.interval}`);
  if (rule.byDay?.length) parts.push(`BYDAY=${rule.byDay.map((d) => WEEKDAY_CODES[d]).join(",")}`);
  if (rule.count) parts.push(`COUNT=${rule.count}`);
  if (rule.until) parts.push(`UNTIL=${formatUntil(rule.until)}`);
  return parts.join(";");
}

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Human summary, e.g. "Every 2 weeks on Friday". */
export function describeRule(rule: Rule): string {
  const unit = { DAILY: "day", WEEKLY: "week", MONTHLY: "month", YEARLY: "year" }[rule.freq];
  let text = rule.interval === 1 ? `Every ${unit}` : `Every ${rule.interval} ${unit}s`;
  if ((rule.freq === "WEEKLY" || rule.freq === "DAILY") && rule.byDay?.length) {
    const days = rule.byDay;
    if (days.length === 5 && [1, 2, 3, 4, 5].every((d) => days.includes(d))) text += " on weekdays";
    else text += ` on ${days.map((d) => DAY_NAMES[d]).join(", ")}`;
  }
  if (rule.count) text += `, ${rule.count} times`;
  if (rule.until) text += `, until ${rule.until.toISOString().slice(0, 10)}`;
  return text;
}

/**
 * Generate occurrence start instants for a series beginning at `dtstart`.
 * Yields in order. Stops at COUNT, UNTIL, `limitEnd` (exclusive) or `max`.
 */
export function* occurrenceStarts(
  dtstart: Date,
  tz: string,
  rule: Rule,
  limitEnd: Date = new Date(8.64e15),
  max = 50_000,
): Generator<Date> {
  const start = toWall(dtstart, tz);
  const time = { hour: start.hour, minute: start.minute, second: start.second };
  let produced = 0;
  const emit = (w: WallTime): Date | null => {
    const at = fromWall({ ...w, ...time }, tz);
    if (at.getTime() < dtstart.getTime()) return null;
    return at;
  };
  const done = (at: Date) =>
    (rule.until && at.getTime() > rule.until.getTime()) || at.getTime() >= limitEnd.getTime();

  for (let step = 0; step < max; step++) {
    const candidates: WallTime[] = [];
    if (rule.freq === "DAILY") {
      const day = addWallDays(start, step * rule.interval);
      // Daily with chosen weekdays: skip the days that aren't picked.
      if (!rule.byDay?.length || rule.byDay.includes(weekdayOf(day.year, day.month, day.day))) candidates.push(day);
    } else if (rule.freq === "WEEKLY") {
      // Weeks are anchored on the Sunday on or before dtstart.
      const weekStart = addWallDays(start, -start.weekday + step * 7 * rule.interval);
      const days = rule.byDay?.length ? rule.byDay : [start.weekday];
      for (const d of days) candidates.push(addWallDays(weekStart, d));
    } else if (rule.freq === "MONTHLY") {
      const monthIndex = start.month - 1 + step * rule.interval;
      const year = start.year + Math.floor(monthIndex / 12);
      const month = (monthIndex % 12) + 1;
      if (start.day <= daysInMonth(year, month)) candidates.push({ ...start, year, month });
    } else {
      const year = start.year + step * rule.interval;
      if (start.day <= daysInMonth(year, start.month)) candidates.push({ ...start, year });
    }
    for (const c of candidates) {
      const at = emit(c);
      if (!at) continue;
      if (done(at)) return;
      yield at;
      produced++;
      if (rule.count && produced >= rule.count) return;
    }
  }
}

/** The weekday (0-6) of a date in a time zone. */
export function weekdayIn(date: Date, tz: string): number {
  const w = toWall(date, tz);
  return weekdayOf(w.year, w.month, w.day);
}
