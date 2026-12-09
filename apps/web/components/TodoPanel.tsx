"use client";
/**
 * The to-do list, shown beside the calendar. Each row is a progress bar:
 * the row fills left to right as the to-do moves along. Drag or tap the
 * strip along the bottom of a row to set how far along it is.
 */
import {
  URGENCY_LEVELS,
  formatDate,
  formatTime,
  progressAt,
  shownProgress,
  urgencyInfo,
  type ItemWithLinks,
  type TodoNode,
  type UrgencyLevel,
} from "@ourly/core";
import { createItem, scheduleItem, setCompleted, setProgress, useClient, useTodos } from "@ourly/data";
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Avatar } from "./Avatar";
import type { EditorTarget } from "./ItemEditor";
import type { AppData } from "@/lib/useAppData";

interface Actions {
  toggle: (i: ItemWithLinks) => void;
  open: (i: ItemWithLinks) => void;
  schedule: (i: ItemWithLinks) => void;
  unschedule: (i: ItemWithLinks) => void;
  progress: (i: ItemWithLinks, value: number) => void;
}

export function TodoPanel({ app, onEdit }: { app: AppData; onEdit: (target: EditorTarget) => void }) {
  const sb = useClient();
  const qc = useQueryClient();
  const { groups, archived, isLoading } = useTodos(app.me?.archive_after_days ?? 3);
  const [title, setTitle] = useState("");
  const [urgency, setUrgency] = useState<UrgencyLevel>(3);
  const [showArchive, setShowArchive] = useState(false);

  const refresh = () => qc.invalidateQueries({ queryKey: ["items"] });

  async function quickAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !app.personalCalendar) return;
    await createItem(sb, { title: title.trim(), is_task: true, urgency, time_zone: app.tz }, [app.personalCalendar.id]);
    setTitle("");
    await refresh();
  }

  const actions: Actions = {
    toggle: async (item) => { await setCompleted(sb, item, !item.completed_at); await refresh(); },
    open: (item) => onEdit({ mode: "edit", item }),
    schedule: (item) => onEdit({ mode: "edit", item, focusSchedule: true }),
    unschedule: async (item) => { await scheduleItem(sb, item.id, null, null); await refresh(); },
    progress: async (item, value) => { await setProgress(sb, item.id, value); await refresh(); },
  };

  return (
    <div className="flex h-full flex-col">
      <form onSubmit={quickAdd} className="flex items-center gap-2 border-b border-line p-2">
        <input className="input min-w-0 flex-1" placeholder="Add a to-do…" value={title} onChange={(e) => setTitle(e.target.value)} />
        <div className="flex gap-1">
          {URGENCY_LEVELS.map((u) => (
            <button type="button" key={u.level} title={u.label} aria-label={`Urgency: ${u.label}`} onClick={() => setUrgency(u.level)}
              className={`h-5 w-5 rounded-full border-2 ${urgency === u.level ? "scale-110" : "opacity-40"}`}
              style={{ background: u.color, borderColor: urgency === u.level ? "#1f2328" : u.color }} />
          ))}
        </div>
        <button className="btn-primary px-2.5">Add</button>
      </form>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {isLoading && <p className="text-sm text-ink-muted">Loading…</p>}

        <div className="space-y-4">
          {groups.map((g) => (
            <section key={g.urgency.level}>
              <h2 className="mb-1.5 flex items-center gap-2 text-sm font-semibold">
                <span className="h-3 w-3 rounded-full" style={{ background: g.urgency.color }} />
                {g.urgency.label}
                <span className="font-normal text-ink-muted">{g.todos.filter((t) => !t.item.completed_at).length}</span>
              </h2>
              {g.todos.length === 0 ? (
                <p className="pl-5 text-xs text-ink-muted">Nothing here.</p>
              ) : (
                <ul className="overflow-hidden rounded-lg border border-line">
                  {g.todos.map((t) => <TodoRow key={t.item.id} node={t} app={app} actions={actions} depth={0} />)}
                </ul>
              )}
            </section>
          ))}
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
      </div>
    </div>
  );
}

