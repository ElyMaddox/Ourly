import { describe, expect, it } from "vitest";
import {
  defaultReminderMinutes,
  dueReminders,
  expandItems,
  reminderAnchor,
  reminderLabel,
  reminderMessage,
  reminderOptions,
  type ItemWithLinks,
  type Reminder,
} from "../src";

const TZ = "America/New_York";

function item(over: Partial<ItemWithLinks> = {}): ItemWithLinks {
  return {
    id: "i1",
    title: "Dentist",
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
    calendar_ids: [],
    assignee_ids: [],
    ...over,
  };
}

const rem = (minutes: number, itemId = "i1", id = `r${minutes}`): Reminder => ({ id, item_id: itemId, user_id: "u1", minutes_before: minutes });
const occ = (i: ItemWithLinks) => expandItems([i], [], { start: new Date("2026-01-01Z"), end: new Date("2028-01-01Z") })[0]!;

// 3:00 PM New York on Dec 15 2026 (EST, UTC-5)
const event = item({ start_at: "2026-12-15T20:00:00Z", end_at: "2026-12-15T21:00:00Z" });

describe("reminderAnchor", () => {
  it("is the start of a timed event", () => {
    expect(reminderAnchor(occ(event)).toISOString()).toBe("2026-12-15T20:00:00.000Z");
  });
  it("is 9 AM local for all-day events and date-only to-dos", () => {
    const allDay = item({ all_day: true, start_at: "2026-12-15T05:00:00Z", end_at: "2026-12-16T05:00:00Z" });
    expect(reminderAnchor(occ(allDay)).toISOString()).toBe("2026-12-15T14:00:00.000Z");
    const todo = item({ is_task: true, all_day: true, due_at: "2026-12-15T05:00:00Z" });
    expect(reminderAnchor(occ(todo)).toISOString()).toBe("2026-12-15T14:00:00.000Z");
  });
  it("is the due time of a timed to-do", () => {
    const todo = item({ is_task: true, due_at: "2026-12-15T22:30:00Z" });
    expect(reminderAnchor(occ(todo)).toISOString()).toBe("2026-12-15T22:30:00.000Z");
  });
});

describe("dueReminders", () => {
  const run = (items: ItemWithLinks[], reminders: Reminder[], nowIso: string, windowMin = 5, overrides = []) => {
    const now = new Date(nowIso);
    return dueReminders({ items, reminders, overrides, now, since: new Date(now.getTime() - windowMin * 60_000) });
  };

  it("fires in the window and not before or after", () => {
    expect(run([event], [rem(15)], "2026-12-15T19:44:00Z")).toHaveLength(0);
    expect(run([event], [rem(15)], "2026-12-15T19:45:00Z")).toHaveLength(1);
    expect(run([event], [rem(15)], "2026-12-15T19:49:59Z")).toHaveLength(1);
    expect(run([event], [rem(15)], "2026-12-15T19:50:01Z")).toHaveLength(0);
  });

  it("handles several reminders and long lead times", () => {
    const got = run([event], [rem(0), rem(10080)], "2026-12-08T20:01:00Z");
    expect(got.map((d) => d.reminder.minutes_before)).toEqual([10080]);
  });

  it("fires on every occurrence of a repeating event, across DST", () => {
    const weekly = item({ start_at: "2026-03-01T15:00:00Z", end_at: "2026-03-01T16:00:00Z", rrule: "FREQ=WEEKLY" });
    // Mar 8 2026 is after the DST switch: 10 AM EDT = 14:00Z; 30 min before = 13:30Z.
    const got = run([weekly], [rem(30)], "2026-03-08T13:31:00Z");
    expect(got).toHaveLength(1);
    expect(got[0]!.anchor.toISOString()).toBe("2026-03-08T14:00:00.000Z");
  });

  it("skips finished to-dos and cancelled occurrences", () => {
    const todo = item({ is_task: true, due_at: "2026-12-15T20:00:00Z", completed_at: "2026-12-14T00:00:00Z" });
    expect(run([todo], [rem(0)], "2026-12-15T20:00:00Z")).toHaveLength(0);
    const daily = item({ start_at: "2026-12-01T20:00:00Z", end_at: "2026-12-01T21:00:00Z", rrule: "FREQ=DAILY" });
    const cancelled = [{ item_id: "i1", original_start: "2026-12-15T20:00:00Z", cancelled: true, title: null, notes: null, start_at: null, end_at: null, completed_at: null }];
    expect(run([daily], [rem(0)], "2026-12-15T20:00:00Z", 5, cancelled as never)).toHaveLength(0);
    expect(run([daily], [rem(0)], "2026-12-16T20:00:00Z", 5, cancelled as never)).toHaveLength(1);
  });

  it("ignores items with no reminders and undated to-dos", () => {
    expect(run([event, item({ id: "i2", is_task: true })], [rem(0, "i2")], "2026-12-15T20:00:00Z")).toHaveLength(0);
  });
});

describe("labels and messages", () => {
  it("lists different choices for timed and day-only items", () => {
    expect(reminderOptions(true)[0]!.label).toBe("At the time");
    expect(reminderOptions(false)[0]!.label).toBe("On the day (9 AM)");
    expect(reminderLabel(45, true)).toBe("45 minutes before");
    expect(reminderLabel(4320, false)).toBe("3 days before (9 AM)");
  });

  it("describes the event in the viewer's time zone", () => {
    expect(reminderMessage(occ(event), TZ, new Date("2026-12-15T19:45:00Z"))).toEqual({ title: "Dentist", body: "Starts today at 3:00 PM" });
    expect(reminderMessage(occ(event), TZ, new Date("2026-12-14T20:00:00Z")).body).toBe("Starts tomorrow at 3:00 PM");
    expect(reminderMessage(occ(event), TZ, new Date("2026-12-15T20:00:00Z")).body).toBe("Starting now");
    const todo = item({ is_task: true, all_day: true, due_at: "2026-12-15T05:00:00Z" });
    expect(reminderMessage(occ(todo), TZ, new Date("2026-12-15T14:00:00Z")).body).toBe("Due today");
    expect(reminderMessage(occ(todo), TZ, new Date("2026-12-08T14:00:00Z")).body).toBe("Due on Tue, Dec 15");
  });
});

describe("defaultReminderMinutes", () => {
  it("gives dated to-dos and appointments a reminder 1 hour before", () => {
    expect(defaultReminderMinutes({ isTask: true, typeKey: null, hasDate: true, timed: true })).toEqual([60]);
    expect(defaultReminderMinutes({ isTask: false, typeKey: "appointment", hasDate: true, timed: true })).toEqual([60]);
  });
  it("uses 9 AM on the day for items with no time", () => {
    expect(defaultReminderMinutes({ isTask: true, typeKey: null, hasDate: true, timed: false })).toEqual([0]);
  });
  it("leaves other events and undated to-dos alone", () => {
    expect(defaultReminderMinutes({ isTask: false, typeKey: "work", hasDate: true, timed: true })).toEqual([]);
    expect(defaultReminderMinutes({ isTask: true, typeKey: null, hasDate: false, timed: false })).toEqual([]);
  });
});
