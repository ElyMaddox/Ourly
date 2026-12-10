/**
 * What the iPhone home-screen widget shows: the "Due today" list for each of
 * the next few days, so the widget still has the right list after midnight
 * even if the app hasn't been opened since. The app writes this as JSON into
 * the shared App Group; the SwiftUI widget only reads and draws it.
 */
import { formatTime } from "./calendar";
import { occurrenceOnDay, todosForDay } from "./todos";
import { addDays, dateKey, startOfDay } from "./tz";
import type { ItemWithLinks, OccurrenceOverride } from "./types";
import { urgencyInfo } from "./urgency";

export interface WidgetTodo {
  id: string;
  title: string;
  /** Urgency color, "#rrggbb". */
  color: string;
  done: boolean;
  /** "3:30 PM" when it has a time that day, "" for all-day or undated. */
  time: string;
  subtasks: number;
}

export interface WidgetDay {
  /** "YYYY-MM-DD" in the viewer's time zone. */
  date: string;
  todos: WidgetTodo[];
}

export interface WidgetPayload {
  version: 1;
  updatedAt: string;
  timeZone: string;
  days: WidgetDay[];
}

/**
 * Lists for `days` days starting today; at most `perDay` to-dos each (open
 * first). `overrides` are the repeating to-dos' per-day check-offs, so a
 * daily to-do shows done only on the days it was ticked.
 */
export function widgetPayload(
  tasks: ItemWithLinks[],
  now: Date,
  tz: string,
  overrides: OccurrenceOverride[] = [],
  days = 7,
  perDay = 12,
): WidgetPayload {
  const out: WidgetDay[] = [];
  let day = startOfDay(now, tz);
  for (let i = 0; i < days; i++) {
    // Noon keeps us safely inside the day across DST changes.
    const probe = new Date(day.getTime() + 12 * 3600e3);
    const todos = todosForDay(tasks, probe, tz).map((n) => {
      const it = n.item;
      const occ = it.rrule ? occurrenceOnDay(it, overrides, probe, tz) : null;
      const at = occ
        ? occ.allDay ? null : occ.start
        : it.due_at && !it.all_day ? new Date(it.due_at) : it.start_at && !it.all_day ? new Date(it.start_at) : null;
      return {
        id: it.id,
        title: occ?.title ?? it.title,
        color: urgencyInfo(it.urgency).color,
        done: occ ? !!occ.completedAt : !!it.completed_at,
        time: at && dateKey(at, tz) === dateKey(day, tz) ? formatTime(at, tz) : "",
        subtasks: n.children.length,
      };
    });
    // Open first (todosForDay only knows series-level completion).
    todos.sort((a, b) => Number(a.done) - Number(b.done));
    out.push({ date: dateKey(day, tz), todos: todos.slice(0, perDay) });
    day = addDays(day, 1, tz);
  }
  return { version: 1, updatedAt: now.toISOString(), timeZone: tz, days: out };
}
