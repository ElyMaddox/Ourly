"use client";
/**
 * The to-do list, shown beside the calendar.
 *  - Each row is a progress bar: it fills left to right as the to-do moves along.
 *    Drag the bar along the bottom of a row (or press arrow keys on it) to set progress.
 *  - Drag a row by its grip (⋮⋮) into another urgency tier to change its urgency.
 * Both update the list instantly and save in the background.
 */
import {
  ALL_LISTS,
  URGENCY_LEVELS,
  calendarsForList,
  clampProgress,
  formatDate,
  formatTime,
  inListFilter,
  listIdForNew,
  listLabel,
  openCountsByList,
  occurrenceOnDay,
  overdueTodos,
  parseQuickAdd,
  progressAt,
  shownProgress,
  upcomingOccurrence,
  urgencyInfo,
  type ItemWithLinks,
  type ListFilter,
  type Occurrence,
  type TodoList,
  type TodoNode,
  type UrgencyLevel,
} from "@ourly/core";
import { createItem, keys, scheduleItem, setCachedOccurrenceDone, setCompleted, setProgress, setUrgency, useClient, useTaskOverrides, useTodayTodos, useTodoLists, useTodos } from "@ourly/data";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Avatar } from "./Avatar";
import { TodoListBar } from "./TodoListBar";
import { useToast } from "./Toast";
import type { EditorTarget } from "./ItemEditor";
import type { AppData } from "@/lib/useAppData";

interface Actions {
  /** For a repeating to-do, `occ` is the occurrence shown; only it is checked off. */
  toggle: (i: ItemWithLinks, occ?: Occurrence | null) => void;
  /** The occurrence a repeating top-level to-do shows (today's, or the next one coming up). */
  occurrence: (i: ItemWithLinks) => Occurrence | null;
  open: (i: ItemWithLinks) => void;
  schedule: (i: ItemWithLinks) => void;
  unschedule: (i: ItemWithLinks) => void;
  progress: (i: ItemWithLinks, value: number) => void;
  startMove: (i: ItemWithLinks, e: React.PointerEvent) => void;
  /** The named list a to-do is filed under, when the panel shows every list. */
  listOf: (i: ItemWithLinks) => TodoList | undefined;
}

interface MoveState {
  item: ItemWithLinks;
  x: number;
  y: number;
  over: UrgencyLevel | null;
}

