/**
 * Push reminders for events and to-dos.
 *
 * A reminder belongs to one person and one item and says how many minutes
 * before the item it fires. For a timed event that is before its start; for a
 * to-do with a due time, before the due time. Items with no time of day (all-day
 * events, to-dos due "any time") are anchored at 9:00 AM on their day in the
 * item's time zone, so "0" means "9 AM on the day" and "1440" means "9 AM the
 * day before". Repeating items get the reminder on every occurrence.
 */
import { expandItems } from "./expand";
import { fromWall, toWall } from "./tz";
import type { ItemWithLinks, Occurrence, OccurrenceOverride } from "./types";

export interface Reminder {
  id: string;
  item_id: string;
  user_id: string;
  minutes_before: number;
}

/** Hour (local) that day-only items are reminded at. */
export const DAY_REMINDER_HOUR = 9;
/** Largest minutes_before the database allows (4 weeks). */
export const MAX_REMINDER_MINUTES = 40320;

export interface ReminderOption {
  minutes: number;
  label: string;
}

const TIMED_OPTIONS: ReminderOption[] = [
  { minutes: 0, label: "At the time" },
  { minutes: 5, label: "5 minutes before" },
  { minutes: 10, label: "10 minutes before" },
  { minutes: 15, label: "15 minutes before" },
  { minutes: 30, label: "30 minutes before" },
  { minutes: 60, label: "1 hour before" },
  { minutes: 120, label: "2 hours before" },
  { minutes: 1440, label: "1 day before" },
  { minutes: 2880, label: "2 days before" },
  { minutes: 10080, label: "1 week before" },
];

const DAY_OPTIONS: ReminderOption[] = [
  { minutes: 0, label: "On the day (9 AM)" },
  { minutes: 1440, label: "1 day before (9 AM)" },
  { minutes: 2880, label: "2 days before (9 AM)" },
  { minutes: 10080, label: "1 week before (9 AM)" },
];

/** Choices for the editor. `timed` = the item has a time of day. */
export function reminderOptions(timed: boolean): ReminderOption[] {
  return timed ? TIMED_OPTIONS : DAY_OPTIONS;
}

/** Human label for a reminder, including ones not in the preset list. */
export function reminderLabel(minutes: number, timed: boolean): string {
  const preset = reminderOptions(timed).find((o) => o.minutes === minutes);
  if (preset) return preset.label;
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  let text: string;
  if (minutes === 0) text = timed ? "At the time" : "On the day";
  else if (minutes % 10080 === 0) text = `${plural(minutes / 10080, "week")} before`;
  else if (minutes % 1440 === 0) text = `${plural(minutes / 1440, "day")} before`;
  else if (minutes % 60 === 0) text = `${plural(minutes / 60, "hour")} before`;
  else text = `${plural(minutes, "minute")} before`;
  return timed ? text : `${text} (9 AM)`;
}

/** Item types whose events get a reminder automatically. */
export const AUTO_REMINDER_TYPE_KEYS = ["appointment"];
/** Lead time of the automatic reminder for timed items. */
export const AUTO_REMINDER_MINUTES = 60;

/**
 * Reminders a new item starts with: dated to-dos and Appointment events get one
 * 1 hour before (9 AM on the day for items with no time). The database adds the
 * same default for items made outside the editor (see the auto_reminders migration).
 */
export function defaultReminderMinutes(args: { isTask: boolean; typeKey: string | null | undefined; hasDate: boolean; timed: boolean }): number[] {
  if (!args.hasDate) return [];
  if (!args.isTask && !AUTO_REMINDER_TYPE_KEYS.includes(args.typeKey ?? "")) return [];
  return [args.timed ? AUTO_REMINDER_MINUTES : 0];
}

/** True when the occurrence has a time of day (reminders count back from it). */
export function isTimed(o: Pick<Occurrence, "allDay">): boolean {
  return !o.allDay;
}

