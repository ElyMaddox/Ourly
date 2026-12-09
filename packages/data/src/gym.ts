/**
 * GymView data access: exercise library, workouts and sets. Everything is private
 * to the signed-in person (enforced by RLS). Hooks follow the same React Query
 * pattern as hooks.tsx.
 */
import type { Exercise, ExerciseKind, SetDraft, WeightUnit, Workout, WorkoutSet } from "@ourly/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createItem, type OurlyClient } from "./api";
import { useClient } from "./hooks";

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

export const gymKeys = {
  all: ["gym"] as const,
  exercises: ["gym", "exercises"] as const,
  log: ["gym", "log"] as const,
};

// ---------------------------------------------------------------------------
// Exercises
// ---------------------------------------------------------------------------
export async function fetchExercises(sb: OurlyClient): Promise<Exercise[]> {
  return check(await sb.from("exercises").select("*").order("muscle_group").order("name")) as Exercise[];
}

export interface ExerciseDraft {
  name: string;
  muscle_group: string;
  equipment?: string | null;
  kind: ExerciseKind;
  notes?: string | null;
}

export async function createExercise(sb: OurlyClient, draft: ExerciseDraft): Promise<Exercise> {
  return check(await sb.from("exercises").insert(draft).select().single()) as Exercise;
}

export async function updateExercise(sb: OurlyClient, id: string, changes: Partial<ExerciseDraft>) {
  check(await sb.from("exercises").update(changes).eq("id", id));
}

/** Deleting a custom exercise also deletes its logged sets. */
export async function deleteExercise(sb: OurlyClient, id: string) {
  check(await sb.from("exercises").delete().eq("id", id));
}

// ---------------------------------------------------------------------------
// Workouts and sets
// ---------------------------------------------------------------------------
export interface WorkoutLog {
  workouts: Workout[];
  sets: WorkoutSet[];
}

/** Every workout and set the person has logged. Small enough to load whole. */
export async function fetchWorkoutLog(sb: OurlyClient): Promise<WorkoutLog> {
  const [w, s] = await Promise.all([
    sb.from("workouts").select("*").order("started_at", { ascending: false }),
    sb.from("workout_sets").select("*").order("position").order("set_number"),
  ]);
  const sets = (check(s) as WorkoutSet[]).map((x) => ({
    ...x,
    // numeric columns can arrive as strings
    weight_kg: x.weight_kg == null ? null : Number(x.weight_kg),
    distance_m: x.distance_m == null ? null : Number(x.distance_m),
    rpe: x.rpe == null ? null : Number(x.rpe),
  }));
  return { workouts: check(w) as Workout[], sets };
}

export async function createWorkout(
  sb: OurlyClient,
  draft: { title: string; started_at?: string; notes?: string | null },
  sets: SetDraft[] = [],
): Promise<Workout> {
  const w = check(await sb.from("workouts").insert(draft).select().single()) as Workout;
  if (sets.length) check(await sb.from("workout_sets").insert(sets.map((s) => ({ ...s, workout_id: w.id }))));
  return w;
}

export async function updateWorkout(
  sb: OurlyClient,
  id: string,
  changes: Partial<Pick<Workout, "title" | "started_at" | "ended_at" | "notes" | "item_id">>,
) {
  check(await sb.from("workouts").update(changes).eq("id", id));
}

export async function deleteWorkout(sb: OurlyClient, id: string) {
  check(await sb.from("workouts").delete().eq("id", id));
}

export async function addSet(sb: OurlyClient, workoutId: string, draft: SetDraft): Promise<WorkoutSet> {
  return check(await sb.from("workout_sets").insert({ ...draft, workout_id: workoutId }).select().single()) as WorkoutSet;
}

export async function updateSet(sb: OurlyClient, id: string, changes: Partial<SetDraft>) {
  check(await sb.from("workout_sets").update(changes).eq("id", id));
}

export async function deleteSet(sb: OurlyClient, id: string) {
  check(await sb.from("workout_sets").delete().eq("id", id));
}

/** Remove one exercise (all its sets) from a workout. */
export async function removeExerciseFromWorkout(sb: OurlyClient, workoutId: string, exerciseId: string, position: number) {
  check(
    await sb.from("workout_sets").delete().eq("workout_id", workoutId).eq("exercise_id", exerciseId).eq("position", position),
  );
}

/** Put a workout on the Planner as an Exercise block on the person's personal calendar. */
export async function addWorkoutToPlanner(
  sb: OurlyClient,
  args: { workout: Workout; calendarId: string; exerciseTypeId: string | null; timeZone: string; summary?: string },
) {
  const { workout } = args;
  const start = new Date(workout.started_at);
  const end = workout.ended_at ? new Date(workout.ended_at) : new Date(start.getTime() + 60 * 60 * 1000);
  const item = await createItem(
    sb,
    {
      title: workout.title,
      notes: args.summary || workout.notes,
      type_id: args.exerciseTypeId,
      start_at: start.toISOString(),
      end_at: end.toISOString(),
      time_zone: args.timeZone,
    },
    [args.calendarId],
  );
  await updateWorkout(sb, workout.id, { item_id: item.id });
  return item;
}

export async function setWeightUnit(sb: OurlyClient, userId: string, unit: WeightUnit) {
  check(await sb.from("profiles").update({ weight_unit: unit }).eq("id", userId));
}

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------
export function useExercises() {
  const sb = useClient();
  return useQuery({ queryKey: gymKeys.exercises, queryFn: () => fetchExercises(sb), staleTime: 5 * 60 * 1000 });
}

export function useWorkoutLog() {
  const sb = useClient();
  return useQuery({ queryKey: gymKeys.log, queryFn: () => fetchWorkoutLog(sb) });
}

/** Wrap a gym call as a mutation that refreshes gym data (and the Planner/profile when asked). */
export function useGymMutation<A, R>(fn: (sb: OurlyClient, args: A) => Promise<R>, also: readonly (readonly unknown[])[] = []) {
  const sb = useClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: A) => fn(sb, args),
    onSettled: () => Promise.all([gymKeys.all, ...also].map((k) => qc.invalidateQueries({ queryKey: k }))),
  });
}


/** Change a set, showing the change at once and rolling back if the save fails. */
export function useUpdateSet() {
  const sb = useClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (a: { id: string; changes: Partial<SetDraft> }) => updateSet(sb, a.id, a.changes),
    onMutate: async ({ id, changes }) => {
      await qc.cancelQueries({ queryKey: gymKeys.log });
      const before = qc.getQueryData<WorkoutLog>(gymKeys.log);
      if (before) {
        qc.setQueryData<WorkoutLog>(gymKeys.log, {
          ...before,
          sets: before.sets.map((s) => (s.id === id ? { ...s, ...changes } : s)),
        });
      }
      return { before };
    },
    onError: (_e, _a, ctx) => ctx?.before && qc.setQueryData(gymKeys.log, ctx.before),
    onSettled: () => qc.invalidateQueries({ queryKey: gymKeys.log }),
  });
}
