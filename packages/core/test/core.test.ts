import { describe, expect, it } from "vitest";
import {
  describeRule,
  expandItems,
  formatRule,
  fromWall,
  clampProgress,
  groupTodos,
  layoutColumns,
  monthGrid,
  occurrenceStarts,
  parseRule,
  planSeriesEdit,
  progressAt,
  resolveTypeColor,
  shownProgress,
  todosForDay,
  startOfWeek,
  toWall,
  type Item,
  type ItemType,
  type ItemWithLinks,
  isOnShownCalendars,
  snapMinutes,
  atMinutes,
} from "../src";

const TZ = "America/Chicago";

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
    calendar_ids: [],
    assignee_ids: [],
    ...over,
  };
}

const wall = (d: Date) => {
  const w = toWall(d, TZ);
  return `${w.year}-${w.month}-${w.day} ${w.hour}:${String(w.minute).padStart(2, "0")}`;
};

describe("time zones", () => {
  it("round-trips wall time", () => {
    const d = fromWall({ year: 2026, month: 12, day: 8, hour: 9, minute: 30, second: 0 }, TZ);
    expect(d.toISOString()).toBe("2026-12-08T15:30:00.000Z");
    expect(wall(d)).toBe("2026-12-8 9:30");
  });
  it("handles the spring-forward gap", () => {
    const d = fromWall({ year: 2026, month: 3, day: 8, hour: 2, minute: 30, second: 0 }, TZ);
    expect(wall(d)).toBe("2026-3-8 3:30");
  });
});

describe("rules", () => {
  it("parses and formats", () => {
    const r = parseRule("FREQ=WEEKLY;INTERVAL=2;BYDAY=FR;COUNT=5");
    expect(r).toMatchObject({ freq: "WEEKLY", interval: 2, byDay: [5], count: 5 });
    expect(formatRule(r)).toBe("FREQ=WEEKLY;INTERVAL=2;BYDAY=FR;COUNT=5");
    expect(describeRule(r)).toBe("Every 2 weeks on Friday, 5 times");
    expect(describeRule(parseRule("FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR"))).toBe("Every week on weekdays");
  });

  it("keeps wall time across DST", () => {
    const start = fromWall({ year: 2026, month: 10, day: 30, hour: 9, minute: 0, second: 0 }, TZ);
    const starts = [...occurrenceStarts(start, TZ, parseRule("FREQ=DAILY;COUNT=4"))];
    expect(starts.map(wall)).toEqual(["2026-10-30 9:00", "2026-10-31 9:00", "2026-11-1 9:00", "2026-11-2 9:00"]);
  });

  it("every other Friday (therapy)", () => {
    const start = fromWall({ year: 2026, month: 12, day: 4, hour: 12, minute: 45, second: 0 }, TZ);
    const starts = [...occurrenceStarts(start, TZ, parseRule("FREQ=WEEKLY;INTERVAL=2;BYDAY=FR;COUNT=3"))];
    expect(starts.map(wall)).toEqual(["2026-12-4 12:45", "2026-12-18 12:45", "2027-1-1 12:45"]);
  });

  it("weekdays work block skips weekends", () => {
    const start = fromWall({ year: 2026, month: 12, day: 9, hour: 8, minute: 0, second: 0 }, TZ); // Wed
    const starts = [...occurrenceStarts(start, TZ, parseRule("FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;COUNT=5"))];
    expect(starts.map(wall)).toEqual([
      "2026-12-9 8:00", "2026-12-10 8:00", "2026-12-11 8:00", "2026-12-14 8:00", "2026-12-15 8:00",
    ]);
  });

  it("daily limited to chosen weekdays", () => {
    const start = fromWall({ year: 2026, month: 12, day: 11, hour: 7, minute: 0, second: 0 }, TZ); // Fri
    const rule = parseRule("FREQ=DAILY;BYDAY=MO,WE,FR;COUNT=4");
    expect(describeRule(rule)).toBe("Every day on Monday, Wednesday, Friday, 4 times");
    const starts = [...occurrenceStarts(start, TZ, rule)];
    expect(starts.map(wall)).toEqual(["2026-12-11 7:00", "2026-12-14 7:00", "2026-12-16 7:00", "2026-12-18 7:00"]);
  });

  it("daily on weekdays skips a weekend start", () => {
    const start = fromWall({ year: 2026, month: 12, day: 12, hour: 9, minute: 0, second: 0 }, TZ); // Sat
    const starts = [...occurrenceStarts(start, TZ, parseRule("FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR;COUNT=2"))];
    expect(starts.map(wall)).toEqual(["2026-12-14 9:00", "2026-12-15 9:00"]);
  });

  it("monthly skips months without the day", () => {
    const start = fromWall({ year: 2027, month: 1, day: 31, hour: 10, minute: 0, second: 0 }, TZ);
    const starts = [...occurrenceStarts(start, TZ, parseRule("FREQ=MONTHLY;COUNT=3"))];
    expect(starts.map(wall)).toEqual(["2027-1-31 10:00", "2027-3-31 10:00", "2027-5-31 10:00"]);
  });

  it("respects UNTIL", () => {
    const start = fromWall({ year: 2026, month: 12, day: 1, hour: 10, minute: 0, second: 0 }, TZ);
    const starts = [...occurrenceStarts(start, TZ, parseRule("FREQ=DAILY;UNTIL=20261203T235959Z"))];
    expect(starts).toHaveLength(3);
  });
});

