/**
 * The item editor's form model, shared by web and iPhone. Dates and times are
 * held as "YYYY-MM-DD" / "HH:MM" strings read in the viewer's time zone, the
 * same shape HTML date/time inputs use, so any UI can bind to them.
 */
import type { Occurrence } from "./types";
import { formatRule, parseRule, type Rule } from "./recurrence";
import { clampProgress } from "./todos";
import { fromWall, toWall } from "./tz";
import type { Item, ItemWithLinks, UrgencyLevel } from "./types";

const pad = (n: number) => String(n).padStart(2, "0");

/** "YYYY-MM-DD" for a date input, in tz. */
export function toInputDate(d: Date, tz: string): string {
  const w = toWall(d, tz);
  return `${w.year}-${pad(w.month)}-${pad(w.day)}`;
}

/** "HH:MM" for a time input, in tz. */
export function toInputTime(d: Date, tz: string): string {
  const w = toWall(d, tz);
  return `${pad(w.hour)}:${pad(w.minute)}`;
}

/** Instant from date + time inputs, read in tz. */
export function fromInputs(date: string, time: string, tz: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = (time || "00:00").split(":").map(Number);
  return fromWall({ year: y!, month: m!, day: d!, hour: hh ?? 0, minute: mm ?? 0, second: 0 }, tz);
}

/** Midnight after the given date input, in tz. */
export function dayAfter(date: string, tz: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const next = new Date(Date.UTC(y!, m! - 1, d! + 1));
  return fromWall(
    { year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: next.getUTCDate(), hour: 0, minute: 0, second: 0 },
    tz,
  );
}

export type FormWhen = "block" | "due" | "none";
export type FormFreq = "NONE" | Rule["freq"];
export type FormEnds = "never" | "on" | "after";

export interface ItemFormState {
  title: string;
  notes: string;
  typeId: string;
  isTask: boolean;
  urgency: UrgencyLevel;
  progress: number;
  when: FormWhen;
  allDay: boolean;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  dueDate: string;
  /** "" = all day. */
  dueTime: string;
  freq: FormFreq;
  interval: number;
  byDay: number[];
  ends: FormEnds;
  untilDate: string;
  count: number;
  calendarIds: string[];
  assigneeIds: string[];
}

export type FormTarget =
  | { mode: "create"; start?: Date; end?: Date; allDay?: boolean; when?: FormWhen; isTask?: boolean; urgency?: UrgencyLevel }
  | { mode: "edit"; item: ItemWithLinks; occurrence?: Occurrence; focusSchedule?: boolean };

/** Round up to the next half hour. */
export function nextHalfHour(now: Date): Date {
  return new Date(Math.ceil(now.getTime() / (30 * 60_000)) * 30 * 60_000);
}

