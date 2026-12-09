"use client";
import {
  describeSets,
  distanceUnit,
  formatDate,
  formatDuration,
  formatVolume,
  fromDistance,
  fromUnit,
  groupSets,
  lastPerformance,
  nextSetDraft,
  parseDuration,
  summarizeWorkout,
  toDistance,
  toUnit,
  type Exercise,
  type ExerciseBlock,
  type SetDraft,
  type WeightUnit,
  type Workout,
  type WorkoutSet,
} from "@ourly/core";
import {
  addSet,
  addWorkoutToPlanner,
  deleteSet,
  deleteWorkout,
  keys,
  removeExerciseFromWorkout,
  updateSet,
  updateWorkout,
  useGymMutation,
  useUpdateSet,
  type WorkoutLog,
} from "@ourly/data";
import { useEffect, useMemo, useState } from "react";
import { fromInputs, toInputDate, toInputTime } from "@/lib/forms";
import type { AppData } from "@/lib/useAppData";
import { ExercisePicker } from "./ExercisePicker";
import { CommitField, parseNumber, parseWhole } from "./fields";

export function WorkoutEditor({
  workout,
  log,
  exercises,
  unit,
  app,
  onBack,
}: {
  workout: Workout;
  log: WorkoutLog;
  exercises: Map<string, Exercise>;
  unit: WeightUnit;
  app: AppData;
  onBack: () => void;
}) {
  const { tz } = app;
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const sets = useMemo(() => log.sets.filter((s) => s.workout_id === workout.id), [log.sets, workout.id]);
  const blocks = useMemo(() => groupSets(sets), [sets]);
  const summary = summarizeWorkout(workout, sets);
  const active = !workout.ended_at;

  // Tick the elapsed timer while the workout is open.
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);

  const onError = (e: unknown) => setError(e instanceof Error ? e.message : String(e));
  const mAddSet = useGymMutation((sb, d: SetDraft) => addSet(sb, workout.id, d));
  const mUpdateSet = useUpdateSet();
  const mDeleteSet = useGymMutation(deleteSet);
  const mRemoveExercise = useGymMutation((sb, b: ExerciseBlock) => removeExerciseFromWorkout(sb, workout.id, b.exercise_id, b.position));
  const mUpdateWorkout = useGymMutation((sb, changes: Parameters<typeof updateWorkout>[2]) => updateWorkout(sb, workout.id, changes));
  const mDeleteWorkout = useGymMutation(deleteWorkout);
  const mPlanner = useGymMutation(addWorkoutToPlanner, [keys.items]);

  const last = (exerciseId: string) => lastPerformance(exerciseId, log.workouts, log.sets, workout);

  async function addExercise(e: Exercise) {
    setPicking(false);
    const position = blocks.length ? Math.max(...blocks.map((b) => b.position)) + 1 : 0;
    const prev = last(e.id);
    // Start with as many sets as last time (at least one), prefilled from it.
    const count = Math.max(1, prev.filter((s) => !s.is_warmup).length);
    const made: WorkoutSet[] = [];
    try {
      for (let i = 0; i < count; i++) {
        const draft = nextSetDraft(e.id, position, made, prev.filter((s) => !s.is_warmup));
        made.push(await mAddSet.mutateAsync(draft));
      }
    } catch (err) {
      onError(err);
    }
  }

  function addSetTo(b: ExerciseBlock) {
    const draft = nextSetDraft(b.exercise_id, b.position, b.sets, last(b.exercise_id));
    mAddSet.mutate(draft, { onError });
  }

  async function finish() {
    // Sets with numbers filled in count as done, even if the box wasn't ticked.
    const filled = sets.filter(
      (s) => !s.done && (s.reps != null || s.weight_kg != null || s.duration_sec != null || s.distance_m != null),
    );
    try {
      await Promise.all(filled.map((s) => mUpdateSet.mutateAsync({ id: s.id, changes: { done: true } })));
      await mUpdateWorkout.mutateAsync({ ended_at: new Date().toISOString() });
    } catch (e) {
      onError(e);
    }
  }

  function putOnPlanner() {
    if (!app.personalCalendar) return setError("No personal calendar found.");
    const exerciseType = app.types.find((t) => t.key === "exercise");
    const text = blocks
      // Count every filled-in set, ticked or not, since this can run before Finish.
      .map((b) => `${exercises.get(b.exercise_id)?.name ?? "Exercise"}: ${describeSets(b.sets.map((x) => ({ ...x, done: true })), unit)}`)
      .filter((l) => !l.endsWith(": ") && !l.endsWith(": —"))
      .join("\n");
    mPlanner.mutate(
      { workout, calendarId: app.personalCalendar.id, exerciseTypeId: exerciseType?.id ?? null, timeZone: tz, summary: text },
      { onError },
    );
  }

  function remove() {
    if (!confirm(`Delete "${workout.title}" and all its sets?`)) return;
    mDeleteWorkout.mutate(workout.id, { onError, onSuccess: onBack });
  }

  const started = new Date(workout.started_at);
  const elapsed = active ? Math.max(0, Math.round((now - started.getTime()) / 1000)) : summary.durationSec;

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <div className="flex items-center gap-2">
        <button className="btn-ghost -ml-2 text-ink-muted" onClick={onBack}>‹ All workouts</button>
        <span className="ml-auto rounded-full bg-surface-muted px-2.5 py-0.5 text-sm tabular-nums text-ink-muted" title={active ? "Time since start" : "Duration"}>
          {active ? "⏱ " : ""}{formatDuration(elapsed)}
        </span>
      </div>

      {error && (
        <p className="flex items-start gap-2 rounded-md bg-red-50 p-2 text-sm text-red-700">
          <span className="flex-1">{error}</span>
          <button onClick={() => setError(null)} aria-label="Dismiss">×</button>
        </p>
      )}

      <section className="card space-y-3 p-4">
        <CommitField
          label="Workout name"
          inputMode="text"
          className="!border-0 !border-b !border-line !rounded-none !bg-transparent !px-0 !text-left text-lg font-semibold focus:!ring-0"
          value={workout.title}
          format={(v) => v}
          parse={(t) => t.trim().slice(0, 120) || null}
          onCommit={(title) => title && mUpdateWorkout.mutate({ title }, { onError })}
        />
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="label" htmlFor="w-date">Date</label>
            <input id="w-date" type="date" className="input" value={toInputDate(started, tz)}
              onChange={(e) => e.target.value && mUpdateWorkout.mutate(shiftStart(workout, fromInputs(e.target.value, toInputTime(started, tz), tz)), { onError })} />
          </div>
          <div>
            <label className="label" htmlFor="w-time">Start</label>
            <input id="w-time" type="time" className="input" value={toInputTime(started, tz)}
              onChange={(e) => e.target.value && mUpdateWorkout.mutate(shiftStart(workout, fromInputs(toInputDate(started, tz), e.target.value, tz)), { onError })} />
          </div>
          <div className="ml-auto flex flex-wrap gap-2">
            {workout.item_id ? (
              <span className="self-center text-xs text-ink-muted">✓ On your Planner</span>
            ) : (
              <button className="btn" onClick={putOnPlanner} disabled={mPlanner.isPending}>Add to Planner</button>
            )}
            {active ? (
              <button className="btn-primary" onClick={finish}>Finish workout</button>
            ) : (
              <button className="btn" onClick={() => mUpdateWorkout.mutate({ ended_at: null }, { onError })}>Resume</button>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-muted">
          <span>{summary.exercises} exercise{summary.exercises === 1 ? "" : "s"}</span>
          <span>{summary.sets} working set{summary.sets === 1 ? "" : "s"}</span>
          {summary.reps > 0 && <span>{summary.reps} reps</span>}
          {summary.volumeKg > 0 && <span>{formatVolume(summary.volumeKg, unit)} lifted</span>}
        </div>
      </section>

      {blocks.map((b) => (
        <ExerciseCard
          key={`${b.position}:${b.exercise_id}`}
          block={b}
          exercise={exercises.get(b.exercise_id)}
          lastTime={last(b.exercise_id)}
          unit={unit}
          tz={tz}
          lastDate={log.workouts.find((w) => w.id === last(b.exercise_id)[0]?.workout_id)?.started_at}
          onAddSet={() => addSetTo(b)}
          onUpdate={(id, changes) => mUpdateSet.mutate({ id, changes }, { onError })}
          onDelete={(id) => mDeleteSet.mutate(id, { onError })}
          onRemove={() => mRemoveExercise.mutate(b, { onError })}
        />
      ))}

      <button className="btn w-full border-dashed py-3" onClick={() => setPicking(true)}>+ Add exercise</button>

      <section className="card p-4">
        <label className="label" htmlFor="w-notes">Notes</label>
        <NotesField value={workout.notes ?? ""} onSave={(notes) => mUpdateWorkout.mutate({ notes: notes || null }, { onError })} />
      </section>

      <div className="flex justify-end pb-8">
        <button className="btn-ghost text-red-600" onClick={remove}>Delete workout</button>
      </div>

      {picking && (
        <ExercisePicker
          exercises={[...exercises.values()]}
          recentIds={recentExerciseIds(log)}
          onPick={addExercise}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  );
}

/** Move the start, keeping the length of a finished workout. */
function shiftStart(w: Workout, start: Date): Partial<Workout> {
  if (!w.ended_at) return { started_at: start.toISOString() };
  const length = Date.parse(w.ended_at) - Date.parse(w.started_at);
  return { started_at: start.toISOString(), ended_at: new Date(start.getTime() + length).toISOString() };
}

/** Last time's set in a narrow cell: "140 × 8", "8", "3.1 / 28:00". */
function shortSet(s: WorkoutSet, unit: WeightUnit): string {
  if (s.distance_m != null) return [toDistance(s.distance_m, unit), formatDuration(s.duration_sec)].filter(Boolean).join(" / ");
  if (s.weight_kg && s.reps != null) return `${toUnit(s.weight_kg, unit)} × ${s.reps}`;
  if (s.reps != null) return String(s.reps);
  return formatDuration(s.duration_sec) || "—";
}

export function recentExerciseIds(log: WorkoutLog): string[] {
  const order = new Map(log.workouts.map((w) => [w.id, Date.parse(w.started_at)]));
  const latest = new Map<string, number>();
  for (const s of log.sets) {
    const t = order.get(s.workout_id) ?? 0;
    if ((latest.get(s.exercise_id) ?? -1) < t) latest.set(s.exercise_id, t);
  }
  return [...latest.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

function NotesField({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <textarea id="w-notes" className="input min-h-20" placeholder="How did it go?" value={text}
      onChange={(e) => setText(e.target.value)} onBlur={() => text !== value && onSave(text)} />
  );
}

type SetChanges = Parameters<typeof updateSet>[2];

function ExerciseCard({
  block,
  exercise,
  lastTime,
  lastDate,
  unit,
  tz,
  onAddSet,
  onUpdate,
  onDelete,
  onRemove,
}: {
  block: ExerciseBlock;
  exercise: Exercise | undefined;
  lastTime: WorkoutSet[];
  lastDate: string | undefined;
  unit: WeightUnit;
  tz: string;
  onAddSet: () => void;
  onUpdate: (id: string, changes: SetChanges) => void;
  onDelete: (id: string) => void;
  onRemove: () => void;
}) {
  const kind = exercise?.kind ?? "strength";
  const cols: ("weight" | "reps" | "distance" | "time")[] =
    kind === "cardio" ? ["distance", "time"] : kind === "timed" ? ["time"] : ["weight", "reps"];
  const head: Record<(typeof cols)[number], string> = {
    weight: kind === "bodyweight" ? `+${unit}` : unit,
    reps: "Reps",
    distance: distanceUnit(unit),
    time: "Time",
  };
  const working = lastTime.filter((s) => !s.is_warmup);
  let n = 0;
  // Phones drop the "Previous" column; the "Last time" line above covers it.
  const inputs = cols.map(() => "minmax(0,5rem)").join(" ");
  const gridVars = {
    "--gm": `2.25rem ${inputs.replaceAll("minmax(0,5rem)", "minmax(0,1fr)")} 2rem 1.5rem`,
    "--gd": `2.25rem 1fr ${inputs} 2rem 1.5rem`,
  } as React.CSSProperties;

  return (
    <section className="card">
      <div className="flex items-start gap-2 border-b border-line px-4 py-3">
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold">{exercise?.name ?? "Exercise"}</h3>
          {working.length > 0 && lastDate && (
            <p className="text-xs text-ink-muted">
              Last time ({formatDate(new Date(lastDate), tz, { month: "short", day: "numeric" })}): {describeSets(working, unit)}
            </p>
          )}
        </div>
        <button className="btn-ghost text-xs text-ink-muted" onClick={onRemove} aria-label={`Remove ${exercise?.name ?? "exercise"}`}>Remove</button>
      </div>
      <div className="px-2 py-2 sm:px-4">
        <div className={`${GRID} px-1 pb-1 text-xs font-medium text-ink-muted`}
          style={gridVars}>
          <span className="text-center">Set</span>
          <span className="max-sm:hidden">Previous</span>
          {cols.map((c) => <span key={c} className="text-center">{head[c]}</span>)}
          <span className="text-center">✓</span>
          <span />
        </div>
        {block.sets.map((s) => {
          const label = s.is_warmup ? "W" : String(++n);
          const prev = s.is_warmup ? undefined : working[n - 1];
          return (
            <div key={s.id}
              className={`${GRID} rounded-md px-1 py-1 ${s.done ? "bg-[color-mix(in_srgb,#16a34a_12%,transparent)]" : ""}`}
              style={gridVars}>
              <button
                className={`rounded-md py-1 text-center text-sm font-semibold ${s.is_warmup ? "text-amber-600" : "text-ink"} hover:bg-surface-muted`}
                title={s.is_warmup ? "Warm-up set (tap to make it a working set)" : "Tap to mark as a warm-up"}
                onClick={() => onUpdate(s.id, { is_warmup: !s.is_warmup })}>
                {label}
              </button>
              <span className="truncate text-xs tabular-nums text-ink-muted max-sm:hidden" title={prev ? describeSets([prev], unit) : undefined}>{prev ? shortSet(prev, unit) : "—"}</span>
              {cols.map((c) => (
                <SetInput key={c} col={c} set={s} unit={unit} minutes={kind === "cardio"} onUpdate={(ch) => onUpdate(s.id, ch)} />
              ))}
              <input type="checkbox" aria-label={`Set ${label} done`} className="mx-auto h-5 w-5 accent-green-600"
                checked={s.done} onChange={(e) => onUpdate(s.id, { done: e.target.checked })} />
              <button className="text-ink-muted hover:text-red-600" aria-label={`Delete set ${label}`} onClick={() => onDelete(s.id)}>×</button>
            </div>
          );
        })}
        <button className="btn-ghost mt-1 w-full text-accent" onClick={onAddSet}>+ Add set</button>
      </div>
    </section>
  );
}

const GRID = "grid items-center gap-2 grid-cols-[var(--gm)] sm:grid-cols-[var(--gd)]";

function SetInput({
  col,
  set,
  unit,
  minutes,
  onUpdate,
}: {
  col: "weight" | "reps" | "distance" | "time";
  set: WorkoutSet;
  unit: WeightUnit;
  /** Read a bare number as minutes (cardio) instead of seconds (planks). */
  minutes?: boolean;
  onUpdate: (c: SetChanges) => void;
}) {
  switch (col) {
    case "weight":
      return (
        <CommitField label="Weight" placeholder="0" value={set.weight_kg} format={(kg) => String(toUnit(kg, unit))}
          parse={parseNumber} onCommit={(v) => onUpdate({ weight_kg: v == null ? null : fromUnit(v, unit) })} />
      );
    case "reps":
      return (
        <CommitField label="Reps" placeholder="0" inputMode="numeric" value={set.reps} format={String}
          parse={(t) => { const n = parseWhole(t); return n == null ? null : Math.min(n, 1000); }} onCommit={(v) => onUpdate({ reps: v })} />
      );
    case "distance":
      return (
        <CommitField label="Distance" placeholder="0" value={set.distance_m} format={(m) => String(toDistance(m, unit))}
          parse={parseNumber} onCommit={(v) => onUpdate({ distance_m: v == null ? null : fromDistance(v, unit) })} />
      );
    case "time":
      return (
        <CommitField label="Time (m:ss)" placeholder={minutes ? "min" : "sec"} inputMode="text" value={set.duration_sec} format={formatDuration}
          parse={(t) => (minutes && /^\d+$/.test(t.trim()) ? Number(t) * 60 : parseDuration(t))} onCommit={(v) => onUpdate({ duration_sec: v })} />
      );
  }
}
