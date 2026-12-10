/** One workout, set by set: the website's WorkoutEditor. */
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
  useExercises,
  useGymMutation,
  useUpdateSet,
  useWorkoutLog,
  type WorkoutLog,
} from "@ourly/data";
import DateTimePicker from "@react-native-community/datetimepicker";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, useMemo, useState } from "react";
import { Alert, KeyboardAvoidingView, Pressable, ScrollView, TextInput, View } from "react-native";
import { CommitField, parseNumber, parseWhole } from "@/components/gym/fields";
import { ExercisePicker } from "@/components/gym/ExercisePicker";
import { Button, Card, Checkbox, ErrorNote, Field, Text } from "@/components/ui";
import { useAppData, type AppData } from "@/lib/appData";
import { success, tap } from "@/lib/haptics";
import { fonts, useColors, useTheme } from "@/lib/theme";

export default function WorkoutScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const app = useAppData();
  const c = useColors();
  const logQ = useWorkoutLog();
  const exercisesQ = useExercises();
  const exercises = useMemo(() => new Map((exercisesQ.data ?? []).map((e) => [e.id, e])), [exercisesQ.data]);
  const log: WorkoutLog = logQ.data ?? { workouts: [], sets: [] };
  const workout = log.workouts.find((w) => w.id === id);
  const unit: WeightUnit = app.me?.weight_unit === "kg" ? "kg" : "lb";

  if (!workout) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: c.bg }}>
        <Text tone="muted">{logQ.isLoading ? "Loading…" : "This workout is gone."}</Text>
      </View>
    );
  }
  return <Editor workout={workout} log={log} exercises={exercises} unit={unit} app={app} />;
}

/** Move the start, keeping the length of a finished workout. */
function shiftStart(w: Workout, start: Date): Partial<Workout> {
  if (!w.ended_at) return { started_at: start.toISOString() };
  const length = Date.parse(w.ended_at) - Date.parse(w.started_at);
  return { started_at: start.toISOString(), ended_at: new Date(start.getTime() + length).toISOString() };
}

function shortSet(s: WorkoutSet, unit: WeightUnit): string {
  if (s.distance_m != null) return [toDistance(s.distance_m, unit), formatDuration(s.duration_sec)].filter(Boolean).join(" / ");
  if (s.weight_kg && s.reps != null) return `${toUnit(s.weight_kg, unit)} × ${s.reps}`;
  if (s.reps != null) return String(s.reps);
  return formatDuration(s.duration_sec) || "—";
}

function recentExerciseIds(log: WorkoutLog): string[] {
  const order = new Map(log.workouts.map((w) => [w.id, Date.parse(w.started_at)]));
  const latest = new Map<string, number>();
  for (const s of log.sets) {
    const t = order.get(s.workout_id) ?? 0;
    if ((latest.get(s.exercise_id) ?? -1) < t) latest.set(s.exercise_id, t);
  }
  return [...latest.entries()].sort((a, b) => b[1] - a[1]).map(([x]) => x);
}

