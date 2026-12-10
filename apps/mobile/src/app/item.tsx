/**
 * Create or edit an item. Same model as the website's editor (the form state
 * and the row it saves come from @ourly/core): the "When" choice decides
 * whether it's a time block, a due date, or an undated to-do.
 */
import {
  URGENCY_LEVELS,
  formToValues,
  fromInputs,
  initialFormState,
  toInputDate,
  toInputTime,
  validateForm,
  type EditMode,
  type FormFreq,
  type FormTarget,
  type ItemFormState,
} from "@ourly/core";
import {
  createItem,
  deleteOccurrence,
  editSeries,
  fetchSubtasks,
  keys,
  setCompleted,
  updateItem,
  useClient,
} from "@ourly/data";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useMemo, useState, type ReactNode } from "react";
import { ActionSheetIOS, Alert, KeyboardAvoidingView, Pressable, ScrollView, Switch, View } from "react-native";
import { Button, Card, Checkbox, Chip, Divider, Field, IconButton, Segmented, Text } from "@/components/ui";
import { useAppData } from "@/lib/appData";
import { takeEditorTarget } from "@/lib/editor";
import { success } from "@/lib/haptics";
import { useColors, useTheme } from "@/lib/theme";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];
const FREQS: { value: FormFreq; label: string }[] = [
  { value: "NONE", label: "Never" },
  { value: "DAILY", label: "Daily" },
  { value: "WEEKLY", label: "Weekly" },
  { value: "MONTHLY", label: "Monthly" },
  { value: "YEARLY", label: "Yearly" },
];
const UNIT: Record<Exclude<FormFreq, "NONE">, string> = { DAILY: "day", WEEKLY: "week", MONTHLY: "month", YEARLY: "year" };

function Section({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      {label ? (
        <Text tone="muted" size={12} weight="semibold" style={{ textTransform: "uppercase", letterSpacing: 0.8 }}>
          {label}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, paddingVertical: 8, minHeight: 48 }}>
      <Text>{label}</Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>{children}</View>
    </View>
  );
}

