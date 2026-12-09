"use client";
import {
  distanceUnit,
  exerciseHistory,
  formatDate,
  formatDuration,
  formatVolume,
  formatWeight,
  personalRecords,
  toDistance,
  toUnit,
  type Exercise,
  type SessionPoint,
  type WeightUnit,
} from "@ourly/core";
import type { WorkoutLog } from "@ourly/data";
import { useMemo, useState } from "react";
import { LineChart, type ChartPoint } from "./LineChart";

type Metric = "best1RM" | "topWeightKg" | "volumeKg" | "maxReps" | "distanceM" | "maxDurationSec";

const METRICS: Record<Metric, string> = {
  best1RM: "Est. 1-rep max",
  topWeightKg: "Heaviest set",
  volumeKg: "Volume",
  maxReps: "Most reps",
  distanceM: "Distance",
  maxDurationSec: "Longest time",
};

function metricsFor(kind: Exercise["kind"]): Metric[] {
  if (kind === "cardio") return ["distanceM", "maxDurationSec"];
  if (kind === "timed") return ["maxDurationSec"];
  if (kind === "bodyweight") return ["maxReps", "topWeightKg"];
  return ["best1RM", "topWeightKg", "volumeKg", "maxReps"];
}

/** Pick an exercise and see records plus a chart of how it has gone over time. */
export function ProgressView({
  log,
  exercises,
  unit,
  tz,
  exerciseId,
  onPickExercise,
  onOpenWorkout,
}: {
  log: WorkoutLog;
  exercises: Map<string, Exercise>;
  unit: WeightUnit;
  tz: string;
  exerciseId: string | null;
  onPickExercise: (id: string) => void;
  onOpenWorkout: (id: string) => void;
}) {
  // Exercises with at least one finished working set, most used first.
  const logged = useMemo(() => {
    const counts = new Map<string, Set<string>>();
    for (const s of log.sets) {
      if (!s.done || s.is_warmup) continue;
      const ws = counts.get(s.exercise_id) ?? new Set();
      ws.add(s.workout_id);
      counts.set(s.exercise_id, ws);
    }
    return [...counts.entries()]
      .filter(([id]) => exercises.has(id))
      .sort((a, b) => b[1].size - a[1].size)
      .map(([id, ws]) => ({ exercise: exercises.get(id)!, sessions: ws.size }));
  }, [log.sets, exercises]);

  const current = exercises.get(exerciseId ?? "") ?? logged[0]?.exercise;
  const history = useMemo(() => (current ? exerciseHistory(current.id, log.workouts, log.sets) : []), [current, log]);
  const pr = personalRecords(history);
  const options = current ? metricsFor(current.kind) : [];
  const [metricPick, setMetric] = useState<Metric | null>(null);
  const metric = metricPick && options.includes(metricPick) ? metricPick : options[0]!;

  if (!logged.length) {
    return (
      <div className="mx-auto max-w-md p-8 text-center text-sm text-ink-muted">
        Log a workout and tick off some sets. Your records and progress charts show up here.
      </div>
    );
  }

  const fmtValue = (m: Metric, v: number | null): string => {
    if (v == null) return "—";
    if (m === "maxReps") return `${v} reps`;
    if (m === "maxDurationSec") return formatDuration(v);
    if (m === "distanceM") return `${toDistance(v, unit)} ${distanceUnit(unit)}`;
    return m === "volumeKg" ? formatVolume(v, unit) : formatWeight(v, unit);
  };
  const fmt = (m: Metric, p: Pick<SessionPoint, Metric>) => fmtValue(m, p[m]);
  const toY = (m: Metric, v: number) =>
    m === "maxReps" ? v : m === "maxDurationSec" ? v / 60 : m === "distanceM" ? toDistance(v, unit) : toUnit(v, unit);
  const axis = metric === "maxReps" ? "reps" : metric === "maxDurationSec" ? "min" : metric === "distanceM" ? distanceUnit(unit) : unit;

  const points: ChartPoint[] = history
    .filter((h) => h[metric] != null && (metric !== "volumeKg" || h.volumeKg > 0))
    .map((h) => ({
      t: Date.parse(h.date),
      y: toY(metric, h[metric]!),
      label: formatDate(new Date(h.date), tz, { month: "short", day: "numeric", year: "2-digit" }),
      value: fmt(metric, h),
    }));

  const kind = current?.kind ?? "strength";
  const records: { label: string; value: string }[] =
    kind === "cardio"
      ? [
          { label: "Longest distance", value: fmtValue("distanceM", pr.maxDistanceM) },
          { label: "Longest time", value: fmtValue("maxDurationSec", pr.maxDurationSec) },
        ]
      : kind === "timed"
        ? [{ label: "Longest hold", value: fmtValue("maxDurationSec", pr.maxDurationSec) }]
        : [
            ...(kind === "strength" ? [{ label: "Est. 1-rep max", value: fmtValue("best1RM", pr.best1RM) }] : []),
            { label: kind === "bodyweight" ? "Most added weight" : "Heaviest set", value: fmtValue("topWeightKg", pr.topWeightKg) },
            { label: "Most reps in a set", value: fmtValue("maxReps", pr.maxReps) },
            ...(kind === "strength" ? [{ label: "Best session volume", value: fmtValue("volumeKg", pr.bestVolumeKg) }] : []),
          ];

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <select className="input max-w-xs" value={current?.id ?? ""} onChange={(e) => onPickExercise(e.target.value)} aria-label="Exercise">
          {logged.map(({ exercise, sessions }) => (
            <option key={exercise.id} value={exercise.id}>{exercise.name} ({sessions})</option>
          ))}
        </select>
        <span className="text-sm text-ink-muted">{history.length} session{history.length === 1 ? "" : "s"}</span>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {records.map((r) => (
          <div key={r.label} className="card p-3">
            <div className="text-xs text-ink-muted">{r.label}</div>
            <div className="text-lg font-semibold tabular-nums">{r.value}</div>
          </div>
        ))}
      </div>

      <section className="card space-y-3 p-4">
        <div className="flex flex-wrap gap-1">
          {options.map((m) => (
            <button key={m} onClick={() => setMetric(m)}
              className={`rounded-full border px-2.5 py-0.5 text-xs ${metric === m ? "border-accent bg-accent-soft text-accent" : "border-line text-ink-muted hover:bg-surface-muted"}`}>
              {METRICS[m]}
            </button>
          ))}
        </div>
        {points.length ? <LineChart points={points} unitLabel={axis} /> : <p className="text-sm text-ink-muted">Nothing to chart for this yet.</p>}
      </section>

      <section className="card overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-surface-muted text-left text-xs text-ink-muted">
            <tr>
              <th className="px-3 py-2 font-medium">Date</th>
              <th className="px-3 py-2 font-medium">Sets</th>
              {options.map((m) => <th key={m} className="px-3 py-2 text-right font-medium">{METRICS[m]}</th>)}
            </tr>
          </thead>
          <tbody>
            {[...history].reverse().map((h) => (
              <tr key={h.workout_id} className="cursor-pointer border-t border-line hover:bg-surface-muted" onClick={() => onOpenWorkout(h.workout_id)}>
                <td className="px-3 py-2">{formatDate(new Date(h.date), tz, { weekday: "short", month: "short", day: "numeric", year: "numeric" })}</td>
                <td className="px-3 py-2 tabular-nums">{h.sets}</td>
                {options.map((m) => <td key={m} className="px-3 py-2 text-right tabular-nums">{fmt(m, h)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
