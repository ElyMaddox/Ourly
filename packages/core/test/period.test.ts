import { describe, expect, it } from "vitest";
import {
  APP_TABS,
  cycleLengths,
  cycleMarks,
  cycleNow,
  cycleStats,
  DEFAULT_CYCLE_LENGTH,
  findPeriods,
  isEmptyPeriodDay,
  monthWeeks,
  setTabHidden,
  shiftCycleMonth,
  shortDay,
  tabForPath,
  topSymptoms,
  visibleTabs,
  type PeriodFlow,
} from "../src";
import { addDaysToKey } from "../src/budget";

const bleed = (start: string, n: number, flow: PeriodFlow = "medium") =>
  Array.from({ length: n }, (_, i) => ({ day: addDaysToKey(start, i), flow }));

describe("findPeriods", () => {
  it("groups consecutive bleeding days and bridges a one-day gap", () => {
    const days = [...bleed("2026-10-01", 3), { day: "2026-10-05", flow: "light" as const }, ...bleed("2026-10-29", 5)];
    expect(findPeriods(days)).toEqual([
      { start: "2026-10-01", end: "2026-10-05", length: 5 },
      { start: "2026-10-29", end: "2026-11-02", length: 5 },
    ]);
  });

  it("ignores spotting and symptom-only days", () => {
    expect(findPeriods([{ day: "2026-10-01", flow: "spotting" }, { day: "2026-10-02", flow: null }])).toEqual([]);
  });

  it("splits on a two-day gap", () => {
    expect(findPeriods([...bleed("2026-10-01", 2), ...bleed("2026-10-05", 2)])).toHaveLength(2);
  });
});

describe("cycleStats", () => {
  it("uses defaults with no history", () => {
    expect(cycleStats([])).toMatchObject({ cycleLength: 28, periodLength: 5, cycles: 0, regular: null });
  });

  it("learns from recent cycles and drops implausible gaps", () => {
    const periods = findPeriods([
      ...bleed("2026-05-01", 4),
      ...bleed("2026-08-20", 4), // 111 days later: a missed log, not a cycle
      ...bleed("2026-09-19", 4), // 30
      ...bleed("2026-10-19", 4), // 30
      ...bleed("2026-11-16", 6), // 28
    ]);
    expect(cycleLengths(periods)).toEqual([30, 30, 28]);
    const s = cycleStats(periods);
    expect(s).toMatchObject({ cycleLength: 29, periodLength: 4, cycles: 3, shortest: 28, longest: 30, regular: true });
  });
});

describe("cycleNow", () => {
  const periods = findPeriods([...bleed("2026-10-14", 5), ...bleed("2026-11-11", 5)]);
  const stats = cycleStats(periods); // 28-day cycle

  it("is null before anything is logged", () => {
    expect(cycleNow([], "2026-12-01", cycleStats([]))).toBeNull();
  });

  it("reports day, next start and phases", () => {
    expect(cycleNow(periods, "2026-11-12", stats)).toMatchObject({ cycleDay: 2, phase: "period", nextStart: "2026-12-09" });
    expect(cycleNow(periods, "2026-11-18", stats)?.phase).toBe("follicular");
    expect(cycleNow(periods, "2026-11-22", stats)?.phase).toBe("fertile");
    const ov = cycleNow(periods, "2026-11-25", stats)!;
    expect(ov).toMatchObject({ phase: "ovulation", ovulation: "2026-11-25", fertileStart: "2026-11-20", fertileEnd: "2026-11-26" });
    expect(cycleNow(periods, "2026-12-01", stats)).toMatchObject({ phase: "luteal", daysUntilNext: 8 });
  });

  it("says late once the expected day has passed", () => {
    expect(cycleNow(periods, "2026-12-11", stats)).toMatchObject({ phase: "late", daysUntilNext: -2, cycleDay: 31 });
  });
});