export function initialFormState(
  target: FormTarget,
  tz: string,
  personalCalendarId: string | undefined,
  now = new Date(),
): ItemFormState {
  const rounded = nextHalfHour(now);
  if (target.mode === "create") {
    const start = target.start ?? rounded;
    const end = target.end ?? new Date(start.getTime() + 3600e3);
    const allDay = !!target.allDay;
    return {
      title: "",
      notes: "",
      typeId: "",
      isTask: !!target.isTask,
      urgency: target.urgency ?? 3,
      progress: 0,
      when: target.when ?? "block",
      allDay,
      startDate: toInputDate(start, tz),
      startTime: toInputTime(start, tz),
      endDate: toInputDate(allDay ? new Date(end.getTime() - 1) : end, tz),
      endTime: toInputTime(end, tz),
      dueDate: toInputDate(start, tz),
      dueTime: "",
      freq: "NONE",
      interval: 1,
      byDay: [],
      ends: "never",
      untilDate: "",
      count: 10,
      calendarIds: personalCalendarId ? [personalCalendarId] : [],
      assigneeIds: [],
    };
  }
  const { item, occurrence } = target;
  const start = occurrence?.start ?? (item.start_at ? new Date(item.start_at) : rounded);
  const end = occurrence?.end ?? (item.end_at ? new Date(item.end_at) : new Date(start.getTime() + 3600e3));
  const due = occurrence && occurrence.kind === "due" ? occurrence.start : item.due_at ? new Date(item.due_at) : null;
  let rule: Rule | null = null;
  try {
    rule = item.rrule ? parseRule(item.rrule) : null;
  } catch {
    rule = null;
  }
  const when: FormWhen = target.focusSchedule ? "block" : item.start_at ? "block" : item.due_at ? "due" : "none";
  return {
    title: occurrence?.title ?? item.title,
    notes: item.notes ?? "",
    typeId: item.type_id ?? "",
    isTask: item.is_task,
    urgency: item.urgency ?? 3,
    progress: item.progress ?? 0,
    when,
    allDay: item.all_day,
    startDate: toInputDate(start, tz),
    startTime: toInputTime(start, tz),
    endDate: toInputDate(item.all_day ? new Date(end.getTime() - 1) : end, tz),
    endTime: toInputTime(end, tz),
    dueDate: toInputDate(due ?? start, tz),
    dueTime: due && !item.all_day ? toInputTime(due, tz) : "",
    freq: rule?.freq ?? "NONE",
    interval: rule?.interval ?? 1,
    byDay: rule?.byDay ?? [],
    ends: rule?.count ? "after" : rule?.until ? "on" : "never",
    untilDate: rule?.until ? toInputDate(rule.until, tz) : "",
    count: rule?.count ?? 10,
    calendarIds: item.calendar_ids,
    assigneeIds: item.assignee_ids,
  };
}

export type ItemFormValues = Pick<
  Item,
  "title" | "notes" | "type_id" | "is_task" | "urgency" | "progress" | "time_zone" | "start_at" | "end_at" | "due_at" | "all_day" | "rrule"
>;

/** Why the form can't be saved yet, or null when it can. */
export function validateForm(f: ItemFormState): string | null {
  if (!f.title.trim()) return "Give it a title.";
  if (!f.calendarIds.length) return "Pick at least one calendar.";
  return null;
}

/** Row values for the form. Ends before starts are pushed to start + 30 minutes. */
export function formToValues(f: ItemFormState, tz: string): ItemFormValues {
  const v: ItemFormValues = {
    title: f.title.trim(),
    notes: f.notes.trim() || null,
    type_id: f.typeId || null,
    is_task: f.isTask,
    urgency: f.isTask ? f.urgency : null,
    progress: f.isTask ? clampProgress(f.progress) : 0,
    time_zone: tz,
    start_at: null,
    end_at: null,
    due_at: null,
    all_day: false,
    rrule: null,
  };
  if (f.when === "block") {
    if (f.allDay) {
      v.all_day = true;
      v.start_at = fromInputs(f.startDate, "00:00", tz).toISOString();
      v.end_at = dayAfter(f.endDate < f.startDate ? f.startDate : f.endDate, tz).toISOString();
    } else {
      const s = fromInputs(f.startDate, f.startTime, tz);
      let e = fromInputs(f.endDate, f.endTime, tz);
      if (e.getTime() <= s.getTime()) e = new Date(s.getTime() + 30 * 60_000);
      v.start_at = s.toISOString();
      v.end_at = e.toISOString();
    }
  } else if (f.when === "due") {
    v.all_day = !f.dueTime;
    v.due_at = fromInputs(f.dueDate, f.dueTime || "00:00", tz).toISOString();
  }
  if (f.when !== "none" && f.freq !== "NONE") {
    const byDay = (f.freq === "WEEKLY" || f.freq === "DAILY") && f.byDay.length ? f.byDay : undefined;
    v.rrule = formatRule({
      freq: f.freq,
      interval: Math.max(1, f.interval),
      byDay,
      count: f.ends === "after" ? Math.max(1, f.count) : undefined,
      until: f.ends === "on" && f.untilDate ? dayAfter(f.untilDate, tz) : undefined,
    });
  }
  return v;
}
