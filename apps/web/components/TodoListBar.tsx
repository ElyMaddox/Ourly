"use client";
/**
 * Picks which to-do list the panel shows ("All", the main "To-dos" list, or a
 * named list like "Cleaning"), and makes, renames and deletes lists.
 */
import {
  ALL_LISTS,
  LIST_ICONS,
  LIST_SUGGESTIONS,
  MAIN_LIST,
  MAIN_LIST_NAME,
  cleanListName,
  listNameTaken,
  type ListFilter,
  type TodoList,
} from "@ourly/core";
import { createTodoList, deleteTodoList, keys, todoListKeys, updateTodoList, useClient } from "@ourly/data";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { errorMessage } from "./Toast";
import type { AppData } from "@/lib/useAppData";

export function TodoListBar({ app, lists, filter, onPick, counts }: {
  app: AppData;
  lists: TodoList[];
  filter: ListFilter;
  onPick: (f: ListFilter) => void;
  counts: Map<ListFilter, number>;
}) {
  const [dialog, setDialog] = useState<{ mode: "create" } | { mode: "edit"; list: TodoList } | null>(null);
  const chip = (active: boolean) =>
    `inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
      active ? "border-accent bg-accent-soft text-accent" : "border-line-strong text-ink-muted hover:bg-surface-muted"
    }`;
  const count = (f: ListFilter) => {
    const n = counts.get(f) ?? 0;
    return n > 0 ? <span className="font-normal opacity-70">{n}</span> : null;
  };
  const familyName = (id: string | null) => (id ? app.families.find((f) => f.id === id)?.name : null);

  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-2 py-1.5" role="tablist" aria-label="To-do lists">
        {lists.length > 0 && (
          <button role="tab" aria-selected={filter === ALL_LISTS} className={chip(filter === ALL_LISTS)} onClick={() => onPick(ALL_LISTS)}>
            All lists
          </button>
        )}
        <button role="tab" aria-selected={filter === MAIN_LIST} className={chip(filter === MAIN_LIST)} onClick={() => onPick(MAIN_LIST)}>
          {MAIN_LIST_NAME} {count(MAIN_LIST)}
        </button>
        {lists.map((l) => {
          const active = filter === l.id;
          const fam = familyName(l.family_id);
          return (
            <span key={l.id} className={`${chip(active)} pr-1`}>
              <button role="tab" aria-selected={active} onClick={() => onPick(l.id)} className="inline-flex items-center gap-1"
                title={fam ? `Shared with ${fam}` : "Just you"}>
                {l.icon && <span aria-hidden>{l.icon}</span>}
                {l.name}
                {fam && <span aria-label="shared" className="text-[10px]">👪</span>}
                {count(l.id)}
              </button>
              {active ? (
                <button aria-label={`Edit list ${l.name}`} title="Rename or delete" onClick={() => setDialog({ mode: "edit", list: l })}
                  className="ml-0.5 rounded-full px-1 leading-none hover:bg-accent/15">⋯</button>
              ) : <span className="w-1" />}
            </span>
          );
        })}
        <button className="inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-medium text-accent hover:bg-accent-soft"
          onClick={() => setDialog({ mode: "create" })}>
          + New list
        </button>
      </div>
      {dialog && (
        <ListDialog app={app} lists={lists} list={dialog.mode === "edit" ? dialog.list : null}
          onClose={() => setDialog(null)}
          onSaved={(id) => { setDialog(null); if (id) onPick(id); }}
          onDeleted={() => { setDialog(null); onPick(lists.length > 1 ? ALL_LISTS : MAIN_LIST); }} />
      )}
    </>
  );
}

