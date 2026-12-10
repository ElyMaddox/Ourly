import { useTodos } from "@ourly/data";
import { useState } from "react";
import { View } from "react-native";
import { QuickAdd } from "@/components/QuickAdd";
import { Screen } from "@/components/Screen";
import { TodoRow, useTodoActions } from "@/components/TodoRow";
import { Button, Card, Empty, ErrorNote, SectionLabel, Text } from "@/components/ui";
import { useAppData } from "@/lib/appData";
import { openEditor } from "@/lib/editor";

export default function Todos() {
  const app = useAppData();
  const { groups, archived, isLoading, error, refetch, isFetching } = useTodos(app.archiveAfterDays);
  const actions = useTodoActions(app.tz, "next");
  const [showArchive, setShowArchive] = useState(false);
  const [pulled, setPulled] = useState(false);
  const total = groups.reduce((n, g) => n + g.todos.filter((t) => !t.item.completed_at).length, 0);

  return (
    <Screen
      title="To-dos"
      subtitle={isLoading ? "Loading…" : `${total} open`}
      action={{ icon: "plus", label: "New to-do", onPress: () => openEditor({ mode: "create", isTask: true, when: "none" }) }}
      onRefresh={async () => {
        setPulled(true);
        await refetch();
        setPulled(false);
      }}
      refreshing={pulled && isFetching}
    >
      <QuickAdd app={app} />
      <ErrorNote error={error} />
      {!isLoading && total === 0 && archived.length === 0 && groups.every((g) => g.todos.length === 0) && (
        <Empty icon="checklist" title="All clear" body="Add a to-do above. Press and hold one later for quick actions." />
      )}
      {groups
        .filter((g) => g.todos.length > 0)
        .map((g) => (
          <View key={g.urgency.level}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: g.urgency.color }} />
              <SectionLabel color={g.urgency.color}>
                {g.urgency.label} · {g.todos.filter((t) => !t.item.completed_at).length}
              </SectionLabel>
            </View>
            <Card>
              {g.todos.map((n, i) => (
                <TodoRow key={n.item.id} node={n} app={app} actions={actions} last={i === g.todos.length - 1} />
              ))}
            </Card>
          </View>
        ))}
      {archived.length > 0 && (
        <View style={{ gap: 8 }}>
          <Button
            kind="secondary"
            title={`${showArchive ? "Hide" : "Show"} archive (${archived.length})`}
            onPress={() => setShowArchive(!showArchive)}
          />
          {showArchive && (
            <Card>
              {archived.map((n, i) => (
                <TodoRow key={n.item.id} node={n} app={app} actions={actions} last={i === archived.length - 1} />
              ))}
            </Card>
          )}
        </View>
      )}
      <Text tone="muted" size={12} style={{ textAlign: "center" }}>
        Done to-dos stay crossed out for {app.archiveAfterDays} {app.archiveAfterDays === 1 ? "day" : "days"}, then move to the archive.
      </Text>
    </Screen>
  );
}
