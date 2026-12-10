/** Create or edit a custom exercise (the website's ExerciseForm), as a sheet. */
import { MUSCLE_GROUPS, type Exercise, type ExerciseKind } from "@ourly/core";
import { createExercise, deleteExercise, updateExercise, useGymMutation, type ExerciseDraft } from "@ourly/data";
import { useState } from "react";
import { Alert, Modal, Pressable, ScrollView, View } from "react-native";
import { useColors } from "@/lib/theme";
import { pick } from "@/lib/pick";
import { Button, ErrorNote, Field, Text } from "../ui";

export const KINDS: { value: ExerciseKind; label: string; hint: string }[] = [
  { value: "strength", label: "Weight + reps", hint: "Bench press, curls" },
  { value: "bodyweight", label: "Reps (+ optional weight)", hint: "Pull-ups, push-ups" },
  { value: "cardio", label: "Distance + time", hint: "Running, rowing" },
  { value: "timed", label: "Time only", hint: "Plank, jump rope" },
];

export function ExerciseForm({
  visible,
  exercise,
  initialName,
  used,
  onClose,
  onSaved,
}: {
  visible: boolean;
  exercise: Exercise | null;
  initialName: string;
  used: number;
  onClose: () => void;
  onSaved?: (e: Exercise) => void;
}) {
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      {visible && <Form exercise={exercise} initialName={initialName} used={used} onClose={onClose} onSaved={onSaved} />}
    </Modal>
  );
}

function Form({
  exercise,
  initialName,
  used,
  onClose,
  onSaved,
}: {
  exercise: Exercise | null;
  initialName: string;
  used: number;
  onClose: () => void;
  onSaved?: (e: Exercise) => void;
}) {
  const c = useColors();
  const [f, setF] = useState<ExerciseDraft>({
    name: exercise?.name ?? initialName,
    muscle_group: exercise?.muscle_group ?? "Chest",
    equipment: exercise?.equipment ?? "",
    kind: exercise?.kind ?? "strength",
    notes: exercise?.notes ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const save = useGymMutation(async (sb, d: ExerciseDraft): Promise<Exercise> => {
    if (!exercise) return createExercise(sb, d);
    await updateExercise(sb, exercise.id, d);
    return { ...exercise, ...d, equipment: d.equipment ?? null, notes: d.notes ?? null };
  });
  const remove = useGymMutation(deleteExercise);

  function submit() {
    if (!f.name.trim()) return setError("Give it a name.");
    save.mutate(
      { ...f, name: f.name.trim(), equipment: f.equipment?.trim() || null, notes: f.notes?.trim() || null },
      {
        onSuccess: (saved) => {
          onClose();
          onSaved?.(saved);
        },
        onError: (err) => setError(err.message),
      },
    );
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Button kind="plain" title="Cancel" onPress={onClose} />
        <Text weight="semibold" size={17} style={{ flex: 1, textAlign: "center" }}>
          {exercise ? "Edit exercise" : "New custom exercise"}
        </Text>
        <Button kind="plain" title="Save" onPress={submit} busy={save.isPending} />
      </View>
      {!exercise && (
        <Text tone="muted" size={14}>
          Only you can see your custom exercises.
        </Text>
      )}
      <ErrorNote error={error} />
      <Field autoFocus placeholder="Name" maxLength={120} value={f.name} onChangeText={(name) => setF({ ...f, name })} />
      <Pressable
        onPress={() => pick("Muscle group", MUSCLE_GROUPS.map((g) => ({ label: g, value: g as string })), f.muscle_group, (g) => setF({ ...f, muscle_group: g }))}
        style={{ backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, borderRadius: 12, padding: 14, flexDirection: "row" }}
      >
        <Text style={{ flex: 1 }}>Muscle group</Text>
        <Text tone="accent" weight="medium">
          {f.muscle_group}
        </Text>
      </Pressable>
      <Field placeholder="Equipment: barbell, machine…" maxLength={40} value={f.equipment ?? ""} onChangeText={(equipment) => setF({ ...f, equipment })} />
      <View style={{ gap: 8 }}>
        <Text tone="muted" size={12} weight="semibold" style={{ textTransform: "uppercase", letterSpacing: 0.8 }}>
          What you track
        </Text>
        {KINDS.map((k) => {
          const on = f.kind === k.value;
          return (
            <Pressable
              key={k.value}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              onPress={() => setF({ ...f, kind: k.value })}
              style={{ borderWidth: on ? 2 : 1, borderColor: on ? c.accent : c.line, backgroundColor: on ? c.accentSoft : c.surface, borderRadius: 10, padding: 10 }}
            >
              <Text weight="medium">{k.label}</Text>
              <Text tone="muted" size={12}>
                {k.hint}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Field multiline placeholder="Notes: seat height, grip, cues…" value={f.notes ?? ""} onChangeText={(notes) => setF({ ...f, notes })} style={{ minHeight: 80 }} />
      {exercise && (
        <Button
          kind="danger"
          title="Delete"
          icon="trash"
          onPress={() => {
            const warn = used ? ` It is in ${used} workout${used === 1 ? "" : "s"}, and those sets will be deleted too.` : "";
            Alert.alert(`Delete "${exercise.name}"?`, warn || undefined, [
              { text: "Cancel", style: "cancel" },
              { text: "Delete", style: "destructive", onPress: () => remove.mutate(exercise.id, { onSuccess: onClose, onError: (err) => setError(err.message) }) },
            ]);
          }}
        />
      )}
    </ScrollView>
  );
}
