import { describe, expect, it } from "vitest";
import {
  describeSets,
  estimate1RM,
  exerciseHistory,
  formatDuration,
  formatVolume,
  fromDistance,
  fromUnit,
  groupSets,
  lastPerformance,
  nextSetDraft,
  parseDuration,
  personalRecords,
  repeatSets,
  summarizeWorkout,
  toDistance,
  toUnit,
  workoutStreak,
  type Workout,
  type WorkoutSet,
} from "../src";

const TZ = "America/Chicago";

let n = 0;
function set(over: Partial<WorkoutSet> = {}): WorkoutSet {
  n++;
  return {
    id: `s${n}`,
    workout_id: "w1",
    exercise_id: "bench",
    user_id: "u1",
    position: 0,
    set_number: 1,
    reps: 8,
    weight_kg: 60,
    duration_sec: null,
    distance_m: null,
    rpe: null,
    is_warmup: false,
    done: true,
    ...over,
  };
}

function workout(id: string, started_at: string, ended_at: string | null = null): Workout {
  return { id, user_id: "u1", title: "Push", started_at, ended_at, notes: null, item_id: null };
}

describe("units", () => {
  it("round-trips pounds through kilograms", () => {
    for (const lb of [45, 135, 137.5, 225, 315]) expect(toUnit(fromUnit(lb, "lb"), "lb")).toBe(lb);
  });
  it("keeps kilograms as-is", () => {
    expect(fromUnit(100, "kg")).toBe(100);
    expect(toUnit(100, "kg")).toBe(100);
  });
  it("converts distance to miles or km", () => {
    expect(toDistance(5000, "kg")).toBe(5);
    expect(toDistance(fromDistance(3.1, "lb"), "lb")).toBe(3.1);
  });
});

describe("durations", () => {
  it("formats and parses", () => {
    expect(formatDuration(90)).toBe("1:30");
    expect(formatDuration(3725)).toBe("1:02:05");
    expect(parseDuration("1:30")).toBe(90);
    expect(parseDuration("1:02:05")).toBe(3725);
    expect(parseDuration("45")).toBe(45);
    expect(parseDuration("abc")).toBeNull();
    expect(parseDuration("")).toBeNull();
  });
});

describe("estimate1RM", () => {
  it("uses Epley for 2-12 reps and the weight itself for a single", () => {
    expect(estimate1RM(100, 1)).toBe(100);
    expect(estimate1RM(100, 10)).toBeCloseTo(133.33, 2);
    expect(estimate1RM(100, 15)).toBeNull();
    expect(estimate1RM(null, 5)).toBeNull();
    expect(estimate1RM(100, 0)).toBeNull();
  });
});

describe("workout summaries", () => {
  it("groups sets by exercise in workout order", () => {
    const sets = [
      set({ exercise_id: "row", position: 1, set_number: 2 }),
      set({ exercise_id: "bench", position: 0, set_number: 2 }),
      set({ exercise_id: "row", position: 1, set_number: 1 }),
      set({ exercise_id: "bench", position: 0, set_number: 1 }),
    ];
    const blocks = groupSets(sets);
    expect(blocks.map((b) => b.exercise_id)).toEqual(["bench", "row"]);
    expect(blocks[0]!.sets.map((s) => s.set_number)).toEqual([1, 2]);
  });

  it("leaves warm-ups and unfinished sets out of volume", () => {
    const sets = [set(), set({ set_number: 2 }), set({ is_warmup: true, weight_kg: 20 }), set({ done: false })];
    const sum = summarizeWorkout({ started_at: "2026-12-01T12:00:00Z", ended_at: "2026-12-01T13:05:00Z" }, sets);
    expect(sum).toEqual({ exercises: 1, sets: 2, reps: 16, volumeKg: 960, durationSec: 3900 });
  });

  it("describes matching sets compactly and mixed sets one by one", () => {
    const same = [set(), set({ set_number: 2 }), set({ set_number: 3 })];
    expect(describeSets(same, "kg")).toBe("3 × 8 @ 60 kg");
    const mixed = [set(), set({ set_number: 2, reps: 6, weight_kg: 65 })];
    expect(describeSets(mixed, "kg")).toBe("8 × 60 kg, 6 × 65 kg");
    expect(describeSets([set({ reps: null, weight_kg: null, duration_sec: 60 })], "kg")).toBe("1:00");
  });
});