describe("expandItems", () => {
  const range = {
    start: fromWall({ year: 2026, month: 12, day: 6, hour: 0, minute: 0, second: 0 }, TZ),
    end: fromWall({ year: 2026, month: 12, day: 13, hour: 0, minute: 0, second: 0 }, TZ),
  };

  it("expands a daily block and applies overrides", () => {
    const start = fromWall({ year: 2026, month: 12, day: 1, hour: 9, minute: 0, second: 0 }, TZ);
    const series = item({
      start_at: start.toISOString(),
      end_at: new Date(start.getTime() + 3600e3).toISOString(),
      rrule: "FREQ=DAILY",
    });
    const cancelled = fromWall({ year: 2026, month: 12, day: 8, hour: 9, minute: 0, second: 0 }, TZ);
    const moved = fromWall({ year: 2026, month: 12, day: 9, hour: 9, minute: 0, second: 0 }, TZ);
    const occ = expandItems(
      [series],
      [
        { item_id: "i1", original_start: cancelled.toISOString(), cancelled: true, title: null, notes: null, start_at: null, end_at: null, completed_at: null },
        { item_id: "i1", original_start: moved.toISOString(), cancelled: false, title: "Late start", notes: null, start_at: new Date(moved.getTime() + 2 * 3600e3).toISOString(), end_at: null, completed_at: null },
      ],
      range,
    );
    expect(occ).toHaveLength(6);
    const m = occ.find((o) => o.title === "Late start")!;
    expect(wall(m.start)).toBe("2026-12-9 11:00");
    expect(wall(m.end)).toBe("2026-12-9 12:00");
  });

  it("shows due-only items as due markers and skips undated", () => {
    const due = fromWall({ year: 2026, month: 12, day: 10, hour: 17, minute: 0, second: 0 }, TZ);
    const occ = expandItems([item({ id: "a", due_at: due.toISOString(), is_task: true }), item({ id: "b", is_task: true })], [], range);
    expect(occ).toHaveLength(1);
    expect(occ[0]!.kind).toBe("due");
  });
});

describe("planSeriesEdit", () => {
  const start = fromWall({ year: 2026, month: 12, day: 1, hour: 9, minute: 0, second: 0 }, TZ);
  const series = item({
    start_at: start.toISOString(),
    end_at: new Date(start.getTime() + 3600e3).toISOString(),
    rrule: "FREQ=DAILY;COUNT=10",
  });
  const fourth = fromWall({ year: 2026, month: 12, day: 4, hour: 9, minute: 0, second: 0 }, TZ);

  it("this one -> override", () => {
    const p = planSeriesEdit({ item: series, originalStart: fourth, mode: "this", changes: { title: "x" } });
    expect(p.override).toMatchObject({ item_id: "i1", original_start: fourth.toISOString(), title: "x" });
    expect(p.updateOriginal).toBeNull();
  });

  it("this and following -> split", () => {
    const p = planSeriesEdit({ item: series, originalStart: fourth, mode: "following", changes: { title: "x" } });
    expect(p.updateOriginal).toEqual({ rrule: "FREQ=DAILY;COUNT=3" });
    expect(p.inserts).toHaveLength(1);
    expect(p.inserts[0]!.values).toMatchObject({ title: "x", rrule: "FREQ=DAILY;COUNT=7", start_at: fourth.toISOString() });
  });

  it("next N -> before / changed / after", () => {
    const p = planSeriesEdit({ item: series, originalStart: fourth, mode: "next", n: 2, changes: { title: "x" } });
    expect(p.updateOriginal).toEqual({ rrule: "FREQ=DAILY;COUNT=3" });
    expect(p.inserts).toHaveLength(2);
    expect(p.inserts[0]!.values).toMatchObject({ title: "x", rrule: "FREQ=DAILY;COUNT=2" });
    const sixth = fromWall({ year: 2026, month: 12, day: 6, hour: 9, minute: 0, second: 0 }, TZ);
    expect(p.inserts[1]!.values).toMatchObject({ title: "Work", rrule: "FREQ=DAILY;COUNT=5", start_at: sixth.toISOString() });
  });

  it("following on an open-ended series uses UNTIL", () => {
    const open = { ...series, rrule: "FREQ=DAILY" };
    const p = planSeriesEdit({ item: open, originalStart: fourth, mode: "following", changes: {} });
    expect(p.updateOriginal!.rrule).toMatch(/^FREQ=DAILY;UNTIL=/);
    expect(p.inserts[0]!.values.rrule).toBe("FREQ=DAILY");
  });

  it("following from the first occurrence replaces the series", () => {
    const p = planSeriesEdit({ item: series, originalStart: start, mode: "following", changes: {} });
    expect(p.deleteOriginal).toBe(true);
  });

  it("all -> moves the whole series", () => {
    const p = planSeriesEdit({
      item: series,
      originalStart: fourth,
      mode: "all",
      changes: { start_at: new Date(fourth.getTime() + 3600e3).toISOString(), end_at: new Date(fourth.getTime() + 7200e3).toISOString() },
    });
    expect(p.updateOriginal!.start_at).toBe(new Date(start.getTime() + 3600e3).toISOString());
    expect(p.updateOriginal!.end_at).toBe(new Date(start.getTime() + 7200e3).toISOString());
  });
});

