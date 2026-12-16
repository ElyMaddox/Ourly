"use client";
/**
 * Create or edit an item. One form for events and to-dos: the "When" choice
 * decides whether it is a time block, a due date, or an undated to-do.
 */
import {
  URGENCY_LEVELS,
  MAIN_LIST_NAME,
  clampProgress,
  defaultReminderMinutes,
  reminderLabel,
  reminderOptions,
  parseRule,
  type EditMode,
  type Item,
  type ItemWithLinks,
  type Occurrence,
  type Rule,
  type UrgencyLevel,
} from "@ourly/core";
import {
  buildRule,
  createItem,
  deleteOccurrence,
  editSeries,
  fetchMyItemReminders,
  setCompleted,
  setItemList,
  setMyItemReminders,
  updateItem,
  useClient,
  useTodoLists,
  type ItemDraft,
} from "@ourly/data";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { dayAfter, fromInputs, toInputDate, toInputTime } from "@/lib/forms";
import type { AppData } from "@/lib/useAppData";
import { Avatar } from "./Avatar";
import { currentSubscription } from "@/lib/push";

export type EditorTarget =
  | { mode: "create"; start?: Date; end?: Date; allDay?: boolean; when?: When; isTask?: boolean; urgency?: UrgencyLevel; listId?: string | null }
  | { mode: "edit"; item: ItemWithLinks; occurrence?: Occurrence; focusSchedule?: boolean };

type When = "block" | "due" | "none";
type Freq = "NONE" | Rule["freq"];
type Ends = "never" | "on" | "after";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];
const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function initialState(target: EditorTarget, app: AppData) {
  const tz = app.tz;
  const now = new Date();
  const roundedNow = new Date(Math.ceil(now.getTime() / (30 * 60_000)) * 30 * 60_000);
  if (target.mode === "create") {
    const start = target.start ?? roundedNow;
    const end = target.end ?? new Date(start.getTime() + 3600e3);
    const allDay = !!target.allDay;
    return {
      title: "",
      notes: "",
      typeId: "",
      isTask: !!target.isTask,
      urgency: target.urgency ?? (3 as UrgencyLevel),
      progress: 0,
      when: target.when ?? ("block" as When),
      allDay,
      startDate: toInputDate(start, tz),
      startTime: toInputTime(start, tz),
      endDate: toInputDate(allDay ? new Date(end.getTime() - 1) : end, tz),
      endTime: toInputTime(end, tz),
      dueDate: toInputDate(start, tz),
      dueTime: "",
      freq: "NONE" as Freq,
      interval: 1,
      byDay: [] as number[],
      ends: "never" as Ends,
      untilDate: "",
      count: 10,
      calendarIds: app.personalCalendar ? [app.personalCalendar.id] : [],
      assigneeIds: [] as string[],
      listId: target.listId ?? "",
    };
  }
  const { item, occurrence } = target;
  const start = occurrence?.start ?? (item.start_at ? new Date(item.start_at) : roundedNow);
  const end = occurrence?.end ?? (item.end_at ? new Date(item.end_at) : new Date(start.getTime() + 3600e3));
  const due = occurrence && occurrence.kind === "due" ? occurrence.start : item.due_at ? new Date(item.due_at) : null;
  let rule: Rule | null = null;
  try {
    rule = item.rrule ? parseRule(item.rrule) : null;
  } catch {
    rule = null;
  }
  const when: When = target.focusSchedule ? "block" : item.start_at ? "block" : item.due_at ? "due" : "none";
  return {
    title: occurrence?.title ?? item.title,
    notes: item.notes ?? "",
    typeId: item.type_id ?? "",
    isTask: item.is_task,
    urgency: (item.urgency ?? 3) as UrgencyLevel,
    progress: item.progress ?? 0,
    when,
    allDay: item.all_day,
    startDate: toInputDate(start, tz),
    startTime: toInputTime(start, tz),
    endDate: toInputDate(item.all_day ? new Date(end.getTime() - 1) : end, tz),
    endTime: toInputTime(end, tz),
    dueDate: toInputDate(due ?? start, tz),
    dueTime: due && !item.all_day ? toInputTime(due, tz) : "",
    freq: (rule?.freq ?? "NONE") as Freq,
    interval: rule?.interval ?? 1,
    byDay: rule?.byDay ?? [],
    ends: (rule?.count ? "after" : rule?.until ? "on" : "never") as Ends,
    untilDate: rule?.until ? toInputDate(rule.until, tz) : "",
    count: rule?.count ?? 10,
    calendarIds: item.calendar_ids,
    assigneeIds: item.assignee_ids,
    listId: item.list_id ?? "",
  };
}