describe("cycleMarks", () => {
  const days = [...bleed("2026-10-14", 5), ...bleed("2026-11-11", 5), { day: "2026-11-30", flow: "spotting" as const }];

  it("marks logged days and predicts the next period and fertile window", () => {
    const marks = cycleMarks(days, "2026-11-20", "2026-11-01", "2026-12-31");
    expect(marks.get("2026-11-11")).toBe("period");
    expect(marks.get("2026-11-30")).toBe("spotting");
    expect(marks.get("2026-11-25")).toBe("ovulation");
    expect(marks.get("2026-11-21")).toBe("fertile");
    expect(marks.get("2026-11-19")).toBeUndefined(); // past days aren't predicted
    expect(marks.get("2026-12-09")).toBe("predicted");
    expect(marks.get("2026-12-13")).toBe("predicted");
    expect(marks.get("2026-12-14")).toBeUndefined();
    expect(marks.get("2026-12-23")).toBe("ovulation");
  });

  it("moves a late period to tomorrow", () => {
    const marks = cycleMarks(days, "2026-12-11", "2026-12-01", "2026-12-31");
    expect(marks.get("2026-12-09")).toBeUndefined();
    expect(marks.get("2026-12-12")).toBe("predicted");
  });

  it("predicts nothing with no periods", () => {
    expect(cycleMarks([], "2026-12-11", "2026-12-01", "2026-12-31").size).toBe(0);
  });
});

describe("calendar helpers", () => {
  it("builds month weeks from the week start", () => {
    const weeks = monthWeeks("2026-12", 0);
    expect(weeks[0]![0]).toBe("2026-11-29");
    expect(weeks[weeks.length - 1]![6]).toBe("2027-01-02");
    expect(monthWeeks("2026-12", 1)[0]![0]).toBe("2026-11-30");
  });

  it("shifts months across years", () => {
    expect(shiftCycleMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftCycleMonth("2026-01", -1)).toBe("2025-12");
  });

  it("formats short days", () => {
    expect(shortDay("2026-12-28", "2026")).toBe("Dec 28");
    expect(shortDay("2027-01-02", "2026")).toBe("Jan 2, 2027");
  });

  it("counts top symptoms and spots empty days", () => {
    const d = [
      { day: "2026-11-01", symptoms: ["Cramps", "Acne"] },
      { day: "2026-11-02", symptoms: ["Cramps"] },
      { day: "2026-09-01", symptoms: ["Headache"] },
    ];
    expect(topSymptoms(d, "2026-10-01")).toEqual([{ name: "Cramps", count: 2 }, { name: "Acne", count: 1 }]);
    expect(isEmptyPeriodDay({ flow: null, symptoms: [], mood: null, notes: "  " })).toBe(true);
    expect(isEmptyPeriodDay({ flow: "light", symptoms: [], mood: null, notes: null })).toBe(false);
  });

  it("uses a 28-day default", () => {
    expect(DEFAULT_CYCLE_LENGTH).toBe(28);
  });
});

describe("tabs", () => {
  it("shows every tab by default and hides chosen ones", () => {
    expect(visibleTabs([]).length).toBe(APP_TABS.length);
    expect(visibleTabs(["gym", "period"]).map((t) => t.key)).not.toContain("gym");
  });

  it("never hides Planner or Settings", () => {
    expect(visibleTabs(["planner", "settings"]).map((t) => t.key)).toEqual(APP_TABS.map((t) => t.key));
    expect(setTabHidden([], "settings", true)).toEqual([]);
  });

  it("toggles and drops unknown keys", () => {
    expect(setTabHidden(["old-tab", "budget"], "gym", true)).toEqual(["gym", "budget"]);
    expect(setTabHidden(["gym", "budget"], "gym", false)).toEqual(["budget"]);
  });

  it("finds the tab for a path", () => {
    expect(tabForPath("/gym/progress")?.key).toBe("gym");
    expect(tabForPath("/period")?.key).toBe("period");
    expect(tabForPath("/login")).toBeUndefined();
  });
});
