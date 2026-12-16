import { URGENCY_LEVELS, calendarsForList, formatDate, formatTime, parseQuickAdd, type TodoList, type UrgencyLevel } from "@ourly/core";
import { createItem, keys, useClient } from "@ourly/data";
import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Alert, Pressable, View } from "react-native";
import type { AppData } from "@/lib/appData";
import { success } from "@/lib/haptics";
import { useColors } from "@/lib/theme";
import { Field, IconButton, Text } from "./ui";

/**
 * Type a to-do and hit return. `due` makes it due that day (all day). Without it,
 * a day or time at the end ("call vet tomorrow 3pm") sets the due date, like the website.
 */
export function QuickAdd({ app, due, placeholder = "Add a to-do…", list }: {
  app: AppData;
  due?: Date;
  placeholder?: string;
  /** File the new to-do under this list (a family list puts it on the family calendar). */
  list?: TodoList;
}) {
  const sb = useClient();
  const qc = useQueryClient();
  const c = useColors();
  const [title, setTitle] = useState("");
  const [urgency, setUrgency] = useState<UrgencyLevel>(3);
  const [busy, setBusy] = useState(false);

  const parsed = useMemo(() => (due ? null : parseQuickAdd(title, new Date(), app.tz)), [title, due, app.tz]);

  async function add() {
    const t = (parsed?.title ?? title).trim();
    if (!t || !app.personalCalendar || busy) return;
    setBusy(true);
    try {
      await createItem(
        sb,
        { title: t, is_task: true, urgency, time_zone: app.tz, ...(due
            ? { due_at: due.toISOString(), all_day: true }
            : parsed?.due
              ? { due_at: parsed.due.toISOString(), all_day: parsed.allDay }
              : {}), ...(list ? { list_id: list.id } : {}) },
        calendarsForList(list, app.calendars, app.personalCalendar.id),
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
      {parsed?.due && (
        <Text tone="accent" size={13} style={{ paddingLeft: 4 }}>
          Due {formatDate(parsed.due, app.tz, { weekday: "short", month: "short", day: "numeric" })}
          {parsed.allDay ? "" : ` ${formatTime(parsed.due, app.tz)}`}
        </Text>
      )}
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
