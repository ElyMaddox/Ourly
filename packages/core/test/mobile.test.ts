import { describe, expect, it } from "vitest";
import {
  dayAfter,
  formToValues,
  fromInputs,
  initialFormState,
  parseRule,
  toInputDate,
  toInputTime,
  validateForm,
  agendaForDay,
  countByDay,
  widgetPayload,
  type ItemWithLinks,
} from "../src";

const TZ = "America/New_York";

function item(over: Partial<ItemWithLinks> = {}): ItemWithLinks {
  return {
    id: "i1",
    title: "Work",
    notes: null,
    type_id: null,
    is_task: false,
    urgency: null,
    progress: 0,
    start_at: null,
    end_at: null,
    all_day: false,
    due_at: null,
    completed_at: null,
    parent_id: null,
    rrule: null,
    time_zone: TZ,
    created_by: "u1",
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    calendar_ids: ["cal"],
    assignee_ids: [],
    ...over,
  };
}

describe("form inputs", () => {
  it("round-trips dates and times in the given zone", () => {
    const d = new Date("2026-12-10T15:45:00Z");
    expect(toInputDate(d, TZ)).toBe("2026-12-10");
    expect(toInputTime(d, TZ)).toBe("10:45");
    expect(fromInputs("2026-12-10", "10:45", TZ).toISOString()).toBe(d.toISOString());
    expect(dayAfter("2026-12-31", TZ).toISOString()).toBe("2027-01-01T05:00:00.000Z");
  });
});

describe("item form", () => {
  const now = new Date("2026-12-10T15:10:00Z"); // 10:10 in New York

  it("starts a new event at the next half hour on my personal calendar", () => {
    const f = initialFormState({ mode: "create" }, TZ, "personal", now);
    expect([f.startDate, f.startTime, f.endTime]).toEqual(["2026-12-10", "10:30", "11:30"]);
    expect(f.calendarIds).toEqual(["personal"]);
    expect(validateForm(f)).toBe("Give it a title.");
    expect(validateForm({ ...f, title: "x", calendarIds: [] })).toBe("Pick at least one calendar.");
  });

  it("builds a timed block and fixes an end before the start", () => {
    const f = { ...initialFormState({ mode: "create" }, TZ, "p", now), title: " Dentist ", endTime: "09:00" };
    const v = formToValues(f, TZ);
    expect(v.title).toBe("Dentist");
    expect(v.start_at).toBe("2026-12-10T15:30:00.000Z");
    expect(v.end_at).toBe("2026-12-10T16:00:00.000Z");
    expect(v.urgency).toBeNull();
  });

  it("builds an all-day due to-do with a weekly rule", () => {
    const f = {
      ...initialFormState({ mode: "create", when: "due", isTask: true, urgency: 1 }, TZ, "p", now),
      title: "Trash",
      freq: "WEEKLY" as const,
      byDay: [2],
      ends: "after" as const,
      count: 4,
    };
    const v = formToValues(f, TZ);
    expect(v.all_day).toBe(true);
    expect(v.due_at).toBe("2026-12-10T05:00:00.000Z");
    expect(v.urgency).toBe(1);
    const rule = parseRule(v.rrule!);
    expect(rule).toMatchObject({ freq: "WEEKLY", byDay: [2], count: 4 });
  });

  it("an undated to-do drops dates and repeat", () => {
    const f = { ...initialFormState({ mode: "create", when: "none", isTask: true }, TZ, "p", now), title: "Call", freq: "DAILY" as const };
    const v = formToValues(f, TZ);
    expect([v.start_at, v.end_at, v.due_at, v.rrule]).toEqual([null, null, null, null]);
  });

  it("loads an existing item back into the form", () => {
    const it0 = item({ title: "Gym", is_task: true, urgency: 2, due_at: "2026-12-11T22:00:00Z", rrule: "FREQ=DAILY;INTERVAL=2" });
    const f = initialFormState({ mode: "edit", item: it0 }, TZ, "p", now);
    expect([f.when, f.dueDate, f.dueTime, f.freq, f.interval, f.urgency]).toEqual(["due", "2026-12-11", "17:00", "DAILY", 2, 2]);
  });
});

describe("widgetPayload", () => {
  const now = new Date("2026-12-10T15:00:00Z");
  it("lists each day's to-dos with time and urgency color", () => {
    const p = widgetPayload(
      [
        item({ id: "a", is_task: true, urgency: 1, title: "Pay rent", due_at: "2026-12-10T22:30:00Z" }),
        item({ id: "b", is_task: true, title: "Groceries", due_at: "2026-12-11T05:00:00Z", all_day: true }),
        item({ id: "c", is_task: true, title: "Sub", parent_id: "a" }),
      ],
      now,
      TZ,
      [],
      3,
    );
    expect(p.days.map((d) => d.date)).toEqual(["2026-12-10", "2026-12-11", "2026-12-12"]);
    expect(p.days[0]!.todos).toEqual([
      { id: "a", title: "Pay rent", color: "#dc2626", done: false, time: "5:30 PM", subtasks: 1 },
    ]);
    expect(p.days[1]!.todos.map((t) => [t.title, t.time])).toEqual([["Groceries", ""]]);
    expect(p.days[2]!.todos).toEqual([]);
  });

  it("marks a repeating to-do done only on the day it was ticked", () => {
    const daily = item({ id: "d", is_task: true, title: "Meds", due_at: "2026-12-01T14:00:00Z", rrule: "FREQ=DAILY" });
    const p = widgetPayload(
      [daily],
      now,
      TZ,
      [{ item_id: "d", original_start: "2026-12-10T14:00:00.000Z", cancelled: false, title: null, notes: null, start_at: null, end_at: null, completed_at: "2026-12-10T14:05:00Z" }],
      2,
    );
    expect(p.days.map((d) => d.todos.map((t) => [t.done, t.time]))).toEqual([[[true, "9:00 AM"]], [[false, "9:00 AM"]]]);
  });
});

describe("agenda", () => {
  const tz = TZ;
  const mk = (id: string, start: string, end: string, allDay = false) => ({
    key: id,
    item: item({ id }),
    title: id,
    start: new Date(start),
    end: new Date(end),
    originalStart: new Date(start),
    kind: start === end ? ("due" as const) : ("block" as const),
    allDay,
    completedAt: null,
    recurring: false,
  });
  const occ = [
    mk("late", "2026-12-10T20:00:00Z", "2026-12-10T21:00:00Z"),
    mk("early", "2026-12-10T14:00:00Z", "2026-12-10T15:00:00Z"),
    mk("allday", "2026-12-10T05:00:00Z", "2026-12-12T05:00:00Z", true),
    mk("due", "2026-12-10T22:00:00Z", "2026-12-10T22:00:00Z"),
    mk("tomorrow", "2026-12-11T14:00:00Z", "2026-12-11T15:00:00Z"),
  ];
  it("lists a day's items, all-day first", () => {
    const day = new Date("2026-12-10T05:00:00Z");
    expect(agendaForDay(occ, day, tz).map((o) => o.key)).toEqual(["allday", "early", "late", "due"]);
    expect(agendaForDay(occ, new Date("2026-12-11T12:00:00Z"), tz).map((o) => o.key)).toEqual(["allday", "tomorrow"]);
  });
  it("counts multi-day items on every day", () => {
    const counts = countByDay(occ, tz);
    expect(counts.get("2026-12-10")).toBe(4);
    expect(counts.get("2026-12-11")).toBe(2);
    expect(counts.get("2026-12-12")).toBeUndefined();
  });
});
