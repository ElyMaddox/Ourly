/**
 * The Planner's to-do list, same as the website's panel: quick add with urgency,
 * "All" (grouped by urgency, with the archive) and "Due today" (with overdue on top).
 * Rows fill as progress moves; drag the strip under a row to set it. Press and hold
 * a row to move it to another urgency, schedule or unschedule it.
 */
import {
  ALL_LISTS,
  MAIN_LIST,
  MAIN_LIST_NAME,
  inListFilter,
  listLabel,
  occurrenceOnDay,
  openCountsByList,
  overdueTodos,
  type ItemWithLinks,
  type ListFilter,
} from "@ourly/core";
import { useTaskOverrides, useTodayTodos, useTodoLists, useTodos } from "@ourly/data";
import { useCallback, useMemo, useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import type { AppData } from "@/lib/appData";
import { usePref } from "@/lib/prefs";
import { useColors } from "@/lib/theme";
import { QuickAdd } from "../QuickAdd";
import { TodoRow, useTodoActions } from "../TodoRow";
import { Button, Card, Chip, Empty, ErrorNote, Segmented, SectionLabel, Text } from "../ui";

export function TodoPanel({ app, show }: { app: AppData; show?: (item: ItemWithLinks) => boolean }) {
  const c = useColors();
  // Named lists ("Cleaning", "Yard work"); made and edited on the website.
  const todoLists = useTodoLists();
  const lists = todoLists.lists;
  const knownListIds = useMemo(() => new Set(lists.map((l) => l.id)), [lists]);
  const [pickedList, setPickedList] = usePref<ListFilter>("todoList", ALL_LISTS);
  const listFilter: ListFilter =
    !todoLists.ready || lists.length === 0 ? ALL_LISTS : pickedList === ALL_LISTS || pickedList === MAIN_LIST || knownListIds.has(pickedList) ? pickedList : ALL_LISTS;
  const currentList = lists.find((l) => l.id === listFilter);
  const showInList = useCallback(
    (item: ItemWithLinks) => (!show || show(item)) && inListFilter(item, listFilter, knownListIds),
    [show, listFilter, knownListIds],
  );
  const { groups, archived, isLoading, error, refetch, isFetching } = useTodos(app.archiveAfterDays, showInList);
  const { today, data: allTasks } = useTodayTodos(app.tz, showInList);
  const listCounts = useMemo(() => openCountsByList((allTasks ?? []).filter((t) => !show || show(t)), knownListIds), [allTasks, show, knownListIds]);
  const withCount = (label: string, f: ListFilter) => {
    const n = listCounts.get(f) ?? 0;
    return n ? `${label} ${n}` : label;
  };
  const overrides = useTaskOverrides();
  const [tab, setTab] = usePref<"all" | "today">("todoTab", "all");
  const actions = useTodoActions(app.tz, tab === "today" ? "today" : "next");
  const [showArchive, setShowArchive] = useState(false);
  const [pulled, setPulled] = useState(false);

  const overdue = useMemo(() => {
    const list = overdueTodos(allTasks ?? [], new Date(), app.tz);
    return list.filter((n) => showInList(n.item));
  }, [allTasks, app.tz, showInList]);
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
      {lists.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} accessibilityLabel="To-do lists">
          <Chip label="All lists" selected={listFilter === ALL_LISTS} onPress={() => setPickedList(ALL_LISTS)} />
          <Chip label={withCount(MAIN_LIST_NAME, MAIN_LIST)} selected={listFilter === MAIN_LIST} onPress={() => setPickedList(MAIN_LIST)} />
          {lists.map((l) => (
            <Chip key={l.id} label={withCount(listLabel(l), l.id)} selected={listFilter === l.id} onPress={() => setPickedList(l.id)} />
          ))}
        </ScrollView>
      )}
      <QuickAdd app={app} list={currentList} placeholder={currentList ? `Add to ${currentList.name}…` : undefined} />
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