export default function ItemEditor() {
  const [target] = useState<FormTarget>(() => takeEditorTarget());
  const app = useAppData();
  const sb = useClient();
  const qc = useQueryClient();
  const c = useColors();
  const theme = useTheme();
  const tz = app.tz;
  const [f, setF] = useState<ItemFormState>(() => initialFormState(target, tz, app.personalCalendar?.id));
  const set = <K extends keyof ItemFormState>(k: K, v: ItemFormState[K]) => setF((s) => ({ ...s, [k]: v }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newSubtask, setNewSubtask] = useState("");

  const item = target.mode === "edit" ? target.item : null;
  const occurrence = target.mode === "edit" ? target.occurrence : undefined;
  const recurringOccurrence = !!(item?.rrule && occurrence);

  // A new item opened before calendars loaded: fill in the personal calendar once it arrives.
  if (!item && f.calendarIds.length === 0 && app.personalCalendar) set("calendarIds", [app.personalCalendar.id]);

  const assigneeOptions = useMemo(() => {
    const ids = new Set<string>();
    for (const cal of app.familyCalendars) {
      if (!f.calendarIds.includes(cal.id)) continue;
      app.families.find((x) => x.id === cal.family_id)?.members.forEach((m) => ids.add(m.user_id));
    }
    return [...ids].map((id) => app.people.get(id)).filter((p) => !!p);
  }, [app.familyCalendars, app.families, app.people, f.calendarIds]);

  const subtasks = useQuery({
    queryKey: ["items", "subtasks", item?.id],
    enabled: !!item,
    queryFn: () => fetchSubtasks(sb, item!.id),
  });

  const canDelete =
    !!item &&
    (item.created_by === app.me?.id || !!item.parent_id || item.calendar_ids.some((id) => app.familyCalendarIds.has(id)));

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      success();
      await qc.invalidateQueries({ queryKey: keys.items });
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function save(mode?: EditMode, n?: number) {
    const problem = validateForm(f);
    if (problem) {
      setError(problem);
      return;
    }
    const values = formToValues(f, tz);
    const assignees = f.assigneeIds.filter((id) => assigneeOptions.some((p) => p.id === id));
    if (!item) return run(() => createItem(sb, values, f.calendarIds, assignees));
    if (recurringOccurrence && !mode) {
      const opts = ["Only this one", "The next few…", "This and all following", "All events in the series", "Cancel"];
      const modes: EditMode[] = ["this", "next", "following", "all"];
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: "Change which events?",
          message: '"Only this one" changes the title, notes and time. Type, calendars and people change with the other options.',
          options: opts,
          cancelButtonIndex: 4,
        },
        (i) => {
          const m = modes[i];
          if (m === "next") {
            Alert.prompt(
              "How many events?",
              "This one and the ones after it, up to this many.",
              (text) => {
                const count = Math.max(1, Math.min(999, Math.round(Number(text)) || 0));
                if (count) save("next", count);
              },
              "plain-text",
              "3",
              "number-pad",
            );
          } else if (m) save(m);
        },
      );
      return;
    }
    if (recurringOccurrence && mode) {
      const rruleChanged = (values.rrule ?? null) !== (item.rrule ?? null);
      const changes = {
        title: values.title,
        notes: values.notes,
        type_id: values.type_id,
        is_task: values.is_task,
        urgency: values.urgency,
        all_day: values.all_day,
        ...(values.start_at ? { start_at: values.start_at, end_at: values.end_at! } : values.due_at ? { start_at: values.due_at } : {}),
        ...(rruleChanged && (mode === "following" || mode === "all") ? { rrule: values.rrule } : {}),
      };
      return run(() =>
        editSeries(sb, {
          item,
          originalStart: occurrence!.originalStart,
          mode,
          n: n ?? 3,
          changes,
          calendarIds: f.calendarIds,
          assigneeIds: assignees,
        }),
      );
    }
    return run(() => updateItem(sb, item.id, values, f.calendarIds, assignees));
  }

  function remove() {
    if (!item) return;
    const start = occurrence?.originalStart ?? new Date(item.start_at ?? item.due_at ?? 0);
    if (recurringOccurrence) {
      const opts = ["Only this one", "This and following", "Every repeat", "Cancel"];
      const modes = ["this", "following", "all"] as const;
      ActionSheetIOS.showActionSheetWithOptions(
        { title: "Delete which repeats?", options: opts, cancelButtonIndex: 3, destructiveButtonIndex: [0, 1, 2] },
        (i) => {
          const m = modes[i];
          if (m) void run(() => deleteOccurrence(sb, item, start, m));
        },
      );
      return;
    }
    Alert.alert(`Delete "${item.title}"?`, item.parent_id ? undefined : "Its subtasks go with it.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => void run(() => deleteOccurrence(sb, item, start, "all")) },
    ]);
  }

  /** Save a copy with whatever is in the form now; the original stays as it was. */
  function duplicate() {
    const problem = validateForm(f);
    if (problem) {
      setError(problem);
      return;
    }
    const assignees = f.assigneeIds.filter((id) => assigneeOptions.some((p) => p.id === id));
    return run(() => createItem(sb, { ...formToValues(f, tz), parent_id: item?.parent_id ?? null, completed_at: null }, f.calendarIds, assignees));
  }

  async function addSubtask() {
    if (!item || !newSubtask.trim()) return;
    try {
      await createItem(
        sb,
        { title: newSubtask.trim(), is_task: true, parent_id: item.id, urgency: item.urgency, time_zone: tz },
        item.calendar_ids,
      );
      setNewSubtask("");
      await qc.invalidateQueries({ queryKey: keys.items });
    } catch (e) {
      Alert.alert("Couldn't add it", e instanceof Error ? e.message : String(e));
    }
  }

  // Pickers show and set times in the profile's time zone, like the website.
  const picker = (date: string, time: string, onPick: (d: Date) => void, mode: "date" | "time") => (
    <DateTimePicker
      value={fromInputs(date, time || "09:00", tz)}
      mode={mode}
      display="compact"
      timeZoneName={tz}
      minuteInterval={5}
      accentColor={c.accent}
      themeVariant={theme.dark ? "dark" : "light"}
      onValueChange={(_, d) => onPick(d)}
    />
  );

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 10, paddingTop: 12, paddingBottom: 6 }}>
        <Button kind="plain" title="Cancel" onPress={() => router.back()} />
        <Text weight="semibold" size={17}>
          {item ? (f.isTask ? "Edit to-do" : "Edit event") : f.isTask ? "New to-do" : "New event"}
        </Text>
        <Button kind="plain" title="Save" onPress={() => save()} busy={busy} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
        <Field
          autoFocus={!item}
          placeholder="Title"
          value={f.title}
          onChangeText={(t) => set("title", t)}
          style={{ fontSize: 20, fontFamily: "Figtree_600SemiBold" }}
          returnKeyType="done"
        />
        {error && <Text tone="danger">{error}</Text>}

        <Card>
          <Line label="To-do (can be checked off)">
            <Switch value={f.isTask} onValueChange={(v) => set("isTask", v)} trackColor={{ true: c.accent }} />
          </Line>
          {item && f.isTask && (
            <>
              <Divider />
              <Line label="Done">
                <Checkbox
                  checked={!!(occurrence ? occurrence.completedAt : item.completed_at)}
                  color={c.accent}
                  label="Done"
                  onPress={() =>
                    void run(() =>
                      setCompleted(sb, item, !(occurrence ? occurrence.completedAt : item.completed_at), recurringOccurrence ? occurrence!.originalStart : undefined),
                    )
                  }
                />
              </Line>
            </>
          )}
        </Card>

        {f.isTask && (
          <Section label="Urgency">
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {URGENCY_LEVELS.map((u) => (
                <Chip key={u.level} label={u.label} color={u.color} selected={f.urgency === u.level} onPress={() => set("urgency", u.level)} />
              ))}
            </View>
          </Section>
        )}

        {f.isTask && (
          <Section label={`Progress · ${f.progress}%`}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <IconButton icon="minus.circle" label="Less progress" onPress={() => set("progress", Math.max(0, f.progress - 10))} size={26} />
              <View style={{ flex: 1, height: 10, borderRadius: 5, backgroundColor: c.line, overflow: "hidden" }}>
                <View style={{ width: `${f.progress}%`, height: "100%", backgroundColor: URGENCY_LEVELS[f.urgency - 1]?.color ?? c.accent }} />
              </View>
              <IconButton icon="plus.circle" label="More progress" onPress={() => set("progress", Math.min(100, f.progress + 10))} size={26} />
            </View>
          </Section>
        )}

        <Section label="When">
          <Segmented
            value={f.when}
            onChange={(v) => set("when", v)}
            options={[
              { value: "block", label: "Time" },
              { value: "due", label: "Due" },
              { value: "none", label: "No date" },
            ]}
          />
          {f.when === "block" && (
            <Card>
              <Line label="All day">
                <Switch value={f.allDay} onValueChange={(v) => set("allDay", v)} trackColor={{ true: c.accent }} />
              </Line>
              <Divider />
              <Line label="Starts">
                {picker(f.startDate, f.startTime, (d) => {
                  // Moving the start keeps the length.
                  const len = fromInputs(f.endDate, f.endTime, tz).getTime() - fromInputs(f.startDate, f.startTime, tz).getTime();
                  const end = new Date(d.getTime() + Math.max(len, 0));
                  setF((s) => ({
                    ...s,
                    startDate: toInputDate(d, tz),
                    startTime: toInputTime(d, tz),
                    endDate: toInputDate(end, tz),
                    endTime: s.allDay ? s.endTime : toInputTime(end, tz),
                  }));
                }, "date")}
                {!f.allDay &&
                  picker(f.startDate, f.startTime, (d) => {
                    const len = fromInputs(f.endDate, f.endTime, tz).getTime() - fromInputs(f.startDate, f.startTime, tz).getTime();
                    const end = new Date(d.getTime() + Math.max(len, 0));
                    setF((s) => ({ ...s, startTime: toInputTime(d, tz), endDate: toInputDate(end, tz), endTime: toInputTime(end, tz) }));
                  }, "time")}
              </Line>
              <Divider />
              <Line label="Ends">
                {picker(f.endDate, f.endTime, (d) => set("endDate", toInputDate(d, tz)), "date")}
                {!f.allDay && picker(f.endDate, f.endTime, (d) => set("endTime", toInputTime(d, tz)), "time")}
              </Line>
            </Card>
          )}
          {f.when === "due" && (
            <Card>
              <Line label="Due">{picker(f.dueDate, f.dueTime, (d) => set("dueDate", toInputDate(d, tz)), "date")}</Line>
              <Divider />
              <Line label="At a time">
                <Switch
                  value={!!f.dueTime}
                  onValueChange={(v) => set("dueTime", v ? "17:00" : "")}
                  trackColor={{ true: c.accent }}
                />
              </Line>
              {!!f.dueTime && (
                <>
                  <Divider />
                  <Line label="Time">{picker(f.dueDate, f.dueTime, (d) => set("dueTime", toInputTime(d, tz)), "time")}</Line>
                </>
              )}
            </Card>
          )}
        </Section>

        {f.when !== "none" && (
          <Section label="Repeat">
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {FREQS.map((fr) => (
                <Chip key={fr.value} label={fr.label} selected={f.freq === fr.value} onPress={() => set("freq", fr.value)} />
              ))}
            </ScrollView>
            {f.freq !== "NONE" && (
              <Card>
                <Line label="Every">
                  <IconButton icon="minus.circle" label="Fewer" onPress={() => set("interval", Math.max(1, f.interval - 1))} />
                  <Text weight="semibold" style={{ minWidth: 70, textAlign: "center" }}>
                    {f.interval} {UNIT[f.freq]}
                    {f.interval > 1 ? "s" : ""}
                  </Text>
                  <IconButton icon="plus.circle" label="More" onPress={() => set("interval", f.interval + 1)} />
                </Line>
                {(f.freq === "WEEKLY" || f.freq === "DAILY") && (
                  <>
                    <Divider />
                    <View style={{ flexDirection: "row", justifyContent: "space-between", padding: 12 }}>
                      {WEEKDAYS.map((d, i) => {
                        const on = f.byDay.includes(i);
                        return (
                          <Pressable
                            key={i}
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: on }}
                            onPress={() => set("byDay", on ? f.byDay.filter((x) => x !== i) : [...f.byDay, i].sort())}
                            style={{
                              width: 36,
                              height: 36,
                              borderRadius: 18,
                              alignItems: "center",
                              justifyContent: "center",
                              backgroundColor: on ? c.accent : c.surfaceMuted,
                            }}
                          >
                            <Text weight="semibold" style={{ color: on ? c.onAccent : c.ink }}>
                              {d}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </>
                )}
                <Divider />
                <View style={{ padding: 12, gap: 10 }}>
                  <Segmented
                    value={f.ends}
                    onChange={(v) => {
                      set("ends", v);
                      if (v === "on" && !f.untilDate) set("untilDate", f.startDate);
                    }}
                    options={[
                      { value: "never", label: "Forever" },
                      { value: "on", label: "Until" },
                      { value: "after", label: "Times" },
                    ]}
                  />
                  {f.ends === "on" && (
                    <View style={{ alignItems: "flex-start" }}>
                      {picker(f.untilDate || f.startDate, "12:00", (d) => set("untilDate", toInputDate(d, tz)), "date")}
                    </View>
                  )}
                  {f.ends === "after" && (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <IconButton icon="minus.circle" label="Fewer" onPress={() => set("count", Math.max(1, f.count - 1))} />
                      <Text weight="semibold">{f.count} times</Text>
                      <IconButton icon="plus.circle" label="More" onPress={() => set("count", f.count + 1)} />
                    </View>
                  )}
                </View>
              </Card>
            )}
          </Section>
        )}

        {app.types.length > 0 && (
          <Section label="Type">
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              <Chip label="None" selected={!f.typeId} onPress={() => set("typeId", "")} />
              {app.types.map((t) => (
                <Chip key={t.id} label={t.name} color={app.colorFor(t.id).color} selected={f.typeId === t.id} onPress={() => set("typeId", t.id)} />
              ))}
            </View>
          </Section>
        )}

        <Section label="Calendars">
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {app.calendars.map((cal) => {
              const on = f.calendarIds.includes(cal.id);
              return (
                <Chip
                  key={cal.id}
                  label={cal.kind === "personal" ? "Personal" : cal.name}
                  selected={on}
                  onPress={() => set("calendarIds", on ? f.calendarIds.filter((x) => x !== cal.id) : [...f.calendarIds, cal.id])}
                />
              );
            })}
          </View>
        </Section>

        {assigneeOptions.length > 0 && (
          <Section label="For">
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {assigneeOptions.map((p) => {
                const on = f.assigneeIds.includes(p.id);
                return (
                  <Chip
                    key={p.id}
                    label={p.display_name}
                    color={p.avatar_color}
                    selected={on}
                    onPress={() => set("assigneeIds", on ? f.assigneeIds.filter((x) => x !== p.id) : [...f.assigneeIds, p.id])}
                  />
                );
              })}
            </View>
          </Section>
        )}

        <Section label="Notes">
          <Field
            multiline
            placeholder="Add notes"
            value={f.notes}
            onChangeText={(t) => set("notes", t)}
            style={{ minHeight: 90, textAlignVertical: "top" }}
          />
        </Section>

        {item && f.isTask && !item.parent_id && (
          <Section label="Subtasks">
            <Card>
              {(subtasks.data ?? []).map((s, i) => (
                <View key={s.id}>
                  {i > 0 && <Divider />}
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 12 }}>
                    <Checkbox
                      checked={!!s.completed_at}
                      color={c.accent}
                      label={`Done: ${s.title}`}
                      onPress={async () => {
                        await setCompleted(sb, s, !s.completed_at);
                        await qc.invalidateQueries({ queryKey: keys.items });
                      }}
                    />
                    <Text tone={s.completed_at ? "muted" : "ink"} style={s.completed_at ? { textDecorationLine: "line-through", flex: 1 } : { flex: 1 }}>
                      {s.title}
                    </Text>
                  </View>
                </View>
              ))}
              {(subtasks.data ?? []).length > 0 && <Divider />}
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, padding: 8 }}>
                <Field
                  style={{ flex: 1, borderWidth: 0 }}
                  placeholder="Add a subtask"
                  value={newSubtask}
                  onChangeText={setNewSubtask}
                  onSubmitEditing={addSubtask}
                  submitBehavior="submit"
                  returnKeyType="done"
                />
                <IconButton icon="plus.circle.fill" label="Add subtask" onPress={addSubtask} />
              </View>
            </Card>
          </Section>
        )}

        <Button title={item ? "Save changes" : f.isTask ? "Add to-do" : "Add event"} onPress={() => save()} busy={busy} />
        {item && <Button kind="secondary" title="Duplicate" icon="plus.square.on.square" onPress={() => void duplicate()} disabled={busy} />}
        {canDelete && <Button kind="danger" title="Delete" icon="trash" onPress={remove} />}
        {item && (
          <Text tone="muted" size={12} style={{ textAlign: "center" }}>
            Created by {app.people.get(item.created_by)?.display_name ?? "someone"}
          </Text>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