function Editor({ workout, log, exercises, unit, app }: { workout: Workout; log: WorkoutLog; exercises: Map<string, Exercise>; unit: WeightUnit; app: AppData }) {
  const c = useColors();
  const theme = useTheme();
  const { tz } = app;
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const sets = useMemo(() => log.sets.filter((s) => s.workout_id === workout.id), [log.sets, workout.id]);
  const blocks = useMemo(() => groupSets(sets), [sets]);
  const summary = summarizeWorkout(workout, sets);
  const active = !workout.ended_at;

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
    tap();
    mAddSet.mutate(nextSetDraft(b.exercise_id, b.position, b.sets, last(b.exercise_id)), { onError });
  }
  async function finish() {
    const filled = sets.filter((s) => !s.done && (s.reps != null || s.weight_kg != null || s.duration_sec != null || s.distance_m != null));
    try {
      await Promise.all(filled.map((s) => mUpdateSet.mutateAsync({ id: s.id, changes: { done: true } })));
      await mUpdateWorkout.mutateAsync({ ended_at: new Date().toISOString() });
      success();
    } catch (e) {
      onError(e);
    }
  }
  function putOnPlanner() {
    if (!app.personalCalendar) return setError("No personal calendar found.");
    const exerciseType = app.types.find((t) => t.key === "exercise");
    const text = blocks
      .map((b) => `${exercises.get(b.exercise_id)?.name ?? "Exercise"}: ${describeSets(b.sets.map((x) => ({ ...x, done: true })), unit)}`)
      .filter((l) => !l.endsWith(": ") && !l.endsWith(": —"))
      .join("\n");
    mPlanner.mutate(
      { workout, calendarId: app.personalCalendar.id, exerciseTypeId: exerciseType?.id ?? null, timeZone: tz, summary: text },
      { onError, onSuccess: () => success() },
    );
  }
  function remove() {
    Alert.alert(`Delete "${workout.title}" and all its sets?`, undefined, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => mDeleteWorkout.mutate(workout.id, { onError, onSuccess: () => router.back() }) },
    ]);
  }

  const started = new Date(workout.started_at);
  const elapsed = active ? Math.max(0, Math.round((now - started.getTime()) / 1000)) : summary.durationSec;
  const [title, setTitle] = useState(workout.title);
  useEffect(() => setTitle(workout.title), [workout.title]);
  const [notes, setNotes] = useState(workout.notes ?? "");
  useEffect(() => setNotes(workout.notes ?? ""), [workout.notes]);

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen
        options={{
          title: workout.title,
          headerRight: () => (
            <Text tone="muted" size={14} style={{ fontVariant: ["tabular-nums"] }}>
              {active ? "⏱ " : ""}
              {formatDuration(elapsed)}
            </Text>
          ),
        }}
      />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
        {error && (
          <Pressable onPress={() => setError(null)}>
            <ErrorNote error={error} />
          </Pressable>
        )}
        <Card style={{ padding: 14, gap: 12 }}>
          <TextInput
            accessibilityLabel="Workout name"
            value={title}
            onChangeText={setTitle}
            onEndEditing={() => {
              const t = title.trim().slice(0, 120);
              if (t && t !== workout.title) mUpdateWorkout.mutate({ title: t }, { onError });
              else setTitle(workout.title);
            }}
            style={{ fontFamily: fonts.semibold, fontSize: 19, color: c.ink, borderBottomWidth: 1, borderColor: c.line, paddingBottom: 6 }}
          />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={{ flex: 1 }}>Started</Text>
            <DateTimePicker
              value={started}
              mode="datetime"
              display="compact"
              timeZoneName={tz}
              minuteInterval={5}
              accentColor={c.accent}
              themeVariant={theme.dark ? "dark" : "light"}
              onValueChange={(_, d) => mUpdateWorkout.mutate(shiftStart(workout, d), { onError })}
            />
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 14 }}>
            <Text tone="muted" size={13}>
              {summary.exercises} exercise{summary.exercises === 1 ? "" : "s"}
            </Text>
            <Text tone="muted" size={13}>
              {summary.sets} working set{summary.sets === 1 ? "" : "s"}
            </Text>
            {summary.reps > 0 && (
              <Text tone="muted" size={13}>
                {summary.reps} reps
              </Text>
            )}
            {summary.volumeKg > 0 && (
              <Text tone="muted" size={13}>
                {formatVolume(summary.volumeKg, unit)} lifted
              </Text>
            )}
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {workout.item_id ? (
              <Text tone="muted" size={13} style={{ flex: 1, alignSelf: "center" }}>
                ✓ On your Planner
              </Text>
            ) : (
              <Button kind="secondary" title="Add to Planner" style={{ flex: 1 }} busy={mPlanner.isPending} onPress={putOnPlanner} />
            )}
            {active ? (
              <Button title="Finish workout" style={{ flex: 1 }} onPress={finish} />
            ) : (
              <Button kind="secondary" title="Resume" style={{ flex: 1 }} onPress={() => mUpdateWorkout.mutate({ ended_at: null }, { onError })} />
            )}
          </View>
        </Card>

        {blocks.map((b) => {
          const lt = last(b.exercise_id);
          return (
            <ExerciseCard
              key={`${b.position}:${b.exercise_id}`}
              block={b}
              exercise={exercises.get(b.exercise_id)}
              lastTime={lt}
              lastDate={log.workouts.find((w) => w.id === lt[0]?.workout_id)?.started_at}
              unit={unit}
              tz={tz}
              onAddSet={() => addSetTo(b)}
              onUpdate={(sid, changes) => mUpdateSet.mutate({ id: sid, changes }, { onError })}
              onDelete={(sid) => mDeleteSet.mutate(sid, { onError })}
              onRemove={() =>
                Alert.alert(`Remove ${exercises.get(b.exercise_id)?.name ?? "this exercise"}?`, "Its sets in this workout are deleted.", [
                  { text: "Cancel", style: "cancel" },
                  { text: "Remove", style: "destructive", onPress: () => mRemoveExercise.mutate(b, { onError }) },
                ])
              }
            />
          );
        })}

        <Pressable
          onPress={() => setPicking(true)}
          style={({ pressed }) => ({ borderWidth: 1.5, borderStyle: "dashed", borderColor: c.lineStrong, borderRadius: 12, padding: 14, alignItems: "center", backgroundColor: pressed ? c.surfaceMuted : "transparent" })}
        >
          <Text weight="semibold" tone="accent">
            + Add exercise
          </Text>
        </Pressable>

        <Card style={{ padding: 14, gap: 6 }}>
          <Text tone="muted" size={12} weight="semibold" style={{ textTransform: "uppercase", letterSpacing: 0.8 }}>
            Notes
          </Text>
          <Field
            multiline
            placeholder="How did it go?"
            value={notes}
            onChangeText={setNotes}
            onEndEditing={() => notes !== (workout.notes ?? "") && mUpdateWorkout.mutate({ notes: notes || null }, { onError })}
            style={{ minHeight: 80, textAlignVertical: "top" }}
          />
        </Card>

        <Button kind="danger" title="Delete workout" icon="trash" onPress={remove} />
      </ScrollView>
      <ExercisePicker visible={picking} exercises={[...exercises.values()]} recentIds={recentExerciseIds(log)} onPick={addExercise} onClose={() => setPicking(false)} />
    </KeyboardAvoidingView>
  );
}

