"use client";
import {
  describeSets,
  formatDate,
  formatDuration,
  formatVolume,
  groupSets,
  lastPerformance,
  repeatSets,
  summarizeWorkout,
  toWall,
  workoutStreak,
  type Exercise,
  type WeightUnit,
  type Workout,
} from "@ourly/core";
import { createWorkout, keys, setWeightUnit, useExercises, useGymMutation, useWorkoutLog, type WorkoutLog } from "@ourly/data";
import { useEffect, useMemo, useState } from "react";
import { ExerciseLibrary } from "@/components/gym/ExerciseLibrary";
import { ProgressView } from "@/components/gym/ProgressView";
import { WorkoutEditor } from "@/components/gym/WorkoutEditor";
import { useToast } from "@/components/Toast";
import { useAppData, type AppData } from "@/lib/useAppData";

type Tab = "workouts" | "exercises" | "progress";
const TABS: { id: Tab; label: string }[] = [
  { id: "workouts", label: "Workouts" },
  { id: "exercises", label: "Exercises" },
  { id: "progress", label: "Progress" },
];

/** GymView: log workouts set by set, keep an exercise library, and watch progress. */
export default function GymPage() {
  const app = useAppData();
  const exercisesQ = useExercises();
  const logQ = useWorkoutLog();
  const [tab, setTab] = useState<Tab>("workouts");
  const [openId, setOpenId] = useState<string | null>(null);
  const [progressExercise, setProgressExercise] = useState<string | null>(null);
  const unit: WeightUnit = app.me?.weight_unit === "kg" ? "kg" : "lb";
  const toast = useToast();
  const changeUnit = useGymMutation((sb, u: WeightUnit) => setWeightUnit(sb, app.me!.id, u), [keys.profile]);

  // Keep the open workout in the URL hash so a refresh mid-workout comes back to it.
  useEffect(() => {
    const m = /^#w=([0-9a-f-]{36})$/.exec(window.location.hash);
    if (m) setOpenId(m[1]!);
  }, []);
  const openWorkout = (id: string | null) => {
    setOpenId(id);
    setTab("workouts");
    history.replaceState(null, "", id ? `#w=${id}` : window.location.pathname);
    window.scrollTo(0, 0);
  };

  const exercises = useMemo(() => new Map((exercisesQ.data ?? []).map((e) => [e.id, e])), [exercisesQ.data]);
  const log: WorkoutLog = logQ.data ?? { workouts: [], sets: [] };
  const sessionsById = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const s of log.sets) m.set(s.exercise_id, (m.get(s.exercise_id) ?? new Set()).add(s.workout_id));
    return new Map([...m].map(([k, v]) => [k, v.size]));
  }, [log.sets]);

  const error = exercisesQ.error ?? logQ.error;
  const open = openId ? log.workouts.find((w) => w.id === openId) : undefined;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2 sm:px-4">
        <div className="flex gap-0.5 rounded-lg bg-surface-muted p-0.5">
          {TABS.map((t) => (
            <button key={t.id} onClick={() => { setTab(t.id); if (t.id === "workouts") openWorkout(null); }}
              className={`rounded-md px-3 py-1 text-sm font-medium ${tab === t.id ? "bg-surface shadow-sm" : "text-ink-muted"}`}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-1 text-sm" role="group" aria-label="Weight unit">
          {(["lb", "kg"] as const).map((u) => (
            <button key={u} aria-pressed={unit === u} onClick={() => u !== unit && changeUnit.mutate(u, { onError: (e) => toast.fail("change the unit", e) })}
              className={`rounded-md px-2 py-1 ${unit === u ? "bg-accent-soft font-medium text-accent" : "text-ink-muted hover:bg-surface-muted"}`}>
              {u}
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {error ? (
          <p className="m-4 rounded-md bg-red-50 p-3 text-sm text-red-700">Couldn&apos;t load your workouts: {error.message}</p>
        ) : exercisesQ.isLoading || logQ.isLoading || app.loading ? (
          <p className="p-8 text-center text-sm text-ink-muted">Loading…</p>
        ) : tab === "exercises" ? (
          <ExerciseLibrary exercises={exercisesQ.data ?? []} sessionsById={sessionsById}
            onOpen={(e) => { setProgressExercise(e.id); setTab("progress"); }} />
        ) : tab === "progress" ? (
          <ProgressView log={log} exercises={exercises} unit={unit} tz={app.tz} exerciseId={progressExercise}
            onPickExercise={setProgressExercise} onOpenWorkout={openWorkout} />
        ) : open ? (
          <WorkoutEditor workout={open} log={log} exercises={exercises} unit={unit} app={app} onBack={() => openWorkout(null)} />
        ) : (
          <WorkoutList log={log} exercises={exercises} unit={unit} app={app} onOpen={openWorkout} />
        )}
      </div>
    </div>
  );
}

function defaultTitle(tz: string): string {
  const h = toWall(new Date(), tz).hour;
  const part = h < 12 ? "Morning" : h < 17 ? "Afternoon" : "Evening";
  return `${part} workout`;
}

function WorkoutList({
  log,
  exercises,
  unit,
  app,
  onOpen,
}: {
  log: WorkoutLog;
  exercises: Map<string, Exercise>;
  unit: WeightUnit;
  app: AppData;
  onOpen: (id: string) => void;
}) {
  const { tz } = app;
  const [error, setError] = useState<string | null>(null);
  const start = useGymMutation((sb, from: Workout | null) => {
    const now = new Date().toISOString();
    // Repeat the workout's exercises, with each one's numbers from the most recent time it was done.
    const sets = from
      ? groupSets(log.sets.filter((s) => s.workout_id === from.id)).flatMap((b) => {
          const latest = lastPerformance(b.exercise_id, log.workouts, log.sets, { id: "", started_at: now });
          return repeatSets(latest.length ? latest : b.sets).map((s) => ({ ...s, position: b.position }));
        })
      : [];
    return createWorkout(sb, { title: from?.title ?? defaultTitle(tz), started_at: now }, sets);
  });
  const begin = (from: Workout | null) =>
    start.mutate(from, { onSuccess: (w) => onOpen(w.id), onError: (e) => setError(e.message) });

  const active = log.workouts.filter((w) => !w.ended_at);
  const streak = workoutStreak(log.workouts, new Date(), tz, app.weekStart);

  // Newest first, grouped by month.
  const months: { label: string; workouts: Workout[] }[] = [];
  const newestFirst = [...log.workouts].sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));
  for (const w of newestFirst) {
    const label = formatDate(new Date(w.started_at), tz, { month: "long", year: "numeric" });
    const last = months[months.length - 1];
    if (last?.label === label) last.workouts.push(w);
    else months.push({ label, workouts: [w] });
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      {error && <p className="rounded-md bg-red-50 p-2 text-sm text-red-700">{error}</p>}

      <div className="grid grid-cols-3 gap-2">
        <Stat label="This week" value={String(streak.thisWeek)} />
        <Stat label="Week streak" value={String(streak.weeks)} />
        <Stat label="All time" value={String(log.workouts.length)} />
      </div>

      {active.map((w) => (
        <button key={w.id} onClick={() => onOpen(w.id)}
          className="flex w-full items-center gap-3 rounded-lg border border-accent bg-accent-soft p-3 text-left">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-accent" />
          <span className="flex-1">
            <span className="font-semibold">{w.title}</span>
            <span className="block text-xs text-ink-muted">In progress, started {formatDate(new Date(w.started_at), tz, { weekday: "short", hour: "numeric", minute: "2-digit" })}</span>
          </span>
          <span className="text-sm font-medium text-accent">Continue ›</span>
        </button>
      ))}

      <button className="btn-primary w-full py-2.5 text-base" disabled={start.isPending} onClick={() => begin(null)}>
        Start a workout
      </button>

      {!log.workouts.length && (
        <div className="card p-6 text-center text-sm text-ink-muted">
          <p className="mb-1 font-medium text-ink">No workouts yet</p>
          Start one, add exercises from the library, and log each set&apos;s weight and reps. Next time, Ourly shows what you did last time.
        </div>
      )}

      {months.map((m) => (
        <section key={m.label} className="space-y-2">
          <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-ink-muted">{m.label}</h2>
          {m.workouts.map((w) => {
            const sets = log.sets.filter((s) => s.workout_id === w.id);
            const sum = summarizeWorkout(w, sets);
            const blocks = groupSets(sets);
            return (
              <div key={w.id} className="card">
                <button className="block w-full p-3 text-left hover:bg-surface-muted/50" onClick={() => onOpen(w.id)}>
                  <div className="flex items-baseline gap-2">
                    <span className="font-semibold">{w.title}</span>
                    {!w.ended_at && <span className="text-xs font-medium text-accent">In progress</span>}
                    <span className="ml-auto text-xs text-ink-muted">
                      {formatDate(new Date(w.started_at), tz, { weekday: "short", month: "short", day: "numeric" })}
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-ink-muted">
                    {sum.durationSec != null && <span>{formatDuration(sum.durationSec)}</span>}
                    <span>{sum.sets} sets</span>
                    {sum.volumeKg > 0 && <span>{formatVolume(sum.volumeKg, unit)}</span>}
                  </div>
                  {blocks.length > 0 && (
                    <ul className="mt-2 space-y-0.5 text-sm">
                      {blocks.slice(0, 6).map((b) => (
                        <li key={`${b.position}:${b.exercise_id}`} className="flex gap-2">
                          <span className="truncate">{exercises.get(b.exercise_id)?.name ?? "Exercise"}</span>
                          <span className="ml-auto shrink-0 text-ink-muted tabular-nums">{describeSets(b.sets, unit) || `${b.sets.length} planned`}</span>
                        </li>
                      ))}
                      {blocks.length > 6 && <li className="text-xs text-ink-muted">+{blocks.length - 6} more</li>}
                    </ul>
                  )}
                </button>
                {blocks.length > 0 && (
                  <div className="flex justify-end border-t border-line px-2 py-1">
                    <button className="btn-ghost text-xs text-accent" disabled={start.isPending} onClick={() => begin(w)}>Repeat this workout</button>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="card p-3 text-center">
      <div className="text-2xl font-semibold tabular-nums">{value}</div>
      <div className="text-xs text-ink-muted">{label}</div>
    </div>
  );
}
