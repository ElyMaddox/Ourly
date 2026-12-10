/** Browse built-in exercises and manage your own (the website's Exercises tab). */
import { MUSCLE_GROUPS, type Exercise } from "@ourly/core";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useColors } from "@/lib/theme";
import { Button, Card, Chip, Divider, Field, Row, SectionLabel, Text } from "../ui";
import { ExerciseForm, KINDS } from "./ExerciseForm";

export function ExerciseLibrary({
  exercises,
  sessionsById,
  onOpen,
}: {
  exercises: Exercise[];
  sessionsById: Map<string, number>;
  onOpen: (e: Exercise) => void;
}) {
  const c = useColors();
  const [q, setQ] = useState("");
  const [group, setGroup] = useState<string | null>(null);
  const [editing, setEditing] = useState<Exercise | "new" | null>(null);
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return exercises.filter((e) => (!group || e.muscle_group === group) && (!needle || e.name.toLowerCase().includes(needle)));
  }, [exercises, q, group]);
  const groups = MUSCLE_GROUPS.filter((g) => list.some((e) => e.muscle_group === g));

  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Field style={{ flex: 1 }} placeholder="Search exercises" value={q} onChangeText={setQ} clearButtonMode="while-editing" />
        <Button title="+ Custom" onPress={() => setEditing("new")} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {MUSCLE_GROUPS.filter((g) => exercises.some((e) => e.muscle_group === g)).map((g) => (
          <Chip key={g} label={g} selected={group === g} onPress={() => setGroup(group === g ? null : g)} />
        ))}
      </ScrollView>
      {groups.map((g) => (
        <View key={g}>
          <SectionLabel>{g}</SectionLabel>
          <Card>
            {list
              .filter((e) => e.muscle_group === g)
              .map((e, i) => {
                const n = sessionsById.get(e.id) ?? 0;
                return (
                  <View key={e.id}>
                    {i > 0 && <Divider />}
                    <Row onPress={() => onOpen(e)} accessibilityHint="Shows its progress">
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                          <Text weight="medium">{e.name}</Text>
                          {e.owner_id && (
                            <View style={{ backgroundColor: c.accentSoft, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1 }}>
                              <Text size={10} weight="semibold" tone="accent">
                                Custom
                              </Text>
                            </View>
                          )}
                        </View>
                        <Text tone="muted" size={12}>
                          {[e.equipment, KINDS.find((k) => k.value === e.kind)?.label].filter(Boolean).join(" · ")}
                        </Text>
                      </View>
                      {n > 0 && (
                        <Text tone="muted" size={12}>
                          {n} workout{n === 1 ? "" : "s"}
                        </Text>
                      )}
                      {e.owner_id && (
                        <Pressable hitSlop={8} onPress={() => setEditing(e)}>
                          <Text tone="accent" size={13} weight="medium">
                            Edit
                          </Text>
                        </Pressable>
                      )}
                    </Row>
                  </View>
                );
              })}
          </Card>
        </View>
      ))}
      {!list.length && (
        <View style={{ alignItems: "center", gap: 10, padding: 20 }}>
          <Text tone="muted">No exercises match.</Text>
          <Button kind="secondary" title={`+ Create ${q.trim() ? `"${q.trim()}"` : "a custom exercise"}`} onPress={() => setEditing("new")} />
        </View>
      )}
      <ExerciseForm
        visible={!!editing}
        exercise={editing && editing !== "new" ? editing : null}
        initialName={editing === "new" ? q : ""}
        used={editing && editing !== "new" ? (sessionsById.get(editing.id) ?? 0) : 0}
        onClose={() => setEditing(null)}
      />
    </View>
  );
}