/** The instant reminders for this occurrence count back from. */
export function reminderAnchor(o: Occurrence): Date {
  if (isTimed(o)) return o.start;
  const tz = o.item.time_zone || "UTC";
  const w = toWall(o.start, tz);
  return fromWall({ year: w.year, month: w.month, day: w.day, hour: DAY_REMINDER_HOUR, minute: 0, second: 0 }, tz);
}

export function reminderFireAt(o: Occurrence, minutesBefore: number): Date {
  return new Date(reminderAnchor(o).getTime() - minutesBefore * 60_000);
}

export interface DueReminder {
  reminder: Reminder;
  occurrence: Occurrence;
  /** Anchor instant of the occurrence; with reminder id, the delivery's unique key. */
  anchor: Date;
  fireAt: Date;
}

/**
 * Reminders whose fire time falls in (since, now]. Finished to-dos and
 * cancelled occurrences are skipped, and so is anything whose anchor is more
 * than `since` in the past (a late run doesn't nag about things already over).
 */
export function dueReminders(args: {
  reminders: Reminder[];
  items: ItemWithLinks[];
  overrides: OccurrenceOverride[];
  since: Date;
  now: Date;
}): DueReminder[] {
  const { reminders, items, overrides, since, now } = args;
  const byItem = new Map<string, Reminder[]>();
  for (const r of reminders) {
    const list = byItem.get(r.item_id);
    if (list) list.push(r);
    else byItem.set(r.item_id, [r]);
  }
  const withReminders = items.filter((i) => byItem.has(i.id));
  if (!withReminders.length) return [];
  const maxBefore = Math.max(...reminders.map((r) => r.minutes_before));
  // Anchors that could fire in the window: up to maxBefore after it, plus a day
  // because day-only items anchor at 9 AM, after their midnight start.
  const occurrences = expandItems(withReminders, overrides, {
    start: new Date(since.getTime() - 864e5),
    end: new Date(now.getTime() + (maxBefore + 1) * 60_000 + 864e5),
  });

  const out: DueReminder[] = [];
  for (const o of occurrences) {
    if (o.completedAt) continue;
    const anchor = reminderAnchor(o);
    for (const r of byItem.get(o.item.id) ?? []) {
      const fireAt = new Date(anchor.getTime() - r.minutes_before * 60_000);
      if (fireAt.getTime() <= since.getTime() || fireAt.getTime() > now.getTime()) continue;
      out.push({ reminder: r, occurrence: o, anchor, fireAt });
    }
  }
  return out.sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime());
}

/** Notification text for a reminder, with times shown in the viewer's time zone. */
export function reminderMessage(o: Occurrence, viewerTz: string, now: Date): { title: string; body: string } {
  const timed = isTimed(o);
  const time = new Intl.DateTimeFormat("en-US", { timeZone: viewerTz, hour: "numeric", minute: "2-digit" }).format(o.start);
  const sameDay = (a: Date, b: Date) => {
    const x = toWall(a, viewerTz);
    const y = toWall(b, viewerTz);
    return x.year === y.year && x.month === y.month && x.day === y.day;
  };
  let day: string;
  if (sameDay(o.start, now)) day = "today";
  else if (sameDay(o.start, new Date(now.getTime() + 864e5))) day = "tomorrow";
  else {
    day = new Intl.DateTimeFormat("en-US", {
      timeZone: timed ? viewerTz : o.item.time_zone || viewerTz,
      weekday: "short",
      month: "short",
      day: "numeric",
    }).format(timed ? o.start : reminderAnchor(o));
    day = `on ${day}`;
  }
  const due = o.kind === "due";
  let body: string;
  if (timed) {
    const startsNow = Math.abs(o.start.getTime() - now.getTime()) < 60_000;
    if (startsNow) body = due ? "Due now" : "Starting now";
    else if (o.start.getTime() < now.getTime()) body = due ? `Was due at ${time}` : `Started at ${time}`;
    else body = `${due ? "Due" : "Starts"} ${day} at ${time}`;
  } else {
    body = due ? `Due ${day}` : `All day ${day}`;
  }
  return { title: o.title, body };
}
