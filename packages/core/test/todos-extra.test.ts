import { describe, expect, it } from "vitest";
import { nextOpenOccurrence, occurrenceOnDay, overdueTodos, type ItemWithLinks, type OccurrenceOverride } from "../src";

const tz = "America/Chicago";
const now = new Date("2026-12-09T18:00:00Z"); // noon Dec 9 in Chicago

function task(over: Partial<ItemWithLinks>): ItemWithLinks {
  return {
    id: "x", title: "T", notes: null, type_id: null, is_task: true, urgency: 3, progress: 0,
    start_at: null, end_at: null, all_day: false, due_at: null, completed_at: null, parent_id: null,
    rrule: null, time_zone: tz, created_by: "u1", created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z",
    calendar_ids: [], assignee_ids: [],
    ...over,
  } as ItemWithLinks;
}

describe("overdueTodos", () => {
  it("lists open one-off to-dos due before today, oldest first", () => {
    const list = overdueTodos([
      task({ id: "yesterday", due_at: "2026-12-08T15:00:00Z" }),
      task({ id: "lastweek", due_at: "2026-12-02T15:00:00Z" }),
      task({ id: "block", start_at: "2026-12-07T15:00:00Z", end_at: "2026-12-07T16:00:00Z" }),
      task({ id: "earlytoday", due_at: "2026-12-09T07:00:00Z" }), // 1am today: not overdue yet
      task({ id: "done", due_at: "2026-12-08T15:00:00Z", completed_at: "2026-12-08T16:00:00Z" }),
      task({ id: "daily", due_at: "2026-12-01T15:00:00Z", rrule: "FREQ=DAILY" }),
      task({ id: "undated" }),
      task({ id: "event", is_task: false, due_at: "2026-12-08T15:00:00Z" }),
      task({ id: "sub", parent_id: "yesterday", due_at: "2026-12-01T15:00:00Z" }),
    ], now, tz);
    expect(list.map((n) => n.item.id)).toEqual(["lastweek", "block", "yesterday"]);
    expect(list[2]!.children.map((c) => c.item.id)).toEqual(["sub"]);
  });
});

describe("repeating to-do occurrences", () => {
  const daily = task({ id: "d", rrule: "FREQ=DAILY", start_at: "2026-12-01T14:00:00Z", end_at: "2026-12-01T14:15:00Z" }); // 8:00 Chicago
  const done = (iso: string): OccurrenceOverride =>
    ({ item_id: "d", original_start: iso, completed_at: "2026-12-09T15:00:00Z", cancelled: false, title: null, start_at: null, end_at: null }) as OccurrenceOverride;

  it("shows today's occurrence while it is open", () => {
    expect(nextOpenOccurrence(daily, [], now, tz)?.start.toISOString()).toBe("2026-12-09T14:00:00.000Z");
  });
  it("moves on to tomorrow once today's is checked off", () => {
    const o = [done("2026-12-09T14:00:00.000Z")];
    expect(nextOpenOccurrence(daily, o, now, tz)?.start.toISOString()).toBe("2026-12-10T14:00:00.000Z");
    expect(occurrenceOnDay(daily, o, now, tz)?.completedAt).not.toBeNull();
  });
  it("ignores other items' overrides and one-off items", () => {
    const other = { ...done("2026-12-09T14:00:00.000Z"), item_id: "zzz" };
    expect(nextOpenOccurrence(daily, [other], now, tz)?.start.toISOString()).toBe("2026-12-09T14:00:00.000Z");
    expect(nextOpenOccurrence(task({ due_at: "2026-12-09T15:00:00Z" }), [], now, tz)).toBeNull();
  });
  it("returns null once a counted series is used up", () => {
    const short = { ...daily, rrule: "FREQ=DAILY;COUNT=2" };
    expect(nextOpenOccurrence(short, [], now, tz)).toBeNull();
  });
});
