/** One occurrence in a day's agenda: time, type color bar, title. */
import { formatTime, type Occurrence } from "@ourly/core";
import { keys, setCompleted, useClient } from "@ourly/data";
import { useQueryClient } from "@tanstack/react-query";
import { SymbolView } from "expo-symbols";
import { Alert, Pressable, View } from "react-native";
import type { AppData } from "@/lib/appData";
import { openEditor } from "@/lib/editor";
import { success, tap } from "@/lib/haptics";
import { useColors } from "@/lib/theme";
import { Checkbox, Text } from "./ui";

export function AgendaRow({ occ, app, day }: { occ: Occurrence; app: AppData; day: Date }) {
  const c = useColors();
  const sb = useClient();
  const qc = useQueryClient();
  const { color } = app.colorFor(occ.item.type_id);
  const done = !!occ.completedAt;
  const startsEarlier = occ.start.getTime() < day.getTime();
  const time = occ.allDay
    ? "All day"
    : occ.kind === "due"
      ? `Due ${formatTime(occ.start, app.tz)}`
      : startsEarlier
        ? `until ${formatTime(occ.end, app.tz)}`
        : formatTime(occ.start, app.tz);
  const endLabel = occ.kind === "block" && !occ.allDay && !startsEarlier ? formatTime(occ.end, app.tz) : null;
  const shared = occ.item.calendar_ids.some((id) => app.familyCalendarIds.has(id));

  async function toggle() {
    const next = !done;
    if (next) success();
    else tap();
    try {
      await setCompleted(sb, occ.item, next, occ.recurring ? occ.originalStart : undefined);
    } catch (e) {
      Alert.alert("Couldn't save", e instanceof Error ? e.message : String(e));
    }
    void qc.invalidateQueries({ queryKey: keys.items });
  }

  return (
    <Pressable
      onPress={() => openEditor({ mode: "edit", item: occ.item, occurrence: occ })}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingVertical: 10,
        paddingHorizontal: 14,
        backgroundColor: pressed ? c.surfaceMuted : "transparent",
      })}
    >
      <View style={{ width: 64 }}>
        <Text size={13} weight="semibold" style={{ fontVariant: ["tabular-nums"] }}>
          {time}
        </Text>
        {endLabel && (
          <Text size={12} tone="muted" style={{ fontVariant: ["tabular-nums"] }}>
            {endLabel}
          </Text>
        )}
      </View>
      <View style={{ width: 4, alignSelf: "stretch", borderRadius: 2, backgroundColor: color }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          numberOfLines={2}
          weight="medium"
          tone={done ? "muted" : "ink"}
          style={done ? { textDecorationLine: "line-through" } : undefined}
        >
          {occ.title}
        </Text>
        <View style={{ flexDirection: "row", gap: 8, marginTop: 2 }}>
          {occ.recurring && <SymbolView name="repeat" size={12} tintColor={c.inkMuted} />}
          {shared && <SymbolView name="person.2.fill" size={12} tintColor={c.inkMuted} />}
        </View>
      </View>
      {occ.item.is_task && <Checkbox checked={done} color={color} onPress={toggle} label={`Done: ${occ.title}`} />}
    </Pressable>
  );
}