type SetChanges = Parameters<typeof updateSet>[2];
type Col = "weight" | "reps" | "distance" | "time";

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
  const c = useColors();
  const kind = exercise?.kind ?? "strength";
  const cols: Col[] = kind === "cardio" ? ["distance", "time"] : kind === "timed" ? ["time"] : ["weight", "reps"];
  const head: Record<Col, string> = { weight: kind === "bodyweight" ? `+${unit}` : unit, reps: "Reps", distance: distanceUnit(unit), time: "Time" };
  const working = lastTime.filter((s) => !s.is_warmup);
  let n = 0;
  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8, padding: 14, borderBottomWidth: 1, borderColor: c.line }}>
        <View style={{ flex: 1 }}>
          <Text weight="semibold" size={16}>
            {exercise?.name ?? "Exercise"}
          </Text>
          {working.length > 0 && lastDate && (
            <Text tone="muted" size={12}>
              Last time ({formatDate(new Date(lastDate), tz, { month: "short", day: "numeric" })}): {describeSets(working, unit)}
            </Text>
          )}
        </View>
        <Pressable hitSlop={8} onPress={onRemove} accessibilityLabel={`Remove ${exercise?.name ?? "exercise"}`}>
          <Text tone="muted" size={13}>
            Remove
          </Text>
        </Pressable>
      </View>
      <View style={{ padding: 8, gap: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 4 }}>
          <Text tone="muted" size={12} weight="medium" style={{ width: 34, textAlign: "center" }}>
            Set
          </Text>
          <Text tone="muted" size={12} weight="medium" style={{ width: 64 }}>
            Previous
          </Text>
          {cols.map((col) => (
            <Text key={col} tone="muted" size={12} weight="medium" style={{ flex: 1, textAlign: "center" }}>
              {head[col]}
            </Text>
          ))}
          <SymbolView name="checkmark" size={12} tintColor={c.inkMuted} style={{ width: 28 }} />
          <View style={{ width: 22 }} />
        </View>
        {block.sets.map((s) => {
          const label = s.is_warmup ? "W" : String(++n);
          const prev = s.is_warmup ? undefined : working[n - 1];
          return (
            <View
              key={s.id}
              style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 4, paddingVertical: 3, borderRadius: 8, backgroundColor: s.done ? "rgba(22,163,74,0.12)" : "transparent" }}
            >
              <Pressable
                accessibilityLabel={s.is_warmup ? "Warm-up set. Tap to make it a working set." : `Set ${label}. Tap to mark as a warm-up.`}
                onPress={() => onUpdate(s.id, { is_warmup: !s.is_warmup })}
                style={{ width: 34, paddingVertical: 6, alignItems: "center", borderRadius: 6 }}
              >
                <Text weight="semibold" style={{ color: s.is_warmup ? "#d97706" : c.ink }}>
                  {label}
                </Text>
              </Pressable>
              <Text tone="muted" size={12} numberOfLines={1} style={{ width: 64, fontVariant: ["tabular-nums"] }}>
                {prev ? shortSet(prev, unit) : "—"}
              </Text>
              {cols.map((col) => (
                <SetInput key={col} col={col} set={s} unit={unit} minutes={kind === "cardio"} onUpdate={(ch) => onUpdate(s.id, ch)} />
              ))}
              <View style={{ width: 28, alignItems: "center" }}>
                <Checkbox
                  checked={s.done}
                  color="#16a34a"
                  label={`Set ${label} done`}
                  onPress={() => {
                    if (!s.done) success();
                    onUpdate(s.id, { done: !s.done });
                  }}
                />
              </View>
              <Pressable hitSlop={8} accessibilityLabel={`Delete set ${label}`} onPress={() => onDelete(s.id)} style={{ width: 22, alignItems: "center" }}>
                <SymbolView name="xmark" size={12} tintColor={c.inkMuted} />
              </Pressable>
            </View>
          );
        })}
        <Button kind="plain" title="+ Add set" onPress={onAddSet} />
      </View>
    </Card>
  );
}

