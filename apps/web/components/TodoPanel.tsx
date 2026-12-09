"use client";
import { URGENCY_LEVELS, urgencyInfo, formatDate, formatTime, type ItemWithLinks, type TodoNode, type UrgencyLevel } from "@ourly/core";
import { createItem, scheduleItem, setCompleted, setProgress, useClient, useTodos } from "@ourly/data";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Avatar } from "@/components/Avatar";
import type { EditorTarget } from "@/components/ItemEditor";
import type { AppData } from "@/lib/useAppData";

export function TodoPanel({ app, onEdit }: { app: AppData; onEdit: (t: EditorTarget) => void }) {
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

  const actions = {
    toggle: async (item: ItemWithLinks) => { await setCompleted(sb, item, !item.completed_at); await refresh(); },
    open: (item: ItemWithLinks) => onEdit({ mode: "edit", item }),
    schedule: (item: ItemWithLinks) => onEdit({ mode: "edit", item, focusSchedule: true }),
    unschedule: async (item: ItemWithLinks) => { await scheduleItem(sb, item.id, null, null); await refresh(); },
    progress: async (item: ItemWithLinks, value: number) => { await setProgress(sb, item, value); await refresh(); },
  };

  return (
    <div className="h-full overflow-y-auto p-3">
      <form onSubmit={quickAdd} className="card mb-5 flex flex-wrap items-center gap-2 p-2">
        <input className="input min-w-48 flex-1 border-0 focus:ring-0" placeholder="Add a to-do…" value={title} onChange={(e) => setTitle(e.target.value)} />
        <div className="flex gap-1">
          {URGENCY_LEVELS.map((u) => (
            <button type="button" key={u.level} title={u.label} onClick={() => setUrgency(u.level)}
              className={`h-6 w-6 rounded-full border-2 ${urgency === u.level ? "scale-110" : "opacity-40"}`}
              style={{ background: u.color, borderColor: urgency === u.level ? "#1f2328" : u.color }} />
          ))}
        </div>
        <button className="btn-primary">Add</button>
      </form>

      {isLoading && <p className="text-sm text-ink-muted">Loading…</p>}

      <div className="space-y-5">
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
              <ul className="overflow-hidden rounded-lg border-l-4" style={{ borderColor: g.urgency.color }}>
                {g.todos.map((t) => <TodoRow key={t.item.id} node={t} app={app} actions={actions} depth={0} />)}
              </ul>
            )}
          </section>
        ))}
      </div>

      {archived.length > 0 && (
        <section className="mt-8">
          <button className="btn-ghost text-ink-muted" onClick={() => setShowArchive(!showArchive)}>
            {showArchive ? "Hide" : "Show"} archive ({archived.length})
          </button>
          {showArchive && (
            <ul className="mt-2">
              {archived.map((t) => <TodoRow key={t.item.id} node={t} app={app} actions={actions} depth={0} />)}
            </ul>
          )}
        </section>
      )}

    </div>
  );
}

interface Actions {
  toggle: (i: ItemWithLinks) => void;
  open: (i: ItemWithLinks) => void;
  schedule: (i: ItemWithLinks) => void;
  unschedule: (i: ItemWithLinks) => void;
  progress: (i: ItemWithLinks, value: number) => Promise<void>;
}

function TodoRow({ node, app, actions, depth }: { node: TodoNode<ItemWithLinks>; app: AppData; actions: Actions; depth: number }) {
  const { item } = node;
  const done = !!item.completed_at;
  const { color, unknown, type } = app.colorFor(item.type_id);
  const when = item.start_at
    ? `${formatDate(new Date(item.start_at), app.tz, { weekday: "short", month: "short", day: "numeric" })}${item.all_day ? "" : ` ${formatTime(new Date(item.start_at), app.tz)}`}`
    : item.due_at
      ? `Due ${formatDate(new Date(item.due_at), app.tz, { weekday: "short", month: "short", day: "numeric" })}${item.all_day ? "" : ` ${formatTime(new Date(item.due_at), app.tz)}`}`
      : null;
  const overdue = !done && item.due_at && new Date(item.due_at).getTime() < Date.now();
  const shared = item.calendar_ids.some((id) => app.familyCalendarIds.has(id));
  const assignees = item.assignee_ids.map((id) => app.people.get(id)).filter((p) => !!p);
  const urgency = urgencyInfo(item.urgency);
  const [draft, setDraft] = useState<number | null>(null);
  const shown = draft ?? (done ? 100 : item.progress);
  const commit = () => {
    if (draft === null) return;
    const value = draft;
    void actions.progress(item, value).finally(() => setDraft(null));
  };

  return (
    <>
      <li className="group relative isolate border-b border-line bg-white" style={{ paddingLeft: depth * 24 }}>
        {/* Progress fill: the row fills from left to right as the task moves along. */}
        <div aria-hidden className="absolute inset-y-0 left-0 -z-10 transition-[width] duration-300"
          style={{ width: `${shown}%`, background: urgency.color, opacity: done ? 0.08 : 0.16 }} />
        <div className="flex items-center gap-3 px-3 pt-2 pb-1">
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
          {assignees.length > 0 && (
            <span className="flex -space-x-1">{assignees.map((p) => <Avatar key={p.id} name={p.display_name} color={p.avatar_color} size={20} />)}</span>
          )}
          <span className="w-9 shrink-0 text-right text-xs font-semibold tabular-nums" style={{ color: urgency.color }}>
            {shown > 0 ? `${shown}%` : ""}
          </span>
          {!done && depth === 0 && (
            item.start_at
              ? <button className="btn-ghost text-xs text-ink-muted opacity-0 group-hover:opacity-100 max-sm:hidden" onClick={() => actions.unschedule(item)}>Unschedule</button>
              : <button className="btn-ghost text-xs text-accent opacity-0 group-hover:opacity-100 max-sm:hidden" onClick={() => actions.schedule(item)}>Schedule</button>
          )}
        </div>
        {/* Drag to set progress */}
        <input type="range" min={0} max={100} step={5} value={shown} aria-label={`Progress for ${item.title}`}
          className="progress-slider block w-full" style={{ ["--fill" as string]: urgency.color, ["--pct" as string]: `${shown}%` }}
          onChange={(e) => setDraft(Number(e.target.value))}
          onPointerUp={commit} onKeyUp={commit} onBlur={commit} />
      </li>
      {node.children.map((c) => <TodoRow key={c.item.id} node={c} app={app} actions={actions} depth={depth + 1} />)}
    </>
  );
}
