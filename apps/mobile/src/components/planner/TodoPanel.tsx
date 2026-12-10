/**
 * The Planner's to-do list, same as the website's panel: quick add with urgency,
 * "All" (grouped by urgency, with the archive) and "Due today" (with overdue on top).
 * Rows fill as progress moves; drag the strip under a row to set it. Press and hold
 * a row to move it to another urgency, schedule or unschedule it.
 */
import { occurrenceOnDay, overdueTodos, type ItemWithLinks } from "@ourly/core";
import { useTaskOverrides, useTodayTodos, useTodos } from "@ourly/data";
import { useMemo, useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import type { AppData } from "@/lib/appData";
import { usePref } from "@/lib/prefs";
import { useColors } from "@/lib/theme";
import { QuickAdd } from "../QuickAdd";
import { TodoRow, useTodoActions } from "../TodoRow";
import { Button, Card, Empty, ErrorNote, Segmented, SectionLabel, Text } from "../ui";

export function TodoPanel({ app, show }: { app: AppData; show?: (item: ItemWithLinks) => boolean }) {
  const c = useColors();
  const { groups, archived, isLoading, error, refetch, isFetching } = useTodos(app.archiveAfterDays, show);
  const { today, data: allTasks } = useTodayTodos(app.tz, show);
  const overrides = useTaskOverrides();
  const [tab, setTab] = usePref<"all" | "today">("todoTab", "all");
  const actions = useTodoActions(app.tz, tab === "today" ? "today" : "next");
  const [showArchive, setShowArchive] = useState(false);
  const [pulled, setPulled] = useState(false);

  const overdue = useMemo(() => {
    const list = overdueTodos(allTasks ?? [], new Date(), app.tz);
    return show ? list.filter((n) => show(n.item)) : list;
  }, [allTasks, app.tz, show]);
  const openToday = today.filter((n) => {
    const o = n.item.rrule ? occurrenceOnDay(n.item, overrides, new Date(), app.tz) : null;
    return o ? !o.completedAt : !n.item.completed_at;
  }).length;

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 16 }}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={pulled && isFetching}
          tintColor={c.accent}
          onRefresh={async () => {
            setPulled(true);
            await refetch();
            setPulled(false);
          }}
        />
      }
    >
      <QuickAdd app={app} />
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: "all", label: "All" },
          { value: "today", label: `Due today ${openToday + overdue.length}` },
        ]}
      />
      <ErrorNote error={error} />
      {isLoading && <Text tone="muted">Loading…</Text>}

      {tab === "today" ? (
        <>
          {overdue.length > 0 && (
            <View>
              <SectionLabel color="#dc2626">Overdue · {overdue.length}</SectionLabel>
              <Card style={{ borderColor: "#fecaca" }}>
                {overdue.map((n, i) => (
                  <TodoRow key={n.item.id} node={n} app={app} actions={actions} last={i === overdue.length - 1} />
                ))}
              </Card>
            </View>
          )}
          {today.length === 0 ? (
            !isLoading && (
              <Card>
                <Empty icon="checkmark.circle" title="Nothing due today." />
              </Card>
            )
          ) : (
            <Card>
              {today.map((n, i) => (
                <TodoRow key={n.item.id} node={n} app={app} actions={actions} last={i === today.length - 1} />
              ))}
            </Card>
          )}
        </>
      ) : (
        <>
          {groups.map((g) => (
            <View key={g.urgency.level}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 }}>
                <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: g.urgency.color }} />
                <Text weight="semibold" size={14}>
                  {g.urgency.label}
                </Text>
                <Text tone="muted" size={14}>
                  {g.todos.filter((t) => !t.item.completed_at).length}
                </Text>
              </View>
              {g.todos.length === 0 ? (
                <View style={{ borderWidth: 1, borderStyle: "dashed", borderColor: c.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 }}>
                  <Text tone="muted" size={12}>
                    Nothing here.
                  </Text>
                </View>
              ) : (
                <Card>
                  {g.todos.map((n, i) => (
                    <TodoRow key={n.item.id} node={n} app={app} actions={actions} last={i === g.todos.length - 1} />
                  ))}
                </Card>
              )}
            </View>
          ))}
          {archived.length > 0 && (
            <View style={{ gap: 8 }}>
              <Button kind="secondary" title={`${showArchive ? "Hide" : "Show"} archive (${archived.length})`} onPress={() => setShowArchive(!showArchive)} />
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
            Done to-dos stay crossed out for {app.archiveAfterDays} {app.archiveAfterDays === 1 ? "day" : "days"}, then move to the archive. Press and hold a to-do for
            more.
          </Text>
        </>
      )}
    </ScrollView>
  );
}
