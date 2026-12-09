/**
 * GymView: exercise library, workouts, sets. Pure helpers for units, summaries,
 * personal records and progress over time. Weights are stored in kg and distances
 * in meters; convert at the edges with the unit helpers below.
 */
import { toWall } from "./tz";
import type { UUID, WeightUnit } from "./types";

export type ExerciseKind = "strength" | "bodyweight" | "cardio" | "timed";

export interface Exercise {
  id: UUID;
  /** Set for built-in exercises only. */
  key: string | null;
  name: string;
  muscle_group: string;
  equipment: string | null;
  kind: ExerciseKind;
  notes: string | null;
  /** null for built-in exercises. */
  owner_id: UUID | null;
}

export interface Workout {
  id: UUID;
  user_id: UUID;
  title: string;
  started_at: string;
  ended_at: string | null;
  notes: string | null;
  /** Planner item this workout was put on the calendar as. */
  item_id: UUID | null;
}

export interface WorkoutSet {
  id: UUID;
  workout_id: UUID;
  exercise_id: UUID;
  user_id: UUID;
  position: number;
  set_number: number;
  reps: number | null;
  weight_kg: number | null;
  duration_sec: number | null;
  distance_m: number | null;
  rpe: number | null;
  is_warmup: boolean;
  done: boolean;
}

export const MUSCLE_GROUPS = ["Chest", "Back", "Shoulders", "Arms", "Legs", "Core", "Cardio", "Full body", "Other"] as const;

// ---------------------------------------------------------------------------
// Units
// ---------------------------------------------------------------------------
export const KG_PER_LB = 0.45359237;
const M_PER_MI = 1609.344;

const round = (n: number, step: number) => Math.round(n / step) * step;
/** Trim float noise: 135.00000001 → 135. */
const tidy = (n: number) => Math.round(n * 100) / 100;

/** kg → the viewer's unit, rounded to 0.1. */
export function toUnit(kg: number, unit: WeightUnit): number {
  return tidy(round(unit === "kg" ? kg : kg / KG_PER_LB, 0.1));
}

/** The viewer's unit → kg (kept to 0.01 so 135 lb round-trips to 135 lb). */
export function fromUnit(value: number, unit: WeightUnit): number {
  return tidy(unit === "kg" ? value : value * KG_PER_LB);
}

export function distanceUnit(unit: WeightUnit): "mi" | "km" {
  return unit === "kg" ? "km" : "mi";
}

/** meters → miles (lb users) or km (kg users), rounded to 0.01. */
export function toDistance(m: number, unit: WeightUnit): number {
  return tidy(m / (unit === "kg" ? 1000 : M_PER_MI));
}

export function fromDistance(value: number, unit: WeightUnit): number {
  return Math.round(value * (unit === "kg" ? 1000 : M_PER_MI) * 10) / 10;
}

export function formatWeight(kg: number | null, unit: WeightUnit): string {
  if (kg == null) return "";
  return `${toUnit(kg, unit)} ${unit}`;
}

/** Total lifted, to the nearest whole unit with separators: "3,240 lb". */
export function formatVolume(kg: number, unit: WeightUnit): string {
  return `${Math.round(unit === "kg" ? kg : kg / KG_PER_LB).toLocaleString("en-US")} ${unit}`;
}

/** 90 → "1:30", 3725 → "1:02:05". */
export function formatDuration(sec: number | null): string {
  if (sec == null) return "";
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}

/** "1:30" → 90, "1:02:05" → 3725, "45" → 45 seconds. Returns null when unreadable. */
export function parseDuration(text: string): number | null {
  const t = text.trim();
  if (!t) return null;
  if (!/^\d+(:\d{1,2}){0,2}$/.test(t)) return null;
  return t.split(":").map(Number).reduce((acc, n) => acc * 60 + n, 0);
}

// ---------------------------------------------------------------------------
// Sets and workouts
// ---------------------------------------------------------------------------
/** Sets that count toward records and volume: finished, not warm-ups. */
export function isWorkingSet(s: WorkoutSet): boolean {
  return s.done && !s.is_warmup;
}

/**
 * Estimated one-rep max (Epley). Only for 1–12 reps, where the formula is
 * reasonable; a single is its own max.
 */
export function estimate1RM(weightKg: number | null, reps: number | null): number | null {
  if (weightKg == null || reps == null || weightKg <= 0 || reps < 1 || reps > 12) return null;
  if (reps === 1) return weightKg;
  return tidy(weightKg * (1 + reps / 30));
}

export function setVolumeKg(s: WorkoutSet): number {
  return isWorkingSet(s) && s.weight_kg && s.reps ? s.weight_kg * s.reps : 0;
}