export function ItemEditor({ target, app, onClose }: { target: EditorTarget; app: AppData; onClose: () => void }) {
  const sb = useClient();
  const qc = useQueryClient();
  const [f, setF] = useState(() => initialState(target, app));
  const initial = useRef(f);
  const dirty = f !== initial.current;
  const [step, setStep] = useState<"form" | "chooseEdit" | "chooseDelete">("form");
  const [nCount, setNCount] = useState(3);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));

  const editing = target.mode === "edit" ? target : null;
  const item = editing?.item ?? null;
  const occurrence = editing?.occurrence;
  const recurringOccurrence = !!(item?.rrule && occurrence);
  const todoLists = useTodoLists();
  /** Pick a list; a family list also puts the item on that family's calendar so everyone sees it. */
  function pickList(listId: string) {
    const list = todoLists.lists.find((l) => l.id === listId);
    const famCal = list?.family_id ? app.familyCalendars.find((c) => c.family_id === list.family_id) : undefined;
    setF((s) => ({
      ...s,
      listId,
      calendarIds: famCal && !s.calendarIds.includes(famCal.id) ? [...s.calendarIds, famCal.id] : s.calendarIds,
    }));
  }
  const tz = app.tz;

  // Assignee choices: me + members of families whose calendar is selected.
  const assigneeOptions = useMemo(() => {
    const ids = new Set<string>();
    for (const cal of app.familyCalendars) {
      if (!f.calendarIds.includes(cal.id)) continue;
      const fam = app.families.find((x) => x.id === cal.family_id);
      fam?.members.forEach((m) => ids.add(m.user_id));
    }
    return [...ids].map((id) => app.people.get(id)).filter((p) => !!p);
  }, [app.familyCalendars, app.families, app.people, f.calendarIds]);

  const subtasks = useQuery({
    queryKey: ["items", "subtasks", item?.id],
    enabled: !!item,
    queryFn: async () => {
      const { data, error } = await sb.from("items").select("*").eq("parent_id", item!.id).order("created_at");
      if (error) throw error;
      return data as Item[];
    },
  });
  const [newSubtask, setNewSubtask] = useState("");

  // Reminders are the viewer's own. null = not touched: new items follow the
  // default (to-dos with a date get one), existing items keep what's saved.
  const savedReminders = useQuery({
    queryKey: ["items", "reminders", item?.id],
    enabled: !!item,
    queryFn: () => fetchMyItemReminders(sb, item!.id),
  });
  const [reminderEdits, setReminderEdits] = useState<number[] | null>(null);
  const timed = f.when === "block" ? !f.allDay : f.when === "due" ? !!f.dueTime : false;
  const reminders = f.when === "none"
    ? []
    : reminderEdits ?? (item
      ? savedReminders.data ?? []
      : defaultReminderMinutes({ isTask: f.isTask, typeKey: app.types.find((t) => t.id === f.typeId)?.key, hasDate: true, timed }));
  const [pushOn, setPushOn] = useState(true);
  useEffect(() => {
    void currentSubscription().then((s) => setPushOn(!!s)).catch(() => setPushOn(false));
  }, []);

  /** Save the viewer's reminders on an item when they differ from what's stored. */
  async function saveReminders(itemId: string, isNew: boolean) {
    // New items always write, since the database may have added its automatic default.
    const before = savedReminders.data ?? [];
    const same = !isNew && before.length === reminders.length && before.every((m) => reminders.includes(m));
    if (!same) await setMyItemReminders(sb, itemId, reminders);
  }

  function buildValues(): Partial<ItemDraft> & { title: string } {
    const v: Partial<ItemDraft> & { title: string } = {
      title: f.title.trim(),
      notes: f.notes.trim() || null,
      type_id: f.typeId || null,
      is_task: f.isTask,
      urgency: f.isTask ? f.urgency : null,
      progress: f.isTask ? clampProgress(f.progress) : 0,
      time_zone: tz,
      start_at: null,
      end_at: null,
      due_at: null,
      all_day: false,
      rrule: null,
    };
    // Only once the lists migration has run, so saving never sends a column the database lacks.
    if (todoLists.ready) v.list_id = f.isTask ? f.listId || null : null;
    if (f.when === "block") {
      if (f.allDay) {
        v.all_day = true;
        v.start_at = fromInputs(f.startDate, "00:00", tz).toISOString();
        v.end_at = dayAfter(f.endDate < f.startDate ? f.startDate : f.endDate, tz).toISOString();
      } else {
        const s = fromInputs(f.startDate, f.startTime, tz);
        let e = fromInputs(f.endDate, f.endTime, tz);
        if (e.getTime() <= s.getTime()) e = new Date(s.getTime() + 30 * 60_000);
        v.start_at = s.toISOString();
        v.end_at = e.toISOString();
      }
    } else if (f.when === "due") {
      v.all_day = !f.dueTime;
      v.due_at = fromInputs(f.dueDate, f.dueTime || "00:00", tz).toISOString();
    }
    if (f.when !== "none" && f.freq !== "NONE") {
      v.rrule = buildRule({
        freq: f.freq,
        interval: f.interval,
        byDay: f.byDay.length ? f.byDay : undefined,
        ends:
          f.ends === "after"
            ? { kind: "after", count: Math.max(1, f.count) }
            : f.ends === "on" && f.untilDate
              ? { kind: "on", date: dayAfter(f.untilDate, tz) }
              : { kind: "never" },
      });
    }
    return v;
  }

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await qc.invalidateQueries({ queryKey: ["items"] });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStep("form");
    } finally {
      setBusy(false);
    }
  }

  function save(mode?: EditMode) {
    if (!f.title.trim()) {
      setError("Give it a title.");
      return;
    }
    if (!f.calendarIds.length) {
      setError("Pick at least one calendar.");
      return;
    }
    const values = buildValues();
    const assignees = f.assigneeIds.filter((id) => assigneeOptions.some((p) => p.id === id));
    if (!item) {
      return run(async () => {
        const created = await createItem(sb, values, f.calendarIds, assignees);
        await saveReminders(created.id, true);
      });
    }
    if (recurringOccurrence && !mode) {
      setStep("chooseEdit");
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
      return run(async () => {
        // Before the edit, so a split-off part of the series copies the new reminders.
        await saveReminders(item.id, false);
        // The list belongs to the whole series, whichever occurrence was edited.
        if (todoLists.ready && (values.list_id ?? null) !== (item.list_id ?? null)) await setItemList(sb, item.id, values.list_id ?? null);
        await editSeries(sb, {
          item,
          originalStart: occurrence!.originalStart,
          mode,
          n: nCount,
          changes,
          calendarIds: f.calendarIds,
          assigneeIds: assignees,
        });
      });
    }
    return run(async () => {
      await updateItem(sb, item.id, values, f.calendarIds, assignees);
      await saveReminders(item.id, false);
    });
  }

  /** Save a copy (with whatever is in the form now) and leave the original as it was. */
  function duplicate() {
    if (!f.title.trim()) return setError("Give it a title.");
    if (!f.calendarIds.length) return setError("Pick at least one calendar.");
    const assignees = f.assigneeIds.filter((id) => assigneeOptions.some((p) => p.id === id));
    return run(async () => {
      const copy = await createItem(sb, { ...buildValues(), parent_id: item?.parent_id ?? null, completed_at: null }, f.calendarIds, assignees);
      await saveReminders(copy.id, true);
    });
  }

  function remove(mode?: "this" | "following" | "all") {
    if (!item) return;
    if (recurringOccurrence && !mode) {
      setStep("chooseDelete");
      return;
    }
    if (!recurringOccurrence && !confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    return run(() => deleteOccurrence(sb, item, occurrence?.originalStart ?? new Date(item.start_at ?? 0), mode ?? "all"));
  }

  async function addSubtask() {
    if (!item || !newSubtask.trim()) return;
    setError(null);
    try {
      await createItem(sb, { title: newSubtask.trim(), is_task: true, parent_id: item.id, urgency: item.urgency, time_zone: tz }, item.calendar_ids);
      setNewSubtask("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    await qc.invalidateQueries({ queryKey: ["items"] });
  }

  async function toggleSubtask(s: Item) {
    setError(null);
    try {
      await setCompleted(sb, s, !s.completed_at);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    await qc.invalidateQueries({ queryKey: ["items"] });
  }

  // Escape steps back from the "which events?" question, else closes.
  // Clicking outside only closes when nothing has been typed, so a stray tap can't lose work.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || busy) return;
      e.preventDefault();
      if (step !== "form") setStep("form");
      else onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, busy, onClose]);

  // Same rule as the database: the creator, or anyone in a family whose calendar it's on.
  // Subtasks follow their parent, which the editor already let us open.
  const canDelete = !!item && (
    item.created_by === app.me?.id || !!item.parent_id || item.calendar_ids.some((id) => app.familyCalendarIds.has(id))
  );

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/30 sm:items-center sm:p-4" onClick={() => { if (!dirty && !busy) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={item ? `Edit ${item.title}` : "New item"}
        className="flex max-h-[95vh] w-full max-w-lg flex-col rounded-t-xl bg-surface shadow-xl sm:rounded-xl" onClick={(e) => e.stopPropagation()}>
        {step === "form" ? (
          <form className="flex min-h-0 flex-col" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <div className="min-h-0 space-y-4 overflow-y-auto p-4">
              <input autoFocus className="w-full border-b border-line pb-1 text-lg font-semibold outline-none focus:border-accent"
                placeholder="Title" aria-label="Title" value={f.title} onChange={(e) => set("title", e.target.value)} />

              {/* Type + task */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label" htmlFor="item-type">Type</label>
                  <div className="flex items-center gap-2">
                    <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: app.colorFor(f.typeId || null).color }} />
                    <select id="item-type" className="input" value={f.typeId} onChange={(e) => set("typeId", e.target.value)}>
                      <option value="">No type</option>
                      {app.types.map((t) => {
                        const c = app.colorFor(t.id);
                        return <option key={t.id} value={t.id}>{t.name}{c.unknown ? " (not in your types)" : ""}</option>;
                      })}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="label">To-do</label>
                  <label className="flex h-[34px] items-center gap-2 text-sm">
                    <input type="checkbox" checked={f.isTask} onChange={(e) => set("isTask", e.target.checked)} />
                    Can be checked off
                  </label>
                </div>
              </div>

              {f.isTask && (
                <div>
                  <label className="label">Urgency</label>
                  <div className="flex flex-wrap gap-1.5">
                    {URGENCY_LEVELS.map((u) => (
                      <button type="button" key={u.level} aria-pressed={f.urgency === u.level} onClick={() => set("urgency", u.level)}
                        className="rounded-full border px-2.5 py-0.5 text-xs font-medium"
                        style={f.urgency === u.level ? { background: u.color, borderColor: u.color, color: "#fff" } : { borderColor: u.color, color: u.color }}>
                        {u.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {f.isTask && todoLists.ready && todoLists.lists.length > 0 && !item?.parent_id && (
                <div>
                  <label className="label" htmlFor="item-list">List</label>
                  <select id="item-list" className="input" value={f.listId} onChange={(e) => pickList(e.target.value)}>
                    <option value="">{MAIN_LIST_NAME}</option>
                    {todoLists.lists.map((l) => (
                      <option key={l.id} value={l.id}>{l.icon ? `${l.icon} ` : ""}{l.name}</option>
                    ))}
                  </select>
                </div>
              )}

              {f.isTask && (
                <div>
                  <label className="label" htmlFor="item-progress">Progress: {f.progress}%</label>
                  <input id="item-progress" type="range" min={0} max={100} step={5} value={f.progress}
                    onChange={(e) => set("progress", Number(e.target.value))} className="w-full accent-accent" />
                </div>
              )}

              {/* When */}
              <div>
                <label className="label">When</label>
                <div className="mb-2 inline-flex rounded-md border border-line-strong p-0.5 text-sm">
                  {([["block", "Time block"], ["due", "Due date"], ["none", "No date"]] as const).map(([k, label]) => (
                    <button type="button" key={k} aria-pressed={f.when === k} onClick={() => set("when", k)}
                      className={`rounded px-2.5 py-1 ${f.when === k ? "bg-accent text-on-accent" : "text-ink-muted"}`}>{label}</button>
                  ))}
                </div>
                {f.when === "block" && (
                  <div className="space-y-2">
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={f.allDay} onChange={(e) => set("allDay", e.target.checked)} /> All day
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <input type="date" className="input" aria-label="Start date" value={f.startDate}
                        onChange={(e) => { set("startDate", e.target.value); if (f.endDate < e.target.value) set("endDate", e.target.value); }} />
                      {!f.allDay && <input type="time" className="input" aria-label="Start time" value={f.startTime} onChange={(e) => set("startTime", e.target.value)} />}
                      <input type="date" className="input" aria-label="End date" value={f.endDate} onChange={(e) => set("endDate", e.target.value)} />
                      {!f.allDay && <input type="time" className="input" aria-label="End time" value={f.endTime} onChange={(e) => set("endTime", e.target.value)} />}
                    </div>
                  </div>
                )}
                {f.when === "due" && (
                  <div className="grid grid-cols-2 gap-2">
                    <input type="date" className="input" aria-label="Due date" value={f.dueDate} onChange={(e) => set("dueDate", e.target.value)} />
                    <input type="time" className="input" aria-label="Due time (optional)" value={f.dueTime} onChange={(e) => set("dueTime", e.target.value)} placeholder="Any time" />
                  </div>
                )}
                {f.when === "none" && <p className="text-xs text-ink-muted">Stays on the to-do list only. Add a date any time to put it on the calendar.</p>}
              </div>

              {/* Repeat */}
              {f.when !== "none" && (
                <div>
                  <label className="label">Repeat</label>
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <select className="input w-auto" aria-label="Repeat" value={f.freq} onChange={(e) => set("freq", e.target.value as Freq)}>
                      <option value="NONE">Doesn&apos;t repeat</option>
                      <option value="DAILY">Daily</option>
                      <option value="WEEKLY">Weekly</option>
                      <option value="MONTHLY">Monthly</option>
                      <option value="YEARLY">Yearly</option>
                    </select>
                    {f.freq !== "NONE" && (
                      <>
                        <span>every</span>
                        <input type="number" min={1} max={99} className="input w-16" value={f.interval}
                          onChange={(e) => set("interval", Math.max(1, Number(e.target.value)))} />
                        <span>{{ DAILY: "day", WEEKLY: "week", MONTHLY: "month", YEARLY: "year" }[f.freq]}{f.interval > 1 ? "s" : ""}</span>
                      </>
                    )}
                  </div>
                  {(f.freq === "WEEKLY" || f.freq === "DAILY") && (
                    <div className="mt-2 flex flex-wrap items-center gap-1">
                      {WEEKDAYS.map((d, i) => {
                        const on = f.byDay.includes(i);
                        return (
                          <button type="button" key={i} aria-label={WEEKDAY_NAMES[i]} aria-pressed={on}
                            onClick={() => set("byDay", on ? f.byDay.filter((x) => x !== i) : [...f.byDay, i].sort())}
                            className={`h-8 w-8 rounded-full text-xs font-semibold ${on ? "bg-accent text-on-accent" : "bg-surface-muted text-ink-muted"}`}>
                            {d}
                          </button>
                        );
                      })}
                      <span className="ml-1 text-xs text-ink-muted">
                        {f.freq === "DAILY" ? (f.byDay.length ? "only on these days" : "every day; pick days to limit it") : f.byDay.length ? "" : "same weekday as the start"}
                      </span>
                    </div>
                  )}
                  {f.freq !== "NONE" && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                      <span>Ends</span>
                      <select className="input w-auto" value={f.ends} onChange={(e) => set("ends", e.target.value as Ends)}>
                        <option value="never">Never</option>
                        <option value="on">On date</option>
                        <option value="after">After</option>
                      </select>
                      {f.ends === "on" && <input type="date" className="input w-auto" value={f.untilDate} onChange={(e) => set("untilDate", e.target.value)} />}
                      {f.ends === "after" && (
                        <>
                          <input type="number" min={1} className="input w-20" value={f.count} onChange={(e) => set("count", Number(e.target.value))} />
                          <span>times</span>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Reminders */}
              <div>
                <label className="label" htmlFor="item-reminder">Remind me</label>
                {f.when === "none" ? (
                  <p className="text-xs text-ink-muted">Give it a date to get a reminder.</p>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[...reminders].sort((a, b) => a - b).map((m) => (
                        <span key={m} className="flex items-center gap-1 rounded-full border border-accent bg-accent-soft py-0.5 pr-1 pl-2.5 text-xs">
                          🔔 {reminderLabel(m, timed)}
                          <button type="button" aria-label={`Remove reminder ${reminderLabel(m, timed)}`}
                            className="rounded-full px-1 text-ink-muted hover:text-ink"
                            onClick={() => setReminderEdits(reminders.filter((x) => x !== m))}>×</button>
                        </span>
                      ))}
                      <select id="item-reminder" className="input w-auto py-0.5 text-xs" value=""
                        onChange={(e) => { if (e.target.value !== "") setReminderEdits([...reminders, Number(e.target.value)]); }}>
                        <option value="">{reminders.length ? "Add another…" : "Add a reminder…"}</option>
                        {reminderOptions(timed).filter((o) => !reminders.includes(o.minutes)).map((o) => (
                          <option key={o.minutes} value={o.minutes}>{o.label}</option>
                        ))}
                      </select>
                    </div>
                    {reminders.length > 0 && !pushOn && (
                      <p className="mt-1 text-xs text-ink-muted">
                        This device isn&apos;t set to get reminders. Turn them on in <a className="underline" href="/settings">Settings</a>.
                      </p>
                    )}
                  </>
                )}
              </div>

              {/* Calendars + assignees */}
              <div>
                <label className="label">Calendars</label>
                <div className="flex flex-wrap gap-2">
                  {app.calendars.map((c) => {
                    const on = f.calendarIds.includes(c.id);
                    return (
                      <label key={c.id} className={`flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-sm ${on ? "border-accent bg-accent-soft" : "border-line-strong"}`}>
                        <input type="checkbox" className="sr-only" checked={on}
                          onChange={() => set("calendarIds", on ? f.calendarIds.filter((x) => x !== c.id) : [...f.calendarIds, c.id])} />
                        {c.kind === "family" ? "👪 " : ""}{c.name}
                      </label>
                    );
                  })}
                </div>
              </div>
              {assigneeOptions.length > 0 && (
                <div>
                  <label className="label">For</label>
                  <div className="flex flex-wrap gap-2">
                    {assigneeOptions.map((p) => {
                      const on = f.assigneeIds.includes(p.id);
                      return (
                        <button type="button" key={p.id}
                          onClick={() => set("assigneeIds", on ? f.assigneeIds.filter((x) => x !== p.id) : [...f.assigneeIds, p.id])}
                          className={`flex items-center gap-1.5 rounded-full border py-0.5 pr-2.5 pl-0.5 text-sm ${on ? "border-accent bg-accent-soft" : "border-line-strong"}`}>
                          <Avatar name={p.display_name} color={p.avatar_color} size={22} />
                          {p.display_name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label className="label" htmlFor="item-notes">Notes</label>
                <textarea id="item-notes" className="input min-h-16" value={f.notes} onChange={(e) => set("notes", e.target.value)} />
              </div>

              {item && f.isTask && (
                <div>
                  <label className="label">Subtasks</label>
                  <ul className="space-y-1">
                    {(subtasks.data ?? []).map((s) => (
                      <li key={s.id} className="flex items-center gap-2 text-sm">
                        <input type="checkbox" checked={!!s.completed_at}
                          aria-label={`Done: ${s.title}`} onChange={() => void toggleSubtask(s)} />
                        <span className={s.completed_at ? "text-ink-muted line-through" : ""}>{s.title}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-1 flex gap-2">
                    <input className="input" placeholder="Add a subtask" aria-label="New subtask" value={newSubtask} onChange={(e) => setNewSubtask(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void addSubtask(); } }} />
                    <button type="button" className="btn" onClick={() => void addSubtask()}>Add</button>
                  </div>
                </div>
              )}

              {item && (
                <p className="text-xs text-ink-muted">
                  Created by {app.people.get(item.created_by)?.display_name ?? "someone"}
                </p>
              )}
              {error && <p role="alert" className="rounded-md bg-red-50 p-2 text-sm text-red-700">{error}</p>}
            </div>
            <div className="flex items-center gap-2 border-t border-line p-3">
              {canDelete && (
                <button type="button" className="btn-ghost text-red-600" disabled={busy} onClick={() => remove()}>
                  {confirmDelete ? "Really delete?" : "Delete"}
                </button>
              )}
              {item && (
                <button type="button" className="btn-ghost text-ink-muted" disabled={busy} onClick={() => void duplicate()}
                  title="Create a copy with these details">Duplicate</button>
              )}
              <div className="ml-auto flex gap-2">
                <button type="button" className="btn" onClick={onClose}>Cancel</button>
                <button className="btn-primary" disabled={busy}>{item ? "Save" : "Create"}</button>
              </div>
            </div>
          </form>
        ) : (
          <div className="space-y-3 p-4">
            <h2 className="font-semibold">{step === "chooseEdit" ? "Change which events?" : "Delete which events?"}</h2>
            <div className="flex flex-col gap-2">
              <button className="btn justify-start" disabled={busy}
                onClick={() => (step === "chooseEdit" ? save("this") : remove("this"))}>Only this one</button>
              {step === "chooseEdit" && (
                <div className="flex items-center gap-2">
                  <button className="btn flex-1 justify-start" disabled={busy} onClick={() => save("next")}>The next {nCount} events</button>
                  <input type="number" min={1} max={999} aria-label="How many events" className="input w-20" value={nCount} onChange={(e) => setNCount(Math.max(1, Number(e.target.value)))} />
                </div>
              )}
              <button className="btn justify-start" disabled={busy}
                onClick={() => (step === "chooseEdit" ? save("following") : remove("following"))}>This and all following</button>
              <button className="btn justify-start" disabled={busy}
                onClick={() => (step === "chooseEdit" ? save("all") : remove("all"))}>All events in the series</button>
            </div>
            {step === "chooseEdit" && (
              <p className="text-xs text-ink-muted">&quot;Only this one&quot; changes the title, notes and time. Type, calendars and people change with the other options.</p>
            )}
            <button className="btn-ghost" onClick={() => setStep("form")}>Back</button>
          </div>
        )}
      </div>
    </div>
  );
}
