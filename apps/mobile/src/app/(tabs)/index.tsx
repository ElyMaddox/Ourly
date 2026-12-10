import { addDays, agendaForDay, formatDate, overdueTodos, startOfDay } from "@ourly/core";
import { useOccurrences, useTodayTodos } from "@ourly/data";
import { useMemo, useState } from "react";
import { View } from "react-native";
import { AgendaRow } from "@/components/AgendaRow";
import { QuickAdd } from "@/components/QuickAdd";
import { Screen } from "@/components/Screen";
import { TodoRow, useTodoActions } from "@/components/TodoRow";
import { Card, Divider, Empty, ErrorNote, SectionLabel, Text } from "@/components/ui";
import { useAppData } from "@/lib/appData";
import { openEditor } from "@/lib/editor";
import { useNow } from "@/lib/useNow";

export default function Today() {
  const app = useAppData();
  const now = useNow();
  const day = startOfDay(now, app.tz);
  const dayMs = day.getTime();
  const range = useMemo(() => ({ start: new Date(dayMs), end: addDays(new Date(dayMs), 1, app.tz) }), [dayMs, app.tz]);
  const occ = useOccurrences(range);
  const { today, data: tasks, refetch, isFetching } = useTodayTodos(app.tz);
  const actions = useTodoActions(app.tz, "today");
  // Open one-off to-dos whose day has passed, shown above today's list.
  const overdue = useMemo(() => overdueTodos(tasks ?? [], new Date(dayMs), app.tz), [tasks, dayMs, app.tz]);
  const [pulled, setPulled] = useState(false);

  // To-dos are listed below; the schedule shows events (and timed to-do blocks).
  const schedule = agendaForDay(occ.occurrences, day, app.tz).filter((o) => !(o.item.is_task && o.kind === "due"));
  const open = today.filter((n) => {
    const o = actions.occurrence(n.item);
    return o ? !o.completedAt : !n.item.completed_at;
  }).length;

  async function refresh() {
    setPulled(true);
    await Promise.all([occ.refetch(), refetch(), app.refetch()]);
    setPulled(false);
  }

  return (
    <Screen
      title="Today"
      subtitle={formatDate(now, app.tz, { weekday: "long", month: "long", day: "numeric" })}
      action={{ icon: "plus", label: "New event", onPress: () => openEditor({ mode: "create" }) }}
      onRefresh={refresh}
      refreshing={pulled && (isFetching || occ.isFetching)}
    >
      <ErrorNote error={app.error ?? occ.error} />
      <View>
        <SectionLabel>Schedule</SectionLabel>
        <Card>
          {schedule.length === 0 ? (
            <Empty icon="calendar" title={occ.isLoading ? "Loading…" : "Nothing scheduled"} body={occ.isLoading ? undefined : "Tap + to add an event."} />
          ) : (
            schedule.map((o, i) => (
              <View key={o.key}>
                {i > 0 && <Divider />}
                <AgendaRow occ={o} app={app} day={day} />
              </View>
            ))
          )}
        </Card>
      </View>

      {overdue.length > 0 && (
        <View>
          <SectionLabel color="#dc2626">Overdue · {overdue.length}</SectionLabel>
          <Card>
            {overdue.map((n, i) => (
              <TodoRow key={n.item.id} node={n} app={app} actions={actions} last={i === overdue.length - 1} />
            ))}
          </Card>
        </View>
      )}

      <View>
        <SectionLabel>Due today{open ? ` · ${open} open` : ""}</SectionLabel>
        <Card>
          {today.length === 0 ? (
            <Empty icon="checkmark.circle" title="Nothing due today" />
          ) : (
            today.map((n, i) => <TodoRow key={n.item.id} node={n} app={app} actions={actions} last={i === today.length - 1} />)
          )}
        </Card>
        <View style={{ marginTop: 12 }}>
          <QuickAdd app={app} due={day} placeholder="Add something due today…" />
        </View>
      </View>
      {!app.personalCalendar && !app.loading && (
        <Text tone="muted" size={13}>
          Your personal calendar hasn't loaded yet. Pull down to refresh.
        </Text>
      )}
    </Screen>
  );
}