describe("layoutColumns", () => {
  it("puts overlapping blocks side by side", () => {
    const h = 3600e3;
    const slots = layoutColumns([
      { key: "a", start: 0, end: 2 * h },
      { key: "b", start: h, end: 3 * h },
      { key: "c", start: 2 * h, end: 4 * h },
      { key: "d", start: 5 * h, end: 6 * h },
    ]);
    const by = Object.fromEntries(slots.map((s) => [s.key, s]));
    expect(by.a).toMatchObject({ column: 0, columns: 2 });
    expect(by.b).toMatchObject({ column: 1, columns: 2 });
    expect(by.c).toMatchObject({ column: 0, columns: 2 });
    expect(by.d).toMatchObject({ column: 0, columns: 1 });
  });
});

describe("colors", () => {
  const types = new Map<string, ItemType>([
    ["t1", { id: "t1", key: "work", name: "Work", icon: null, default_color: "#2563eb", owner_id: null, sort_order: 1 }],
    ["t2", { id: "t2", key: null, name: "Pickleball", icon: null, default_color: "#00aa00", owner_id: "u2", sort_order: 1 }],
  ]);
  it("uses the viewer's pick, then defaults, else grey unknown", () => {
    expect(resolveTypeColor("t1", "u1", types, new Map([["t1", "#ff0000"]]))).toMatchObject({ color: "#ff0000", unknown: false });
    expect(resolveTypeColor("t1", "u1", types, new Map())).toMatchObject({ color: "#2563eb", unknown: false });
    expect(resolveTypeColor("t2", "u1", types, new Map())).toMatchObject({ color: "#9ca3af", unknown: true });
    expect(resolveTypeColor("t2", "u2", types, new Map())).toMatchObject({ color: "#00aa00", unknown: false });
    expect(resolveTypeColor("missing", "u1", types, new Map())).toMatchObject({ unknown: true });
  });
});

describe("todos", () => {
  it("groups by urgency, nests subtasks, archives old completions", () => {
    const now = new Date("2026-12-09T12:00:00Z");
    const tasks: Item[] = [
      item({ id: "a", is_task: true, urgency: 1 }),
      item({ id: "b", is_task: true, urgency: 1, parent_id: "a" }),
      item({ id: "c", is_task: true }),
      item({ id: "d", is_task: true, urgency: 4, completed_at: "2026-12-08T12:00:00Z" }),
      item({ id: "e", is_task: true, urgency: 4, completed_at: "2026-12-01T12:00:00Z" }),
    ];
    const { groups, archived } = groupTodos(tasks, now, 3);
    expect(groups[0]!.todos.map((t) => t.item.id)).toEqual(["a"]);
    expect(groups[0]!.todos[0]!.children.map((t) => t.item.id)).toEqual(["b"]);
    expect(groups[2]!.todos.map((t) => t.item.id)).toEqual(["c"]);
    expect(groups[3]!.todos.map((t) => t.item.id)).toEqual(["d"]);
    expect(archived.map((t) => t.item.id)).toEqual(["e"]);
  });
});

