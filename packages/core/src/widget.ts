/**
 * What the iPhone home-screen widget shows: the "Due today" list for each of
 * the next few days, so the widget still has the right list after midnight
 * even if the app hasn't been opened since. The app writes this as JSON into
 * the shared App Group; the SwiftUI widget only reads and draws it.
 */
import { formatTime } from "./calendar";
import { todosForDay } from "./todos";
import { addDays, dateKey, startOfDay } from "./tz";
import type { ItemWithLinks } from "./types";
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

/** Lists for `days` days starting today; at most `perDay` to-dos each (open first). */
export function widgetPayload(
  tasks: ItemWithLinks[],
  now: Date,
  tz: string,
  days = 7,
  perDay = 12,
): WidgetPayload {
  const out: WidgetDay[] = [];
  let day = startOfDay(now, tz);
  for (let i = 0; i < days; i++) {
    // Noon keeps us safely inside the day across DST changes.
    const probe = new Date(day.getTime() + 12 * 3600e3);
    const list = todosForDay(tasks, probe, tz).slice(0, perDay);
    out.push({
      date: dateKey(day, tz),
      todos: list.map((n) => {
        const it = n.item;
        const at = it.due_at && !it.all_day ? new Date(it.due_at) : it.start_at && !it.all_day ? new Date(it.start_at) : null;
        return {
          id: it.id,
          title: it.title,
          color: urgencyInfo(it.urgency).color,
          done: !!it.completed_at,
          time: at && !it.rrule && dateKey(at, tz) === dateKey(day, tz) ? formatTime(at, tz) : "",
          subtasks: n.children.length,
        };
      }),
    });
    day = addDays(day, 1, tz);
  }
  return { version: 1, updatedAt: now.toISOString(), timeZone: tz, days: out };
}