export interface ExerciseBlock {
  exercise_id: UUID;
  position: number;
  sets: WorkoutSet[];
}

/** A workout's sets grouped into exercises, in workout order. */
export function groupSets(sets: WorkoutSet[]): ExerciseBlock[] {
  const blocks = new Map<string, ExerciseBlock>();
  const sorted = [...sets].sort((a, b) => a.position - b.position || a.set_number - b.set_number);
  for (const s of sorted) {
    const key = `${s.position}:${s.exercise_id}`;
    let b = blocks.get(key);
    if (!b) blocks.set(key, (b = { exercise_id: s.exercise_id, position: s.position, sets: [] }));
    b.sets.push(s);
  }
  return [...blocks.values()];
}

export interface WorkoutSummary {
  exercises: number;
  sets: number;
  reps: number;
  volumeKg: number;
  durationSec: number | null;
}

export function summarizeWorkout(w: Pick<Workout, "started_at" | "ended_at">, sets: WorkoutSet[]): WorkoutSummary {
  const working = sets.filter(isWorkingSet);
  return {
    exercises: new Set(sets.map((s) => s.exercise_id)).size,
    sets: working.length,
    reps: working.reduce((n, s) => n + (s.reps ?? 0), 0),
    volumeKg: tidy(working.reduce((n, s) => n + setVolumeKg(s), 0)),
    durationSec: w.ended_at
      ? Math.max(0, Math.round((Date.parse(w.ended_at) - Date.parse(w.started_at)) / 1000))
      : null,
  };
}

/** One set as text: "8 × 135 lb", "12 reps", "1:30", "3.1 mi in 28:00". */
export function describeSet(s: WorkoutSet, unit: WeightUnit): string {
  const parts: string[] = [];
  if (s.distance_m != null) parts.push(`${toDistance(s.distance_m, unit)} ${distanceUnit(unit)}`);
  if (s.reps != null && s.weight_kg != null && s.weight_kg > 0) parts.push(`${s.reps} × ${formatWeight(s.weight_kg, unit)}`);
  else if (s.reps != null) parts.push(`${s.reps} reps`);
  else if (s.weight_kg != null) parts.push(formatWeight(s.weight_kg, unit));
  if (s.duration_sec != null) parts.push(parts.length ? `in ${formatDuration(s.duration_sec)}` : formatDuration(s.duration_sec));
  return parts.join(" ") || "—";
}

/**
 * A block of sets in short form: "3 × 8 @ 135 lb" when every working set matches,
 * otherwise each set listed: "8 × 135 lb, 6 × 145 lb".
 */
export function describeSets(sets: WorkoutSet[], unit: WeightUnit): string {
  const working = sets.filter(isWorkingSet);
  if (!working.length) return "";
  const first = working[0]!;
  const same = working.every(
    (s) => s.reps === first.reps && s.weight_kg === first.weight_kg && s.duration_sec == null && s.distance_m == null,
  );
  if (same && working.length > 1 && first.reps != null) {
    return first.weight_kg ? `${working.length} × ${first.reps} @ ${formatWeight(first.weight_kg, unit)}` : `${working.length} × ${first.reps}`;
  }
  return working.map((s) => describeSet(s, unit)).join(", ");
}

// ---------------------------------------------------------------------------
// History and records
// ---------------------------------------------------------------------------
export interface SessionPoint {
  workout_id: UUID;
  date: string;
  /** Heaviest working set. */
  topWeightKg: number | null;
  /** Best estimated 1RM of the session. */
  best1RM: number | null;
  /** Most reps in one working set. */
  maxReps: number | null;
  volumeKg: number;
  sets: number;
  /** Longest working set, for timed and cardio work. */
  maxDurationSec: number | null;
  /** Total distance, for cardio. */
  distanceM: number | null;
}

const maxOf = (xs: (number | null)[]): number | null => {
  const ns = xs.filter((x): x is number => x != null);
  return ns.length ? Math.max(...ns) : null;
};

/** One point per workout that included the exercise, oldest first. */
export function exerciseHistory(exerciseId: UUID, workouts: Workout[], sets: WorkoutSet[]): SessionPoint[] {
  const byWorkout = new Map<string, WorkoutSet[]>();
  for (const s of sets) {
    if (s.exercise_id !== exerciseId || !isWorkingSet(s)) continue;
    const list = byWorkout.get(s.workout_id) ?? [];
    list.push(s);
    byWorkout.set(s.workout_id, list);
  }
  return workouts
    .filter((w) => byWorkout.has(w.id))
    .sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at))
    .map((w) => {
      const ss = byWorkout.get(w.id)!;
      const distances = ss.map((s) => s.distance_m).filter((d): d is number => d != null);
      return {
        workout_id: w.id,
        date: w.started_at,
        topWeightKg: maxOf(ss.map((s) => s.weight_kg)),
        best1RM: maxOf(ss.map((s) => estimate1RM(s.weight_kg, s.reps))),
        maxReps: maxOf(ss.map((s) => s.reps)),
        volumeKg: tidy(ss.reduce((n, s) => n + setVolumeKg(s), 0)),
        sets: ss.length,
        maxDurationSec: maxOf(ss.map((s) => s.duration_sec)),
        distanceM: distances.length ? tidy(distances.reduce((a, b) => a + b, 0)) : null,
      };
    });
}

