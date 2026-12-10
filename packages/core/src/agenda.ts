/** Day-by-day agenda lists, for the phone's calendar and Today screens. */
import { addDays, dateKey, startOfDay } from "./tz";
import type { Occurrence } from "./types";

/** Occurrences touching the calendar day that starts at `day` (midnight in tz): all-day first, then by start. */
export function agendaForDay(occurrences: readonly Occurrence[], day: Date, tz: string): Occurrence[] {
  const start = startOfDay(day, tz).getTime();
  const end = addDays(new Date(start), 1, tz).getTime();
  return occurrences
    .filter((o) => {
      const s = o.start.getTime();
      const e = o.end.getTime();
      return s === e ? s >= start && s < end : s < end && e > start;
    })
    .sort(
      (a, b) =>
        Number(b.allDay) - Number(a.allDay) ||
        a.start.getTime() - b.start.getTime() ||
        a.title.localeCompare(b.title),
    );
}

/** How many occurrences land on each day, keyed by dateKey (for month-grid dots). */
export function countByDay(occurrences: readonly Occurrence[], tz: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const o of occurrences) {
    let day = startOfDay(o.start, tz);
    // Multi-day blocks count on every day they cover (end is exclusive).
    for (let i = 0; i < 62; i++) {
      const k = dateKey(day, tz);
      out.set(k, (out.get(k) ?? 0) + 1);
      day = addDays(day, 1, tz);
      if (day.getTime() >= o.end.getTime()) break;
    }
  }
  return out;
}