export function TodoPanel({ app, onEdit, show }: {
  app: AppData;
  onEdit: (target: EditorTarget) => void;
  /** Calendar filter from the planner; to-dos on hidden calendars are left out. */
  show?: (item: ItemWithLinks) => boolean;
}) {
  const sb = useClient();
  const qc = useQueryClient();
  const toast = useToast();
  // Named lists ("Cleaning", "Yard work"). Hidden until the database has them.
  const todoLists = useTodoLists();
  const lists = todoLists.lists;
  const listById = useMemo(() => new Map(lists.map((l) => [l.id, l])), [lists]);
  const knownListIds = useMemo(() => new Set(listById.keys()), [listById]);
  const [pickedList, setPickedList] = useState<ListFilter>(ALL_LISTS);
  useEffect(() => {
    const saved = localStorage.getItem("ourly.todoList");
    if (saved) setPickedList(saved);
  }, []);
  const pickList = (f: ListFilter) => { setPickedList(f); localStorage.setItem("ourly.todoList", f); };
  // A remembered list that was deleted (or before lists load) falls back to showing everything.
  const listFilter: ListFilter = !todoLists.ready
    ? ALL_LISTS
    : pickedList === ALL_LISTS || pickedList === "main" || knownListIds.has(pickedList)
      ? (lists.length === 0 && pickedList === ALL_LISTS ? "main" : pickedList)
      : ALL_LISTS;
  const showInList = useCallback(
    (item: ItemWithLinks) => (!show || show(item)) && inListFilter(item, listFilter, knownListIds),
    [show, listFilter, knownListIds],
  );
  const { groups, archived, isLoading } = useTodos(app.me?.archive_after_days ?? 3, showInList);
  const { today, data: allTasks } = useTodayTodos(app.tz, showInList);
  const listCounts = useMemo(
    () => openCountsByList((allTasks ?? []).filter((t) => !show || show(t)), knownListIds),
    [allTasks, show, knownListIds],
  );
  const overrides = useTaskOverrides();
  // Open one-off to-dos whose day has passed; shown on top of "Due today".
  const overdue = useMemo(() => {
    const list = overdueTodos(allTasks ?? [], new Date(), app.tz);
    return list.filter((n) => showInList(n.item));
  }, [allTasks, app.tz, showInList]);
  const [tab, setTab] = useState<"all" | "today">("all");
  useEffect(() => {
    if (localStorage.getItem("ourly.todoTab") === "today") setTab("today");
  }, []);
  const pickTab = (t: "all" | "today") => { setTab(t); localStorage.setItem("ourly.todoTab", t); };
  const [title, setTitle] = useState("");
  const [urgency, setNewUrgency] = useState<UrgencyLevel>(3);
  const [showArchive, setShowArchive] = useState(false);
  const [move, setMove] = useState<MoveState | null>(null);
  const moveRef = useRef<MoveState | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: keys.items });

  /** Change one task in the cached list right away, then save. On failure the refresh puts it back. */
  async function optimistic(id: string, patch: Partial<ItemWithLinks>, save: () => Promise<unknown>, what = "save that") {
    await qc.cancelQueries({ queryKey: keys.tasks });
    qc.setQueryData<ItemWithLinks[]>(keys.tasks, (old) => old?.map((t) => (t.id === id ? { ...t, ...patch } : t)));
    try {
      await save();
    } catch (e) {
      toast.fail(what, e);
    } finally {
      void refresh();
    }
  }

  const [adding, setAdding] = useState(false);
  // "Call vet tomorrow 3pm" sets a due date; show it before saving so it never surprises.
  const quickDue = useMemo(() => {
    const p = parseQuickAdd(title, new Date(), app.tz);
    return p.due ? p : null;
  }, [title, app.tz]);
  async function quickAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !app.personalCalendar || adding) return;
    setAdding(true);
    try {
      const parsed = parseQuickAdd(title, new Date(), app.tz);
      // Added while a named list is showing: file it there (on the family calendar for a family list).
      const listId = listIdForNew(listFilter);
      const list = listId ? listById.get(listId) : undefined;
      const calendarIds = calendarsForList(list, app.calendars, app.personalCalendar.id);
      await createItem(
        sb,
        {
          title: parsed.title, is_task: true, urgency, time_zone: app.tz, due_at: parsed.due?.toISOString() ?? null, all_day: parsed.allDay,
          ...(listId ? { list_id: listId } : {}),
        },
        calendarIds,
      );
      setTitle("");
      await refresh();
    } catch (err) {
      toast.fail("add that to-do", err);
    } finally {
      setAdding(false);
    }
  }

  // Dragging a row between urgency tiers (mouse and touch).
  useEffect(() => {
    if (!move) return;
    const tierAt = (x: number, y: number): UrgencyLevel | null => {
      const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-urgency]");
      return el ? (Number(el.dataset.urgency) as UrgencyLevel) : null;
    };
    const onMove = (e: PointerEvent) => {
      const next = { ...moveRef.current!, x: e.clientX, y: e.clientY, over: tierAt(e.clientX, e.clientY) };
      moveRef.current = next;
      setMove(next);
    };
    const onUp = () => {
      const m = moveRef.current;
      moveRef.current = null;
      setMove(null);
      if (m?.over && m.over !== (m.item.urgency ?? 3)) {
        void optimistic(m.item.id, { urgency: m.over }, () => setUrgency(sb, m.item.id, m.over!), "change the urgency");
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [move !== null]);

  // Which occurrence each repeating to-do shows: today's on "Due today", else the next one coming up.
  const occurrenceFor = useMemo(() => {
    const map = new Map<string, Occurrence | null>();
    const now = new Date();
    for (const t of allTasks ?? []) {
      if (!t.rrule || t.parent_id) continue;
      map.set(t.id, tab === "today" ? occurrenceOnDay(t, overrides, now, app.tz) : upcomingOccurrence(t, overrides, now, app.tz));
    }
    return map;
  }, [allTasks, overrides, tab, app.tz]);
  const openToday = today.filter((n) => {
    const o = n.item.rrule ? occurrenceOnDay(n.item, overrides, new Date(), app.tz) : null;
    return o ? !o.completedAt : !n.item.completed_at;
  }).length;

  const actions: Actions = {
    occurrence: (item) => occurrenceFor.get(item.id) ?? null,
    toggle: (item, occ) => {
      if (occ) {
        const done = !occ.completedAt;
        void optimistic(item.id, {}, async () => {
          await setCachedOccurrenceDone(qc, item.id, occ.originalStart, done);
          await setCompleted(sb, item, done, occ.originalStart);
        }, done ? "check it off" : "un-check it");
        return;
      }
      const done = !item.completed_at;
      void optimistic(item.id, { completed_at: done ? new Date().toISOString() : null }, () => setCompleted(sb, item, done), done ? "check it off" : "un-check it");
    },
    open: (item) => onEdit({ mode: "edit", item }),
    schedule: (item) => onEdit({ mode: "edit", item, focusSchedule: true }),
    unschedule: (item) => void optimistic(item.id, { start_at: null, end_at: null, rrule: null }, () => scheduleItem(sb, item.id, null, null), "unschedule it"),
    progress: (item, value) => void optimistic(item.id, { progress: value }, () => setProgress(sb, item.id, value), "save progress"),
    startMove: (item, e) => {
      e.preventDefault();
      const m = { item, x: e.clientX, y: e.clientY, over: (item.urgency ?? 3) as UrgencyLevel };
      moveRef.current = m;
      setMove(m);
    },
    listOf: (item) => (listFilter === ALL_LISTS && item.list_id ? listById.get(item.list_id) : undefined),
  };
  const addPlaceholder = listFilter !== ALL_LISTS && listFilter !== "main" && listById.get(listFilter)
    ? `Add to ${listById.get(listFilter)!.name}…`
    : "Add a to-do…";

  return (
    <div className={`flex h-full flex-col ${move ? "cursor-grabbing select-none" : ""}`}>
      <form onSubmit={quickAdd} className="flex items-center gap-2 border-b border-line p-2">
        <input className="input min-w-0 flex-1" placeholder={addPlaceholder} title="End with a day or time to set a due date, e.g. “tomorrow 3pm”" aria-label="New to-do" value={title} onChange={(e) => setTitle(e.target.value)} />
        <div className="flex gap-1">
          {URGENCY_LEVELS.map((u) => (
            <button type="button" key={u.level} title={u.label} aria-label={`Urgency: ${u.label}`} onClick={() => setNewUrgency(u.level)}
              className={`h-5 w-5 rounded-full border-2 ${urgency === u.level ? "scale-110" : "opacity-40"}`}
              style={{ background: u.color, borderColor: urgency === u.level ? "var(--color-ink)" : u.color }} />
          ))}
        </div>
        <button className="btn-primary px-2.5" disabled={adding}>Add</button>
      </form>

      {quickDue && (
        <p className="border-b border-line bg-accent-soft/50 px-3 py-1 text-xs text-accent" aria-live="polite">
          Due {formatDate(quickDue.due!, app.tz, { weekday: "short", month: "short", day: "numeric" })}{quickDue.allDay ? "" : ` ${formatTime(quickDue.due!, app.tz)}`}
        </p>
      )}
      {todoLists.ready && (
        <TodoListBar app={app} lists={lists} filter={listFilter} onPick={pickList} counts={listCounts} />
      )}
      <div className="flex items-center gap-1 border-b border-line px-2 py-1.5 text-sm" role="tablist">
        {(["all", "today"] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => pickTab(t)}
            className={`rounded-md px-2.5 py-1 font-medium ${tab === t ? "bg-accent-soft text-accent" : "text-ink-muted hover:bg-surface-muted"}`}>
            {t === "all" ? "All" : "Due today"}
            {t === "today" && <span className="ml-1 font-normal">{openToday + overdue.length}</span>}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {isLoading && <p className="text-sm text-ink-muted">Loading…</p>}

        {tab === "today" ? (<>
          {overdue.length > 0 && (
            <section className="mb-4">
              <h2 className="mb-1.5 px-1 text-sm font-semibold text-red-600">
                Overdue <span className="font-normal text-ink-muted">{overdue.length}</span>
              </h2>
              <ul className="overflow-hidden rounded-lg border border-red-200">
                {overdue.map((t) => <TodoRow key={t.item.id} node={t} app={app} actions={actions} depth={0} />)}
              </ul>
            </section>
          )}
          {today.length === 0 ? (
            !isLoading && <p className="rounded-md border border-dashed border-line px-3 py-6 text-center text-sm text-ink-muted">Nothing due today.</p>
          ) : (
            <ul className="overflow-hidden rounded-lg border border-line">
              {today.map((t) => <TodoRow key={t.item.id} node={t} app={app} actions={actions} depth={0} />)}
            </ul>
          )}
        </>) : (<>
        <div className="space-y-3">
          {groups.map((g) => {
            const isTarget = move?.over === g.urgency.level && move.over !== (move.item.urgency ?? 3);
            return (
              <section key={g.urgency.level} data-urgency={g.urgency.level}
                className="rounded-lg p-1 transition-colors"
                style={isTarget ? { background: `${g.urgency.color}1f`, outline: `2px dashed ${g.urgency.color}` } : undefined}>
                <h2 className="mb-1.5 flex items-center gap-2 px-1 text-sm font-semibold">
                  <span className="h-3 w-3 rounded-full" style={{ background: g.urgency.color }} />
                  {g.urgency.label}
                  <span className="font-normal text-ink-muted">{g.todos.filter((t) => { const o = actions.occurrence(t.item); return o ? !o.completedAt : !t.item.completed_at; }).length}</span>
                </h2>
                {g.todos.length === 0 ? (
                  <p className="rounded-md border border-dashed border-line px-3 py-2 text-xs text-ink-muted">
                    {move ? "Drop here" : "Nothing here."}
                  </p>
                ) : (
                  <ul className="overflow-hidden rounded-lg border border-line">
                    {g.todos.map((t) => (
                      <TodoRow key={t.item.id} node={t} app={app} actions={actions} depth={0} moving={move?.item.id === t.item.id} />
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>

        {archived.length > 0 && (
          <section className="mt-6">
            <button className="btn-ghost text-ink-muted" onClick={() => setShowArchive(!showArchive)}>
              {showArchive ? "Hide" : "Show"} archive ({archived.length})
            </button>
            {showArchive && (
              <ul className="mt-2 overflow-hidden rounded-lg border border-line">
                {archived.map((t) => <TodoRow key={t.item.id} node={t} app={app} actions={actions} depth={0} />)}
              </ul>
            )}
          </section>
        )}
        </>)}
      </div>

      {/* The row being dragged follows the pointer. */}
      {move && (
        <div className="pointer-events-none fixed z-50 max-w-72 truncate rounded-md border bg-surface px-3 py-1.5 text-sm font-medium shadow-lg"
          style={{ left: move.x + 12, top: move.y - 16, borderColor: urgencyInfo(move.over ?? move.item.urgency).color }}>
          {move.item.title}
        </div>
      )}
    </div>
  );
}

function TodoRow({ node, app, actions, depth, moving }: {
  node: TodoNode<ItemWithLinks>; app: AppData; actions: Actions; depth: number; moving?: boolean;
}) {
  const { item } = node;
  // A repeating to-do shows one occurrence (today's, or the next one coming up): its time and its check box.
  const occ = depth === 0 ? actions.occurrence(item) : null;
  const done = occ ? !!occ.completedAt : !!item.completed_at;
  const { color, unknown, type } = app.colorFor(item.type_id);
  const fill = urgencyInfo(item.urgency).color;
  const startAt = occ ? (occ.kind === "block" ? occ.start : null) : item.start_at ? new Date(item.start_at) : null;
  const dueAt = occ ? (occ.kind === "due" ? occ.start : null) : item.due_at ? new Date(item.due_at) : null;
  const day = (d: Date) => formatDate(d, app.tz, { weekday: "short", month: "short", day: "numeric" });
  const when = startAt
    ? `${day(startAt)}${item.all_day ? "" : ` ${formatTime(startAt, app.tz)}`}`
    : dueAt
      ? `Due ${day(dueAt)}${item.all_day ? "" : ` ${formatTime(dueAt, app.tz)}`}`
      : null;
  const overdue = !done && !!dueAt && dueAt.getTime() < Date.now();
  const shared = item.calendar_ids.some((id) => app.familyCalendarIds.has(id));
  const assignees = item.assignee_ids.map((id) => app.people.get(id)).filter((p) => !!p);
  const list = depth === 0 ? actions.listOf(item) : undefined;

  // Progress drag: the bar clicks between 5% notches as you drag and stays where you let go.
  // Pressing doesn't move it; it moves by how far you drag. A tap jumps to the tapped notch.
  const [dragValue, setDragValue] = useState<number | null>(null);
  const drag = useRef<{ x: number; from: number; moved: boolean } | null>(null);
  const [active, setActive] = useState(false);
  const rowRef = useRef<HTMLLIElement>(null);
  const saved = shownProgress({ progress: item.progress, completed_at: done ? "done" : null });
  const progress = dragValue ?? saved;
  // Hold the dragged value on screen until the list shows it, so nothing jumps after release.
  useEffect(() => {
    if (!drag.current && dragValue !== null && dragValue === saved) setDragValue(null);
  }, [saved, dragValue]);
  const width = () => rowRef.current!.getBoundingClientRect().width || 1;
  const valueAt = (clientX: number) => {
    const d = drag.current!;
    if (!d.moved) {
      if (Math.abs(clientX - d.x) < 4) return d.from;
      d.moved = true;
      d.x = clientX; // start counting from here so the bar doesn't leap
    }
    return clampProgress(d.from + ((clientX - d.x) / width()) * 100);
  };
  // The strip runs right under the check box, so a finger aiming for the box often lands here.
  const checkboxColumn = 4 + depth * 24 + 52;
  const finish = (clientX: number, touchTap = false) => {
    const d = drag.current;
    if (!d) return;
    if (touchTap && !d.moved && clientX - rowRef.current!.getBoundingClientRect().left < checkboxColumn) {
      drag.current = null;
      setActive(false);
      setDragValue(null);
      actions.toggle(item, occ);
      return;
    }
    let value: number;
    if (d.moved) value = valueAt(clientX);
    else {
      const r = rowRef.current!.getBoundingClientRect();
      value = progressAt(clientX - r.left, r.width);
    }
    drag.current = null;
    setActive(false);
    if (value === saved) setDragValue(null);
    else { setDragValue(value); actions.progress(item, value); }
  };

  return (
    <>
      <li ref={rowRef} className={`group relative border-b border-line bg-surface last:border-b-0 ${moving ? "opacity-40" : ""}`}>
        {/* The fill: the row itself is the progress bar. */}
        <div aria-hidden className={`pointer-events-none absolute inset-y-0 left-0 ${dragValue === null ? "transition-[width] duration-150" : ""}`}
          style={{ width: `${progress}%`, background: fill, opacity: done ? 0.08 : 0.16 }} />

        <div className="relative flex items-center gap-2 py-2 pr-3" style={{ paddingLeft: 4 + depth * 24 }}>
          {depth === 0 && !done ? (
            <button type="button" aria-label={`Move ${item.title} to another urgency`} title="Drag to another urgency"
              className="flex h-7 w-5 shrink-0 cursor-grab touch-none items-center justify-center rounded text-ink-muted/60 hover:bg-ink/5 hover:text-ink-muted active:cursor-grabbing"
              onPointerDown={(e) => actions.startMove(item, e)}>
              <svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor" aria-hidden>
                <circle cx="3" cy="3" r="1.5" /><circle cx="7" cy="3" r="1.5" />
                <circle cx="3" cy="8" r="1.5" /><circle cx="7" cy="8" r="1.5" />
                <circle cx="3" cy="13" r="1.5" /><circle cx="7" cy="13" r="1.5" />
              </svg>
            </button>
          ) : (
            <span className="w-5 shrink-0" />
          )}
          {/* The label is a finger-sized target around the small box. */}
          <label className="-mx-2 -my-2 flex shrink-0 cursor-pointer items-center self-stretch px-2">
            <input type="checkbox" className="h-4 w-4" checked={done} onChange={() => actions.toggle(item, occ)} aria-label={`Done: ${item.title}`} />
          </label>
          <button className="min-w-0 flex-1 text-left" onClick={() => actions.open(item)}>
            <span className={`block truncate text-sm ${done ? "text-ink-muted line-through" : "font-medium"}`}>{item.title}</span>
            <span className="flex flex-wrap items-center gap-x-2 text-xs text-ink-muted">
              {type && (
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full" style={{ background: color }} />
                  {unknown && "⚠ "}{type.name}
                </span>
              )}
              {list && <span className="rounded bg-surface-muted px-1">{listLabel(list)}</span>}
              {when && <span className={overdue ? "font-medium text-red-600" : ""}>{when}</span>}
              {item.rrule && <span>↻</span>}
              {shared && <span>👪</span>}
              {node.children.length > 0 && <span>{node.children.filter((c) => c.item.completed_at).length}/{node.children.length} subtasks</span>}
            </span>
          </button>
          <span className="w-9 shrink-0 text-right text-xs font-semibold tabular-nums" style={{ color: fill }}>
            {progress > 0 ? `${progress}%` : ""}
          </span>
          {assignees.length > 0 && (
            <span className="flex -space-x-1">{assignees.map((p) => <Avatar key={p.id} name={p.display_name} color={p.avatar_color} size={20} />)}</span>
          )}
          {!done && depth === 0 && (
            item.start_at
              ? <button className="btn-ghost text-xs text-ink-muted opacity-0 group-hover:opacity-100 focus-visible:opacity-100 max-sm:hidden" onClick={() => actions.unschedule(item)}>Unschedule</button>
              : <button className="btn-ghost text-xs text-accent opacity-0 group-hover:opacity-100 focus-visible:opacity-100 max-sm:hidden" onClick={() => actions.schedule(item)}>Schedule</button>
          )}
        </div>

        {/* Progress handle: a tall, easy-to-grab strip along the bottom of the row. */}
        {!done && (
          <div role="slider" tabIndex={0} aria-label={`Progress for ${item.title}`}
            aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}
            title="Drag to set progress"
            className="relative -mt-1 h-5 cursor-ew-resize touch-none outline-none focus-visible:bg-accent/5"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { x: e.clientX, from: progress, moved: false };
              setDragValue(progress);
              setActive(true);
            }}
            onPointerMove={(e) => { if (drag.current) setDragValue(valueAt(e.clientX)); }}
            onPointerUp={(e) => finish(e.clientX, e.pointerType === "touch")}
            onLostPointerCapture={(e) => finish(e.clientX)}
            onKeyDown={(e) => {
              const step = e.key === "ArrowRight" || e.key === "ArrowUp" ? 10 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -10 : 0;
              if (step) { e.preventDefault(); actions.progress(item, clampProgress(progress + step)); }
            }}>
            <div className="absolute inset-x-0 bottom-2 h-1.5 rounded-full bg-line/80" />
            <div className={`absolute bottom-2 left-0 h-1.5 rounded-full ${dragValue === null ? "transition-[width] duration-150" : ""}`}
              style={{ width: `${progress}%`, background: fill }} />
            <div className={`absolute bottom-[3px] h-4 w-4 -translate-x-1/2 rounded-full border-2 border-surface shadow transition-opacity ${active ? "scale-110 opacity-100" : "opacity-0 group-hover:opacity-100 max-sm:opacity-100"}`}
              style={{ left: `${progress}%`, background: fill }} />
          </div>
        )}
      </li>
      {node.children.map((c) => <TodoRow key={c.item.id} node={c} app={app} actions={actions} depth={depth + 1} />)}
    </>
  );
}