export interface PersonalRecords {
  topWeightKg: number | null;
  best1RM: number | null;
  maxReps: number | null;
  bestVolumeKg: number | null;
  maxDurationSec: number | null;
  maxDistanceM: number | null;
}

export function personalRecords(history: SessionPoint[]): PersonalRecords {
  return {
    topWeightKg: maxOf(history.map((h) => h.topWeightKg)),
    best1RM: maxOf(history.map((h) => h.best1RM)),
    maxReps: maxOf(history.map((h) => h.maxReps)),
    bestVolumeKg: maxOf(history.map((h) => h.volumeKg || null)),
    maxDurationSec: maxOf(history.map((h) => h.maxDurationSec)),
    maxDistanceM: maxOf(history.map((h) => h.distanceM)),
  };
}

/**
 * The sets from the last workout before `before` that included this exercise,
 * for "last time" hints and prefilling the next set.
 */
export function lastPerformance(
  exerciseId: UUID,
  workouts: Workout[],
  sets: WorkoutSet[],
  before: { id: UUID; started_at: string },
): WorkoutSet[] {
  const cutoff = Date.parse(before.started_at);
  const withExercise = new Set(sets.filter((s) => s.exercise_id === exerciseId).map((s) => s.workout_id));
  const prev = workouts
    .filter((w) => w.id !== before.id && withExercise.has(w.id) && Date.parse(w.started_at) <= cutoff)
    .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at))[0];
  if (!prev) return [];
  return sets
    .filter((s) => s.workout_id === prev.id && s.exercise_id === exerciseId)
    .sort((a, b) => a.set_number - b.set_number);
}

export type SetDraft = Omit<WorkoutSet, "id" | "workout_id" | "user_id">;

/** The next set to add for an exercise: same numbers as the set before it. */
export function nextSetDraft(exerciseId: UUID, position: number, existing: WorkoutSet[], fallback: WorkoutSet[] = []): SetDraft {
  const mine = existing.filter((s) => s.exercise_id === exerciseId && s.position === position);
  const prev = mine.at(-1) ?? fallback[mine.length] ?? fallback.at(-1);
  return {
    exercise_id: exerciseId,
    position,
    set_number: mine.length + 1,
    reps: prev?.reps ?? null,
    weight_kg: prev?.weight_kg ?? null,
    duration_sec: prev?.duration_sec ?? null,
    distance_m: prev?.distance_m ?? null,
    rpe: null,
    is_warmup: false,
    done: false,
  };
}

/** Copy a past workout's sets as unfinished drafts for a new workout ("repeat"). */
export function repeatSets(sets: WorkoutSet[]): SetDraft[] {
  return [...sets]
    .sort((a, b) => a.position - b.position || a.set_number - b.set_number)
    .map(({ id: _i, workout_id: _w, user_id: _u, ...rest }) => ({ ...rest, rpe: null, done: false }));
}

/**
 * Workouts this week and the run of consecutive weeks with at least one workout,
 * counted in the viewer's time zone.
 */
export function workoutStreak(
  workouts: Pick<Workout, "started_at">[],
  now: Date,
  tz: string,
  weekStartsOn = 0,
): { thisWeek: number; weeks: number } {
  // Day number of the week's first day, from the wall-clock date in tz.
  const weekOf = (d: Date) => {
    const w = toWall(d, tz);
    const day = Date.UTC(w.year, w.month - 1, w.day) / 86400000;
    return day - ((w.weekday - weekStartsOn + 7) % 7);
  };
  const weeksWith = new Set(workouts.map((w) => weekOf(new Date(w.started_at))));
  const current = weekOf(now);
  const thisWeek = workouts.filter((w) => weekOf(new Date(w.started_at)) === current).length;
  let weeks = 0;
  // A week with no workout yet doesn't break the streak until it's over.
  let wk = weeksWith.has(current) ? current : current - 7;
  while (weeksWith.has(wk)) {
    weeks++;
    wk -= 7;
  }
  return { thisWeek, weeks };
}
