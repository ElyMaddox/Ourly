/** Search the library and pick an exercise to add to a workout (the website's picker). */
import { MUSCLE_GROUPS, type Exercise } from "@ourly/core";
import { useMemo, useState } from "react";
import { FlatList, Modal, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useColors } from "@/lib/theme";
import { Button, Chip, Divider, Field, Row, Text } from "../ui";
import { ExerciseForm } from "./ExerciseForm";

export function ExercisePicker({
  visible,
  exercises,
  recentIds,
  onPick,
  onClose,
}: {
  visible: boolean;
  exercises: Exercise[];
  recentIds: string[];
  onPick: (e: Exercise) => void;
  onClose: () => void;
}) {
  const c = useColors();
  const [q, setQ] = useState("");
  const [group, setGroup] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return exercises.filter(
      (e) =>
        (!group || e.muscle_group === group) &&
        (!needle || e.name.toLowerCase().includes(needle) || (e.equipment ?? "").toLowerCase().includes(needle)),
    );
  }, [exercises, q, group]);
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const recent = !q && !group ? recentIds.map((id) => byId.get(id)).filter((e): e is Exercise => !!e).slice(0, 6) : [];
  const groups = MUSCLE_GROUPS.filter((g) => exercises.some((e) => e.muscle_group === g));
  const rows: (Exercise | string)[] = recent.length ? ["Recent", ...recent, "All exercises", ...list] : list;

  const row = (e: Exercise) => (
    <Row onPress={() => onPick(e)}>
      <Text weight="medium" style={{ flex: 1 }}>
        {e.name}
      </Text>
      <Text tone="muted" size={12}>
        {[e.muscle_group, e.equipment].filter(Boolean).join(" · ")}
      </Text>
    </Row>
  );

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView edges={["bottom"]} style={{ flex: 1, backgroundColor: c.bg }}>
        <View style={{ padding: 16, gap: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Field style={{ flex: 1 }} placeholder="Search exercises" value={q} onChangeText={setQ} clearButtonMode="while-editing" />
            <Button kind="plain" title="Cancel" onPress={onClose} />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {groups.map((g) => (
              <Chip key={g} label={g} selected={group === g} onPress={() => setGroup(group === g ? null : g)} />
            ))}
          </ScrollView>
        </View>
        <FlatList
          data={rows}
          keyboardShouldPersistTaps="handled"
          keyExtractor={(r, i) => (typeof r === "string" ? `h${r}` : `${i < recent.length + 1 ? "r" : ""}${r.id}`)}
          ListHeaderComponent={
            <Row onPress={() => setCreating(true)}>
              <Text tone="accent" weight="semibold">
                + Create custom exercise{q.trim() ? ` "${q.trim()}"` : ""}
              </Text>
            </Row>
          }
          ItemSeparatorComponent={() => <Divider />}
          renderItem={({ item }) =>
            typeof item === "string" ? (
              <Text tone="muted" size={12} weight="semibold" style={{ paddingHorizontal: 14, paddingTop: 12, paddingBottom: 4 }}>
                {item}
              </Text>
            ) : (
              row(item)
            )
          }
          ListEmptyComponent={
            <Text tone="muted" style={{ textAlign: "center", padding: 24 }}>
              No match. Use "Create custom exercise" above.
            </Text>
          }
        />
        <ExerciseForm
          visible={creating}
          exercise={null}
          initialName={q.trim()}
          used={0}
          onClose={() => setCreating(false)}
          onSaved={(e) => {
            setCreating(false);
            onPick(e);
          }}
        />
      </SafeAreaView>
    </Modal>
  );
}
