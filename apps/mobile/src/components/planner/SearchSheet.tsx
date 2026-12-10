/** Find any item by words in its title or notes, then jump to it (the website's search dialog). */
import { formatDate, formatTime, type ItemWithLinks } from "@ourly/core";
import { searchItems, useClient } from "@ourly/data";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { FlatList, Modal, Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { AppData } from "@/lib/appData";
import { useColors } from "@/lib/theme";
import { Button, Divider, Field, Text } from "../ui";

export function SearchSheet({
  app,
  visible,
  onPick,
  onClose,
}: {
  app: AppData;
  visible: boolean;
  onPick: (item: ItemWithLinks) => void;
  onClose: () => void;
}) {
  const sb = useClient();
  const c = useColors();
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQuery(text.trim()), 250);
    return () => clearTimeout(t);
  }, [text]);
  const results = useQuery({
    queryKey: ["items", "search", query],
    queryFn: () => searchItems(sb, query),
    enabled: query.length >= 2,
    staleTime: 10_000,
  });
  const list = query.length >= 2 ? (results.data ?? []) : [];
  const when = (i: ItemWithLinks) => {
    const at = i.start_at ?? i.due_at;
    if (!at) return i.is_task ? "To-do, no date" : "No date";
    const d = new Date(at);
    const day = formatDate(d, app.tz, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
    return `${i.start_at ? "" : "Due "}${day}${i.all_day ? "" : ` ${formatTime(d, app.tz)}`}`;
  };
  const status =
    query.length < 2
      ? "Type at least two letters."
      : results.isError
        ? `Search failed: ${results.error instanceof Error ? results.error.message : "try again"}`
        : results.isFetching && !list.length
          ? "Searching…"
          : list.length === 0
            ? "Nothing found."
            : null;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose} onDismiss={() => setText("")}>
      <SafeAreaView edges={["bottom"]} style={{ flex: 1, backgroundColor: c.bg }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, padding: 16 }}>
          <Field
            autoFocus
            style={{ flex: 1 }}
            placeholder="Search titles and notes…"
            value={text}
            onChangeText={setText}
            returnKeyType="search"
            clearButtonMode="while-editing"
            onSubmitEditing={() => list[0] && onPick(list[0])}
          />
          <Button kind="plain" title="Cancel" onPress={onClose} />
        </View>
        {status && (
          <Text tone="muted" size={14} style={{ paddingHorizontal: 20 }}>
            {status}
          </Text>
        )}
        <FlatList
          data={list}
          keyExtractor={(i) => i.id}
          keyboardShouldPersistTaps="handled"
          ItemSeparatorComponent={() => <Divider inset={36} />}
          renderItem={({ item: i }) => (
            <Pressable
              onPress={() => onPick(i)}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                paddingHorizontal: 18,
                paddingVertical: 12,
                backgroundColor: pressed ? c.surfaceMuted : "transparent",
              })}
            >
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: app.colorFor(i.type_id).color }} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  weight="medium"
                  numberOfLines={1}
                  tone={i.completed_at ? "muted" : "ink"}
                  style={i.completed_at ? { textDecorationLine: "line-through" } : undefined}
                >
                  {i.title}
                  {i.rrule ? "  ↻" : ""}
                </Text>
                <Text size={12} tone="muted">
                  {when(i)}
                </Text>
              </View>
            </Pressable>
          )}
        />
      </SafeAreaView>
    </Modal>
  );
}