function SetInput({ col, set, unit, minutes, onUpdate }: { col: Col; set: WorkoutSet; unit: WeightUnit; minutes?: boolean; onUpdate: (c: SetChanges) => void }) {
  switch (col) {
    case "weight":
      return (
        <CommitField
          label="Weight"
          placeholder="0"
          value={set.weight_kg}
          format={(kg) => String(toUnit(kg, unit))}
          parse={parseNumber}
          onCommit={(v) => onUpdate({ weight_kg: v == null ? null : fromUnit(v, unit) })}
        />
      );
    case "reps":
      return (
        <CommitField
          label="Reps"
          placeholder="0"
          keyboardType="number-pad"
          value={set.reps}
          format={String}
          parse={(t) => {
            const v = parseWhole(t);
            return v == null ? null : Math.min(v, 1000);
          }}
          onCommit={(v) => onUpdate({ reps: v })}
        />
      );
    case "distance":
      return (
        <CommitField
          label="Distance"
          placeholder="0"
          value={set.distance_m}
          format={(m) => String(toDistance(m, unit))}
          parse={parseNumber}
          onCommit={(v) => onUpdate({ distance_m: v == null ? null : fromDistance(v, unit) })}
        />
      );
    case "time":
      return (
        <CommitField
          label="Time (m:ss)"
          placeholder={minutes ? "min" : "sec"}
          keyboardType="numbers-and-punctuation"
          value={set.duration_sec}
          format={formatDuration}
          parse={(t) => (minutes && /^\d+$/.test(t.trim()) ? Number(t) * 60 : parseDuration(t))}
          onCommit={(v) => onUpdate({ duration_sec: v })}
        />
      );
  }
}