describe("calendar grid", () => {
  it("week starts on the chosen day", () => {
    const d = fromWall({ year: 2026, month: 12, day: 9, hour: 15, minute: 0, second: 0 }, TZ);
    expect(wall(startOfWeek(d, 0, TZ))).toBe("2026-12-6 0:00");
    expect(wall(startOfWeek(d, 1, TZ))).toBe("2026-12-7 0:00");
  });
  it("month grid matches the Notion reference (Dec 2026 starts Sun Nov 29)", () => {
    const d = fromWall({ year: 2026, month: 12, day: 9, hour: 15, minute: 0, second: 0 }, TZ);
    const g = monthGrid(d, 0, TZ);
    expect(wall(g[0]![0]!)).toBe("2026-11-29 0:00");
    expect(wall(g[5]![6]!)).toBe("2027-1-9 0:00");
  });
});

describe("to-do progress", () => {
  it("clamps and snaps to steps of 5", () => {
    expect(clampProgress(-10)).toBe(0);
    expect(clampProgress(42)).toBe(40);
    expect(clampProgress(43)).toBe(45);
    expect(clampProgress(180)).toBe(100);
    expect(clampProgress(Number.NaN)).toBe(0);
  });

  it("reads progress from a pointer position on the bar", () => {
    expect(progressAt(0, 200)).toBe(0);
    expect(progressAt(100, 200)).toBe(50);
    expect(progressAt(250, 200)).toBe(100);
    expect(progressAt(10, 0)).toBe(0);
  });

  it("shows a finished to-do as full", () => {
    expect(shownProgress({ progress: 30, completed_at: null })).toBe(30);
    expect(shownProgress({ progress: 30, completed_at: "2026-12-08T12:00:00Z" })).toBe(100);
  });
});

describe("calendar filter", () => {
  const hidden = new Set(["fam"]);
  it("hides an item when any of its calendars is switched off", () => {
    expect(isOnShownCalendars(["me", "fam"], hidden)).toBe(false);
    expect(isOnShownCalendars(["me"], hidden)).toBe(true);
    expect(isOnShownCalendars(["me", "fam"], new Set())).toBe(true);
  });
  it("treats calendar-less items as on the fallback calendar", () => {
    expect(isOnShownCalendars([], new Set(["me"]), "me")).toBe(false);
    expect(isOnShownCalendars([], hidden, "me")).toBe(true);
  });
});

describe("todosForDay", () => {
  const tz = "America/Chicago";
  const now = new Date("2026-12-09T18:00:00Z"); // noon in Chicago
  it("keeps only to-dos landing on today, most urgent first", () => {
    const list = todosForDay([
      item({ id: "late", is_task: true, urgency: 3, due_at: "2026-12-10T03:00:00Z" }), // 9pm today
      item({ id: "urgent", is_task: true, urgency: 1, due_at: "2026-12-09T15:00:00Z" }),
      item({ id: "sub", is_task: true, parent_id: "urgent" }),
      item({ id: "tomorrow", is_task: true, due_at: "2026-12-10T15:00:00Z" }),
      item({ id: "yesterday", is_task: true, due_at: "2026-12-08T15:00:00Z" }),
      item({ id: "undated", is_task: true }),
      item({ id: "event", due_at: "2026-12-09T15:00:00Z" }),
      item({ id: "done", is_task: true, urgency: 1, due_at: "2026-12-09T16:00:00Z", completed_at: "2026-12-09T17:00:00Z" }),
    ], now, tz);
    expect(list.map((n) => n.item.id)).toEqual(["urgent", "late", "done"]);
    expect(list[0]!.children.map((c) => c.item.id)).toEqual(["sub"]);
  });
  it("includes repeating to-dos due today", () => {
    const list = todosForDay([
      item({ id: "daily", is_task: true, due_at: "2026-12-01T15:00:00Z", start_at: null, rrule: "FREQ=DAILY", time_zone: tz }),
    ], now, tz);
    expect(list.map((n) => n.item.id)).toEqual(["daily"]);
  });
});

describe("drag helpers", () => {
  it("snaps to 15 minutes within the day", () => {
    expect(snapMinutes(67)).toBe(60);
    expect(snapMinutes(68)).toBe(75);
    expect(snapMinutes(-20)).toBe(0);
    expect(snapMinutes(1500)).toBe(1440);
  });
  it("finds wall-clock times in the zone, across DST", () => {
    const tz = "America/New_York";
    expect(atMinutes(new Date("2026-12-09T05:00:00Z"), 9 * 60 + 30, tz).toISOString()).toBe("2026-12-09T14:30:00.000Z");
    // Nov 1 2026 is the fall-back day: 10am is UTC-5.
    expect(atMinutes(new Date("2026-11-01T04:00:00Z"), 600, tz).toISOString()).toBe("2026-11-01T15:00:00.000Z");
    expect(atMinutes(new Date("2026-12-09T05:00:00Z"), 1440, tz).toISOString()).toBe("2026-12-10T05:00:00.000Z");
  });
});