function TodoRow({ node, app, actions, depth }: { node: TodoNode<ItemWithLinks>; app: AppData; actions: Actions; depth: number }) {
  const { item } = node;
  const done = !!item.completed_at;
  const { color, unknown, type } = app.colorFor(item.type_id);
  const fill = urgencyInfo(item.urgency).color;
  const when = item.start_at
    ? `${formatDate(new Date(item.start_at), app.tz, { weekday: "short", month: "short", day: "numeric" })}${item.all_day ? "" : ` ${formatTime(new Date(item.start_at), app.tz)}`}`
    : item.due_at
      ? `Due ${formatDate(new Date(item.due_at), app.tz, { weekday: "short", month: "short", day: "numeric" })}${item.all_day ? "" : ` ${formatTime(new Date(item.due_at), app.tz)}`}`
      : null;
  const overdue = !done && item.due_at && new Date(item.due_at).getTime() < Date.now();
  const shared = item.calendar_ids.some((id) => app.familyCalendarIds.has(id));
  const assignees = item.assignee_ids.map((id) => app.people.get(id)).filter((p) => !!p);

  // While dragging, show the new value right away; save when the pointer lifts.
  const [dragValue, setDragValue] = useState<number | null>(null);
  const progress = dragValue ?? shownProgress(item);
  const track = useRef<HTMLDivElement>(null);
  const valueAt = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    return progressAt(clientX - r.left, r.width);
  };
  const commit = (value: number) => {
    setDragValue(null);
    if (value !== item.progress) actions.progress(item, value);
  };

  return (
    <>
      <li className="group relative border-b border-line bg-white last:border-b-0">
        {/* The fill: the row itself is the progress bar. */}
        <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 transition-[width] duration-200"
          style={{ width: `${progress}%`, background: fill, opacity: done ? 0.08 : 0.16 }} />

        <div className="relative flex items-center gap-3 px-3 py-2 hover:bg-black/[0.02]" style={{ paddingLeft: 12 + depth * 24 }}>
          <input type="checkbox" className="h-4 w-4 shrink-0" checked={done} onChange={() => actions.toggle(item)} aria-label="Done" />
          <button className="min-w-0 flex-1 text-left" onClick={() => actions.open(item)}>
            <span className={`block truncate text-sm ${done ? "text-ink-muted line-through" : "font-medium"}`}>{item.title}</span>
            <span className="flex flex-wrap items-center gap-x-2 text-xs text-ink-muted">
              {type && (
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full" style={{ background: color }} />
                  {unknown && "⚠ "}{type.name}
                </span>
              )}
              {when && <span className={overdue ? "font-medium text-red-600" : ""}>{when}</span>}
              {item.rrule && <span>↻</span>}
              {shared && <span>👪</span>}
              {node.children.length > 0 && <span>{node.children.filter((c) => c.item.completed_at).length}/{node.children.length} subtasks</span>}
            </span>
          </button>
          <span className="w-9 shrink-0 text-right text-xs font-medium tabular-nums" style={{ color: progress > 0 ? fill : undefined }}>
            {progress > 0 ? `${progress}%` : ""}
          </span>
          {assignees.length > 0 && (
            <span className="flex -space-x-1">{assignees.map((p) => <Avatar key={p.id} name={p.display_name} color={p.avatar_color} size={20} />)}</span>
          )}
          {!done && depth === 0 && (
            item.start_at
              ? <button className="btn-ghost text-xs text-ink-muted opacity-0 group-hover:opacity-100 max-sm:opacity-100" onClick={() => actions.unschedule(item)}>Unschedule</button>
              : <button className="btn-ghost text-xs text-accent opacity-0 group-hover:opacity-100 max-sm:opacity-100" onClick={() => actions.schedule(item)}>Schedule</button>
          )}
        </div>

        {/* Drag or tap along this strip to set progress. Arrow keys work too. */}
        {!done && (
          <div ref={track} role="slider" tabIndex={0} aria-label={`Progress for ${item.title}`}
            aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}
            className="relative h-3 cursor-ew-resize touch-none outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setDragValue(valueAt(e.clientX)); }}
            onPointerMove={(e) => { if (dragValue !== null) setDragValue(valueAt(e.clientX)); }}
            onPointerUp={(e) => { if (dragValue !== null) commit(valueAt(e.clientX)); }}
            onPointerCancel={() => setDragValue(null)}
            onKeyDown={(e) => {
              const step = e.key === "ArrowRight" || e.key === "ArrowUp" ? 10 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -10 : 0;
              if (step) { e.preventDefault(); commit(Math.min(100, Math.max(0, progress + step))); }
            }}>
            <div className="absolute inset-x-0 bottom-1 h-1 bg-line" />
            <div className="absolute bottom-1 left-0 h-1 transition-[width] duration-200" style={{ width: `${progress}%`, background: fill }} />
            <div className="absolute bottom-0 h-3 w-3 -translate-x-1/2 rounded-full border-2 border-white opacity-0 shadow group-hover:opacity-100 max-sm:opacity-100"
              style={{ left: `${progress}%`, background: fill }} />
          </div>
        )}
      </li>
      {node.children.map((c) => <TodoRow key={c.item.id} node={c} app={app} actions={actions} depth={depth + 1} />)}
    </>
  );
}