function ListDialog({ app, lists, list, onClose, onSaved, onDeleted }: {
  app: AppData;
  lists: TodoList[];
  list: TodoList | null;
  onClose: () => void;
  onSaved: (id: string | null) => void;
  onDeleted: () => void;
}) {
  const sb = useClient();
  const qc = useQueryClient();
  // New lists default to the family (if there is one) since lists like "Cleaning" are usually shared.
  const [name, setName] = useState(list?.name ?? "");
  const [icon, setIcon] = useState<string | null>(list?.icon ?? "📋");
  const [familyId, setFamilyId] = useState<string>(list ? list.family_id ?? "" : app.families[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const unused = LIST_SUGGESTIONS.filter((s) => !listNameTaken(lists, s.name));

  async function run(fn: () => Promise<string | null>, after: (id: string | null) => void) {
    setBusy(true);
    setError(null);
    try {
      const id = await fn();
      await Promise.all([
        qc.invalidateQueries({ queryKey: todoListKeys.all }),
        qc.invalidateQueries({ queryKey: keys.tasks }),
      ]);
      after(id);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    const clean = cleanListName(name);
    if (!clean) return setError("Give the list a name.");
    if (listNameTaken(lists, clean, list?.id)) return setError(`There's already a list called “${clean}”.`);
    const family_id = familyId || null;
    if (list) {
      void run(async () => { await updateTodoList(sb, list.id, { name: clean, icon, family_id }); return list.id; }, onSaved);
    } else {
      const sort_order = lists.reduce((m, l) => Math.max(m, l.sort_order), -1) + 1;
      void run(async () => (await createTodoList(sb, { name: clean, icon, family_id, sort_order })).id, onSaved);
    }
  }

  function remove() {
    if (!list) return;
    if (!confirmDelete) return setConfirmDelete(true);
    void run(async () => { await deleteTodoList(sb, list.id); return null; }, onDeleted);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/30 sm:items-center sm:p-4" onClick={() => { if (!busy) onClose(); }}>
      <form role="dialog" aria-modal="true" aria-label={list ? `Edit list ${list.name}` : "New to-do list"} onSubmit={save}
        className="w-full max-w-sm space-y-4 rounded-t-xl bg-surface p-4 shadow-xl sm:rounded-xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="font-display text-lg font-semibold">{list ? "Edit list" : "New to-do list"}</h2>

        {!list && unused.length > 0 && (
          <div>
            <p className="label">Ideas</p>
            <div className="flex flex-wrap gap-1.5">
              {unused.map((s) => (
                <button type="button" key={s.name} onClick={() => { setName(s.name); setIcon(s.icon); }}
                  className={`rounded-full border px-2.5 py-0.5 text-xs ${name === s.name ? "border-accent bg-accent-soft text-accent" : "border-line-strong text-ink-muted hover:bg-surface-muted"}`}>
                  {s.icon} {s.name}
                </button>
              ))}
            </div>
          </div>
        )}

        <div>
          <label className="label" htmlFor="list-name">Name</label>
          <input id="list-name" className="input" autoFocus maxLength={60} placeholder="e.g. Cleaning" value={name} onChange={(e) => setName(e.target.value)} />
        </div>

        <div>
          <p className="label">Icon</p>
          <div className="flex flex-wrap gap-1">
            {LIST_ICONS.map((i) => (
              <button type="button" key={i} aria-label={`Icon ${i}`} aria-pressed={icon === i} onClick={() => setIcon(icon === i ? null : i)}
                className={`h-8 w-8 rounded-md text-base ${icon === i ? "bg-accent-soft ring-2 ring-accent" : "hover:bg-surface-muted"}`}>
                {i}
              </button>
            ))}
          </div>
        </div>

        {app.families.length > 0 && (
          <div>
            <label className="label" htmlFor="list-share">Shared with</label>
            <select id="list-share" className="input" value={familyId} onChange={(e) => setFamilyId(e.target.value)}>
              <option value="">Just me</option>
              {app.families.map((f) => <option key={f.id} value={f.id}>{f.name} (everyone)</option>)}
            </select>
            <p className="mt-1 text-xs text-ink-muted">
              {familyId ? "New to-dos on this list go on the family calendar so everyone sees them." : "Only you can see this list."}
            </p>
          </div>
        )}

        {error && <p className="text-sm text-red-600" role="alert">{error}</p>}

        <div className="flex items-center gap-2">
          {list && (
            <button type="button" className={`btn-ghost ${confirmDelete ? "font-semibold text-red-600" : "text-red-600"}`} onClick={remove} disabled={busy}>
              {confirmDelete ? "Really delete?" : "Delete list"}
            </button>
          )}
          <span className="flex-1" />
          <button type="button" className="btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn-primary" disabled={busy}>{list ? "Save" : "Make list"}</button>
        </div>
        {list && confirmDelete && (
          <p className="text-xs text-ink-muted">Its to-dos aren't deleted; they move back to {MAIN_LIST_NAME}.</p>
        )}
      </form>
    </div>
  );
}
