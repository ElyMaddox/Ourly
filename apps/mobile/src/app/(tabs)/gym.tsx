/** GymView, same as the website: Workouts, Exercises and Progress, with lb/kg. */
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
import { useMemo, useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { Screen } from "@/components/Screen";
import { ExerciseLibrary } from "@/components/gym/ExerciseLibrary";
import { ProgressView } from "@/components/gym/ProgressView";
import { Button, Card, Divider, Empty, ErrorNote, SectionLabel, Segmented, Text } from "@/components/ui";
import { useAppData, type AppData } from "@/lib/appData";
import { openWorkout } from "@/lib/gym";
import { tap } from "@/lib/haptics";
import { usePref } from "@/lib/prefs";
import { fonts, useColors } from "@/lib/theme";

type Tab = "workouts" | "exercises" | "progress";

export default function Gym() {
  const app = useAppData();
  const c = useColors();
  const exercisesQ = useExercises();
  const logQ = useWorkoutLog();
  const [tab, setTab] = usePref<Tab>("gymTab", "workouts");
  const [progressExercise, setProgressExercise] = useState<string | null>(null);
  const unit: WeightUnit = app.me?.weight_unit === "kg" ? "kg" : "lb";
  const changeUnit = useGymMutation((sb, u: WeightUnit) => setWeightUnit(sb, app.me!.id, u), [keys.profile]);
  const exercises = useMemo(() => new Map((exercisesQ.data ?? []).map((e) => [e.id, e])), [exercisesQ.data]);
  const log: WorkoutLog = logQ.data ?? { workouts: [], sets: [] };
  const sessionsById = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const s of log.sets) m.set(s.exercise_id, (m.get(s.exercise_id) ?? new Set()).add(s.workout_id));
    return new Map([...m].map(([k, v]) => [k, v.size]));
  }, [log.sets]);
  const error = exercisesQ.error ?? logQ.error;
  const [pulled, setPulled] = useState(false);

  return (
    <Screen
      title="Gym"
      onRefresh={async () => {
        setPulled(true);
        await Promise.all([exercisesQ.refetch(), logQ.refetch()]);
        setPulled(false);
      }}
      refreshing={pulled && (exercisesQ.isFetching || logQ.isFetching)}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Segmented
            value={tab}
            onChange={(t) => {
              tap();
              setTab(t);
            }}
            options={[
              { value: "workouts", label: "Workouts" },
              { value: "exercises", label: "Exercises" },
              { value: "progress", label: "Progress" },
            ]}
          />
        </View>
        <View style={{ flexDirection: "row", gap: 2 }} accessibilityLabel="Weight unit">
          {(["lb", "kg"] as const).map((u) => (
            <Pressable
              key={u}
              accessibilityRole="button"
              accessibilityState={{ selected: unit === u }}
              onPress={() => u !== unit && changeUnit.mutate(u, { onError: (e) => Alert.alert("Couldn't change the unit", e.message) })}
              style={{ paddingHorizontal: 9, paddingVertical: 6, borderRadius: 8, backgroundColor: unit === u ? c.accentSoft : "transparent" }}
            >
              <Text size={14} style={{ color: unit === u ? c.accent : c.inkMuted, fontFamily: unit === u ? fonts.semibold : fonts.regular }}>
                {u}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {error ? (
        <ErrorNote error={`Couldn't load your workouts: ${error.message}`} />
      ) : exercisesQ.isLoading || logQ.isLoading || app.loading ? (
        <Text tone="muted" style={{ textAlign: "center", padding: 24 }}>
          Loading…
        </Text>
      ) : tab === "exercises" ? (
        <ExerciseLibrary
          exercises={exercisesQ.data ?? []}
          sessionsById={sessionsById}
          onOpen={(e) => {
            setProgressExercise(e.id);
            setTab("progress");
          }}
        />
      ) : tab === "progress" ? (
        <ProgressView log={log} exercises={exercises} unit={unit} tz={app.tz} exerciseId={progressExercise} onPickExercise={setProgressExercise} onOpenWorkout={openWorkout} />
      ) : (
        <WorkoutList log={log} exercises={exercises} unit={unit} app={app} />
      )}
    </Screen>
  );
}

function defaultTitle(tz: string): string {
  const h = toWall(new Date(), tz).hour;
  return `${h < 12 ? "Morning" : h < 17 ? "Afternoon" : "Evening"} workout`;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card style={{ flex: 1, padding: 12, alignItems: "center" }}>
      <Text weight="semibold" size={24} style={{ fontVariant: ["tabular-nums"] }}>
        {value}
      </Text>
      <Text tone="muted" size={12}>
        {label}
      </Text>
    </Card>
  );
}

function WorkoutList({ log, exercises, unit, app }: { log: WorkoutLog; exercises: Map<string, Exercise>; unit: WeightUnit; app: AppData }) {
  const c = useColors();
  const { tz } = app;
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
    start.mutate(from, { onSuccess: (w) => openWorkout(w.id), onError: (e) => Alert.alert("Couldn't start it", e.message) });

  const active = log.workouts.filter((w) => !w.ended_at);
  const streak = workoutStreak(log.workouts, new Date(), tz, app.weekStart);
  const months: { label: string; workouts: Workout[] }[] = [];
  for (const w of [...log.workouts].sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at))) {
    const label = formatDate(new Date(w.started_at), tz, { month: "long", year: "numeric" });
    const last = months[months.length - 1];
    if (last?.label === label) last.workouts.push(w);
    else months.push({ label, workouts: [w] });
  }

  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Stat label="This week" value={String(streak.thisWeek)} />
        <Stat label="Week streak" value={String(streak.weeks)} />
        <Stat label="All time" value={String(log.workouts.length)} />
      </View>

      {active.map((w) => (
        <Pressable
          key={w.id}
          onPress={() => openWorkout(w.id)}
          style={{ flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderColor: c.accent, backgroundColor: c.accentSoft, borderRadius: 12, padding: 12 }}
        >
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.accent }} />
          <View style={{ flex: 1 }}>
            <Text weight="semibold">{w.title}</Text>
            <Text tone="muted" size={12}>
              In progress, started {formatDate(new Date(w.started_at), tz, { weekday: "short", hour: "numeric", minute: "2-digit" })}
            </Text>
          </View>
          <Text tone="accent" weight="semibold" size={14}>
            Continue ›
          </Text>
        </Pressable>
      ))}

      <Button title="Start a workout" icon="figure.strengthtraining.traditional" busy={start.isPending} onPress={() => begin(null)} />

      {!log.workouts.length && (
        <Card>
          <Empty
            icon="dumbbell"
            title="No workouts yet"
            body="Start one, add exercises from the library, and log each set's weight and reps. Next time, Ourly shows what you did last time."
          />
        </Card>
      )}

      {months.map((m) => (
        <View key={m.label} style={{ gap: 8 }}>
          <SectionLabel>{m.label}</SectionLabel>
          {m.workouts.map((w) => {
            const sets = log.sets.filter((s) => s.workout_id === w.id);
            const sum = summarizeWorkout(w, sets);
            const blocks = groupSets(sets);
            return (
              <Card key={w.id}>
                <Pressable onPress={() => openWorkout(w.id)} style={({ pressed }) => ({ padding: 12, backgroundColor: pressed ? c.surfaceMuted : "transparent" })}>
                  <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
                    <Text weight="semibold" style={{ flexShrink: 1 }}>
                      {w.title}
                    </Text>
                    {!w.ended_at && (
                      <Text tone="accent" size={12} weight="medium">
                        In progress
                      </Text>
                    )}
                    <Text tone="muted" size={12} style={{ marginLeft: "auto" }}>
                      {formatDate(new Date(w.started_at), tz, { weekday: "short", month: "short", day: "numeric" })}
                    </Text>
                  </View>
                  <View style={{ flexDirection: "row", gap: 12, marginTop: 2 }}>
                    {sum.durationSec != null && (
                      <Text tone="muted" size={12}>
                        {formatDuration(sum.durationSec)}
                      </Text>
                    )}
                    <Text tone="muted" size={12}>
                      {sum.sets} sets
                    </Text>
                    {sum.volumeKg > 0 && (
                      <Text tone="muted" size={12}>
                        {formatVolume(sum.volumeKg, unit)}
                      </Text>
                    )}
                  </View>
                  {blocks.length > 0 && (
                    <View style={{ marginTop: 8, gap: 2 }}>
                      {blocks.slice(0, 6).map((b) => (
                        <View key={`${b.position}:${b.exercise_id}`} style={{ flexDirection: "row", gap: 8 }}>
                          <Text size={14} numberOfLines={1} style={{ flex: 1 }}>
                            {exercises.get(b.exercise_id)?.name ?? "Exercise"}
                          </Text>
                          <Text tone="muted" size={13} style={{ fontVariant: ["tabular-nums"] }}>
                            {describeSets(b.sets, unit) || `${b.sets.length} planned`}
                          </Text>
                        </View>
                      ))}
                      {blocks.length > 6 && (
                        <Text tone="muted" size={12}>
                          +{blocks.length - 6} more
                        </Text>
                      )}
                    </View>
                  )}
                </Pressable>
                {blocks.length > 0 && (
                  <>
                    <Divider inset={0} />
                    <Pressable onPress={() => begin(w)} disabled={start.isPending} style={{ alignItems: "flex-end", paddingHorizontal: 12, paddingVertical: 8 }}>
                      <Text tone="accent" size={13} weight="medium">
                        Repeat this workout
                      </Text>
                    </Pressable>
                  </>
                )}
              </Card>
            );
          })}
        </View>
      ))}
    </View>
  );
}
