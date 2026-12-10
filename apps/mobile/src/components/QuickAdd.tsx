import { URGENCY_LEVELS, type UrgencyLevel } from "@ourly/core";
import { createItem, keys, useClient } from "@ourly/data";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Alert, Pressable, View } from "react-native";
import type { AppData } from "@/lib/appData";
import { success } from "@/lib/haptics";
import { useColors } from "@/lib/theme";
import { Field, IconButton } from "./ui";

/** Type a to-do and hit return. `due` makes it due that day (all day). */
export function QuickAdd({ app, due, placeholder = "Add a to-do…" }: { app: AppData; due?: Date; placeholder?: string }) {
  const sb = useClient();
  const qc = useQueryClient();
  const c = useColors();
  const [title, setTitle] = useState("");
  const [urgency, setUrgency] = useState<UrgencyLevel>(3);
  const [busy, setBusy] = useState(false);

  async function add() {
    const t = title.trim();
    if (!t || !app.personalCalendar || busy) return;
    setBusy(true);
    try {
      await createItem(
        sb,
        { title: t, is_task: true, urgency, time_zone: app.tz, ...(due ? { due_at: due.toISOString(), all_day: true } : {}) },
        [app.personalCalendar.id],
      );
      success();
      setTitle("");
      await qc.invalidateQueries({ queryKey: keys.items });
    } catch (e) {
      Alert.alert("Couldn't add it", e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Field
          style={{ flex: 1 }}
          placeholder={placeholder}
          value={title}
          onChangeText={setTitle}
          onSubmitEditing={add}
          returnKeyType="done"
          submitBehavior="submit"
        />
        <IconButton icon="plus.circle.fill" label="Add to-do" onPress={add} size={30} />
      </View>
      <View style={{ flexDirection: "row", gap: 10, paddingLeft: 4 }} accessibilityLabel="Urgency for the new to-do">
        {URGENCY_LEVELS.map((u) => (
          <Pressable
            key={u.level}
            accessibilityRole="radio"
            accessibilityLabel={u.label}
            accessibilityState={{ selected: urgency === u.level }}
            hitSlop={6}
            onPress={() => setUrgency(u.level)}
            style={{
              width: 20,
              height: 20,
              borderRadius: 10,
              backgroundColor: u.color,
              opacity: urgency === u.level ? 1 : 0.35,
              borderWidth: 2,
              borderColor: urgency === u.level ? c.ink : u.color,
            }}
          />
        ))}
      </View>
    </View>
  );
}
