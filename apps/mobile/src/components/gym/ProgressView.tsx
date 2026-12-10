/** Pick an exercise and see records plus a chart of how it has gone (the website's Progress tab). */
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
import { SymbolView } from "expo-symbols";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { pick } from "@/lib/pick";
import { useColors } from "@/lib/theme";
import { LineChart, type ChartPoint } from "../LineChart";
import { Card, Chip, Divider, Empty, Text } from "../ui";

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
  const c = useColors();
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
    return <Empty icon="chart.line.uptrend.xyaxis" title="No progress yet" body="Log a workout and tick off some sets. Your records and progress charts show up here." />;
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
    <View style={{ gap: 14 }}>
      <Pressable
        onPress={() =>
          pick(
            "Exercise",
            logged.map(({ exercise, sessions }) => ({ label: `${exercise.name} (${sessions})`, value: exercise.id })),
            current?.id,
            onPickExercise,
          )
        }
        style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, borderRadius: 12, padding: 14 }}
      >
        <View style={{ flex: 1 }}>
          <Text weight="semibold" size={17}>
            {current?.name}
          </Text>
          <Text tone="muted" size={13}>
            {history.length} session{history.length === 1 ? "" : "s"}
          </Text>
        </View>
        <SymbolView name="chevron.up.chevron.down" tintColor={c.inkMuted} size={14} />
      </Pressable>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {records.map((r) => (
          <Card key={r.label} style={{ padding: 12, width: "48.5%" }}>
            <Text tone="muted" size={12}>
              {r.label}
            </Text>
            <Text weight="semibold" size={18} style={{ fontVariant: ["tabular-nums"] }}>
              {r.value}
            </Text>
          </Card>
        ))}
      </View>

      <Card style={{ padding: 12, gap: 10 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {options.map((m) => (
            <Chip key={m} label={METRICS[m]} selected={metric === m} onPress={() => setMetric(m)} />
          ))}
        </ScrollView>
        {points.length ? <LineChart points={points} unitLabel={axis} /> : <Text tone="muted">Nothing to chart for this yet.</Text>}
      </Card>

      <Card>
        {[...history].reverse().map((h, i) => (
          <View key={h.workout_id}>
            {i > 0 && <Divider />}
            <Pressable onPress={() => onOpenWorkout(h.workout_id)} style={({ pressed }) => ({ padding: 12, backgroundColor: pressed ? c.surfaceMuted : "transparent" })}>
              <View style={{ flexDirection: "row" }}>
                <Text weight="medium" style={{ flex: 1 }}>
                  {formatDate(new Date(h.date), tz, { weekday: "short", month: "short", day: "numeric", year: "numeric" })}
                </Text>
                <Text tone="muted" size={13}>
                  {h.sets} sets
                </Text>
              </View>
              <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 12 }}>
                {options.map((m) => (
                  <Text key={m} tone="muted" size={12} style={{ fontVariant: ["tabular-nums"] }}>
                    {METRICS[m]}: {fmt(m, h)}
                  </Text>
                ))}
              </View>
            </Pressable>
          </View>
        ))}
      </Card>
    </View>
  );
}