describe("history and records", () => {
  const workouts = [
    workout("w2", "2026-12-03T12:00:00Z"),
    workout("w1", "2026-12-01T12:00:00Z"),
    workout("w3", "2026-12-05T12:00:00Z"),
  ];
  const sets = [
    set({ workout_id: "w1", weight_kg: 60, reps: 8 }),
    set({ workout_id: "w2", weight_kg: 65, reps: 5 }),
    set({ workout_id: "w2", weight_kg: 62.5, reps: 8, set_number: 2 }),
    set({ workout_id: "w3", exercise_id: "squat", weight_kg: 100 }),
  ];

  it("gives one point per workout, oldest first", () => {
    const h = exerciseHistory("bench", workouts, sets);
    expect(h.map((p) => p.workout_id)).toEqual(["w1", "w2"]);
    expect(h[1]!.topWeightKg).toBe(65);
    expect(h[1]!.maxReps).toBe(8);
    expect(h[1]!.volumeKg).toBe(825);
  });

  it("finds personal records", () => {
    const pr = personalRecords(exerciseHistory("bench", workouts, sets));
    expect(pr.topWeightKg).toBe(65);
    expect(pr.best1RM).toBeCloseTo(79.17, 2);
    expect(pr.bestVolumeKg).toBe(825);
  });

  it("finds the previous session's sets", () => {
    const last = lastPerformance("bench", workouts, sets, { id: "w3", started_at: "2026-12-05T12:00:00Z" });
    expect(last.map((s) => s.weight_kg)).toEqual([65, 62.5]);
    expect(lastPerformance("bench", workouts, sets, { id: "w1", started_at: "2026-12-01T12:00:00Z" })).toEqual([]);
  });
});

describe("drafting sets", () => {
  it("copies the previous set's numbers", () => {
    const existing = [set({ reps: 5, weight_kg: 80 })];
    const d = nextSetDraft("bench", 0, existing);
    expect(d).toMatchObject({ set_number: 2, reps: 5, weight_kg: 80, done: false });
  });
  it("falls back to last time's matching set", () => {
    const last = [set({ reps: 10, weight_kg: 50 }), set({ set_number: 2, reps: 8, weight_kg: 55 })];
    expect(nextSetDraft("bench", 0, [], last)).toMatchObject({ set_number: 1, reps: 10, weight_kg: 50 });
  });
  it("repeats a workout as unfinished drafts", () => {
    const r = repeatSets([set({ position: 1 }), set({ position: 0, rpe: 8 })]);
    expect(r.map((s) => s.position)).toEqual([0, 1]);
    expect(r.every((s) => !s.done && s.rpe === null && !("id" in s))).toBe(true);
  });
});

describe("workoutStreak", () => {
  it("counts consecutive weeks in the viewer's time zone", () => {
    // Wed Dec 9 2026; weeks start Sunday.
    const now = new Date("2026-12-09T18:00:00Z");
    const ws = [
      { started_at: "2026-12-07T15:00:00Z" }, // this week
      { started_at: "2026-12-01T15:00:00Z" }, // last week
      { started_at: "2026-11-24T15:00:00Z" }, // week before
      { started_at: "2026-11-10T15:00:00Z" }, // gap before this
    ];
    expect(workoutStreak(ws, now, TZ)).toEqual({ thisWeek: 1, weeks: 3 });
  });
  it("uses local dates: Sunday 1 AM UTC is still Saturday in Chicago", () => {
    const now = new Date("2026-12-09T18:00:00Z");
    // Dec 6 01:00 UTC = Sat Dec 5 7 PM in Chicago, so it is last week, not this week.
    expect(workoutStreak([{ started_at: "2026-12-06T01:00:00Z" }], now, TZ)).toEqual({ thisWeek: 0, weeks: 1 });
  });
});

describe("formatVolume", () => {
  it("rounds to whole units with separators", () => {
    expect(formatVolume(1469.52, "lb")).toBe("3,240 lb");
    expect(formatVolume(1469.52, "kg")).toBe("1,470 kg");
  });
});
