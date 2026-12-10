"use client";
import {
  SHOPPING_CATEGORIES,
  findDuplicate,
  groupShoppingList,
  parseShoppingInput,
  shoppingListText,
  shoppingSuggestions,
  type ShoppingItem,
} from "@ourly/core";
import {
  PERSONAL_LIST,
  ShoppingNotSetUpError,
  useRealtimeShopping,
  useShoppingList,
  useShoppingMutations,
  type ShoppingListId,
} from "@ourly/data";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { useAppData, type AppData } from "@/lib/useAppData";

const LIST_KEY = "ourly.shoppingList";

/** Shopping list shared with the family (or a personal one), grouped by store aisle. */
export default function ShoppingPage() {
  const app = useAppData();
  const [stored, setStored] = useState<string | null>(null);
  useEffect(() => setStored(localStorage.getItem(LIST_KEY)), []);

  const lists = useMemo(
    () => [
      ...app.families.map((f) => ({ id: f.id, label: f.name, icon: "👪" })),
      { id: PERSONAL_LIST, label: "Just me", icon: "🙋" },
    ],
    [app.families],
  );
  // Default to the first family's list: that is what this tab is for.
  const listId: ShoppingListId | undefined = app.loading
    ? undefined
    : lists.some((l) => l.id === stored)
      ? stored!
      : lists[0]!.id;
  const choose = (id: string) => {
    setStored(id);
    localStorage.setItem(LIST_KEY, id);
  };

  const q = useShoppingList(listId);
  const notSetUp = q.error instanceof ShoppingNotSetUpError;
  useRealtimeShopping(!!listId && !notSetUp);

  return (
    <div className="mx-auto h-full max-w-2xl space-y-4 overflow-y-auto p-4 pb-24">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="font-display text-2xl font-bold tracking-tight">Shopping</h1>
        {lists.length > 1 && (
          <div className="ml-auto flex flex-wrap gap-1" role="tablist" aria-label="Which list">
            {lists.map((l) => (
              <button key={l.id} role="tab" aria-selected={l.id === listId} onClick={() => choose(l.id)}
                className={`rounded-full px-3 py-1 text-sm font-medium ${l.id === listId ? "bg-accent-soft text-accent" : "text-ink-muted hover:bg-surface-muted"}`}>
                {l.icon} {l.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {!app.loading && app.families.length === 0 && (
        <p className="rounded-md bg-surface-muted p-3 text-sm text-ink-muted">
          This is your personal list. <Link href="/family" className="font-medium text-accent underline">Create or join a family</Link> to share a list with everyone at home.
        </p>
      )}

      {notSetUp ? (
        <section className="card space-y-2 p-4 text-sm">
          <h2>Almost ready</h2>
          <p className="text-ink-muted">
            The shopping list needs a one-time database update. Run <code className="break-all font-mono">supabase/migrations/20261210070000_shopping_list.sql</code> in
            the Supabase SQL Editor, then reload this page.
          </p>
        </section>
      ) : q.error ? (
        <p className="rounded-md bg-red-50 p-2 text-sm text-red-700">{q.error.message}</p>
      ) : !listId || q.isLoading ? (
        <p className="text-sm text-ink-muted">Loading…</p>
      ) : (
        <ShoppingList key={listId} listId={listId} items={q.data ?? []} app={app} shared={listId !== PERSONAL_LIST} />
      )}
    </div>
  );
}

function ShoppingList({ listId, items, app, shared }: { listId: ShoppingListId; items: ShoppingItem[]; app: AppData; shared: boolean }) {
  const { add, update, remove } = useShoppingMutations(listId);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [showChecked, setShowChecked] = useState(true);
  const { groups, checked } = useMemo(() => groupShoppingList(items), [items]);
  const remaining = items.length - checked.length;

  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e));

  function addText(text: string) {
    setError(null);
    const drafts = parseShoppingInput(text);
    const fresh = drafts.filter((d, i) => !findDuplicate(items, d.name) && drafts.findIndex((x) => x.name.toLowerCase() === d.name.toLowerCase()) === i);
    const dupes = drafts.filter((d) => findDuplicate(items, d.name)).map((d) => d.name);
    setNotice(dupes.length ? `Already on the list: ${dupes.join(", ")}` : null);
    if (fresh.length) add.mutate(fresh, { onError: fail });
  }

  const toggle = (i: ShoppingItem) => update.mutate({ id: i.id, changes: { checked: !i.checked } }, { onError: fail });
  const [copied, setCopied] = useState(false);

  return (
    <>
      <AddBox items={items} onAdd={addText} />
      <Link href="/meals" className="inline-block text-sm font-medium text-accent hover:underline">🍽️ Add ingredients from meal ideas</Link>
      {notice && <p className="rounded-md bg-surface-muted p-2 text-sm text-ink-muted">{notice}</p>}
      {error && <p className="rounded-md bg-red-50 p-2 text-sm text-red-700">{error}</p>}

      {items.length === 0 ? (
        <div className="py-12 text-center text-sm text-ink-muted">
          <p className="mb-1 text-3xl">🛒</p>
          <p>The list is empty. Add a few things above.</p>
          <p className="mt-1 text-xs">Tip: type several at once, like “milk, 2 lb chicken, bananas”.</p>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2 text-sm text-ink-muted">
            <span>{remaining === 0 ? "All done!" : `${remaining} to get`}</span>
            {remaining > 0 && (
              <button className="btn-ghost ml-auto" onClick={() => {
                void navigator.clipboard.writeText(shoppingListText(items));
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}>{copied ? "Copied" : "Copy list"}</button>
            )}
          </div>

          {groups.map((g) => (
            <section key={g.category} className="card overflow-hidden">
              <h2 className="flex items-center gap-2 border-b border-line bg-surface-muted/60 px-3 py-1.5 text-sm! font-semibold">
                <span aria-hidden>{g.icon}</span>{g.category}
                <span className="ml-auto text-xs font-normal text-ink-muted">{g.items.length}</span>
              </h2>
              <ul className="divide-y divide-line">
                {g.items.map((i) => (
                  <Row key={i.id} item={i} app={app} shared={shared} editing={editing === i.id}
                    onEdit={() => setEditing(editing === i.id ? null : i.id)}
                    onToggle={() => toggle(i)}
                    onSave={(changes) => { setEditing(null); update.mutate({ id: i.id, changes }, { onError: fail }); }}
                    onDelete={() => { setEditing(null); remove.mutate([i.id], { onError: fail }); }} />
                ))}
              </ul>
            </section>
          ))}

          {checked.length > 0 && (
            <section className="card overflow-hidden">
              <div className="flex items-center gap-2 border-b border-line px-3 py-1.5 text-sm">
                <button className="font-semibold" onClick={() => setShowChecked((s) => !s)} aria-expanded={showChecked}>
                  {showChecked ? "▾" : "▸"} In the cart ({checked.length})
                </button>
                <button className="btn-ghost ml-auto text-xs" onClick={() => remove.mutate(checked.map((i) => i.id), { onError: fail })}>
                  Clear checked
                </button>
              </div>
              {showChecked && (
                <ul className="divide-y divide-line">
                  {checked.map((i) => (
                    <Row key={i.id} item={i} app={app} shared={shared} editing={editing === i.id}
                      onEdit={() => setEditing(editing === i.id ? null : i.id)}
                      onToggle={() => toggle(i)}
                      onSave={(changes) => { setEditing(null); update.mutate({ id: i.id, changes }, { onError: fail }); }}
                      onDelete={() => { setEditing(null); remove.mutate([i.id], { onError: fail }); }} />
                  ))}
                </ul>
              )}
            </section>
          )}
        </>
      )}
    </>
  );
}

function AddBox({ items, onAdd }: { items: ShoppingItem[]; onAdd: (text: string) => void }) {
  const [text, setText] = useState("");
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  // Suggest from the last comma-separated piece being typed.
  const lastPiece = text.split(/[,;]/).at(-1)?.trim() ?? "";
  const suggestions = useMemo(() => (lastPiece.length >= 1 ? shoppingSuggestions(items, lastPiece) : []), [items, lastPiece]);

  function submit(value = text) {
    if (!value.trim()) return;
    onAdd(value);
    setText("");
    setActive(-1);
    input.current?.focus();
  }
  function pick(s: string) {
    const head = text.includes(",") ? text.slice(0, text.lastIndexOf(",") + 1) + " " : "";
    submit(head + s);
  }

  return (
    <form className="relative" onSubmit={(e) => { e.preventDefault(); if (active >= 0 && suggestions[active]) pick(suggestions[active]); else submit(); }}>
      <div className="flex gap-2">
        <input ref={input} className="input py-2! text-base" placeholder="Add items: milk, 2 lb chicken, bananas" value={text}
          aria-label="Add to the shopping list" autoComplete="off" enterKeyHint="done"
          onChange={(e) => { setText(e.target.value); setActive(-1); }}
          onKeyDown={(e) => {
            if (!suggestions.length) return;
            if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, suggestions.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, -1)); }
            if (e.key === "Escape") setActive(-1);
          }} />
        <button type="submit" className="btn-primary px-4" disabled={!text.trim()}>Add</button>
      </div>
      {suggestions.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Bought before">
          {suggestions.map((s, i) => (
            <button type="button" key={s} onClick={() => pick(s)}
              className={`rounded-full border px-2.5 py-0.5 text-sm ${i === active ? "border-accent bg-accent-soft text-accent" : "border-line-strong text-ink-muted hover:bg-surface-muted"}`}>
              + {s}
            </button>
          ))}
        </div>
      )}
    </form>
  );
}

type Changes = Partial<Pick<ShoppingItem, "name" | "quantity" | "category" | "notes">>;

function Row({ item, app, shared, editing, onEdit, onToggle, onSave, onDelete }: {
  item: ShoppingItem;
  app: AppData;
  shared: boolean;
  editing: boolean;
  onEdit: () => void;
  onToggle: () => void;
  onSave: (c: Changes) => void;
  onDelete: () => void;
}) {
  const adder = app.people.get(item.user_id);
  const checker = item.checked_by ? app.people.get(item.checked_by) : undefined;
  const pending = item.id.startsWith("pending-");
  return (
    <li className={pending ? "opacity-60" : ""}>
      <div className="flex items-center gap-3 px-3 py-2">
        <input type="checkbox" checked={item.checked} onChange={onToggle} disabled={pending}
          aria-label={`${item.checked ? "Uncheck" : "Check off"} ${item.name}`}
          className="size-5 shrink-0 cursor-pointer accent-[var(--color-accent)]" />
        <button className="min-w-0 flex-1 text-left" onClick={onEdit} disabled={pending} aria-expanded={editing}>
          <span className={`block truncate ${item.checked ? "text-ink-muted line-through" : "font-medium"}`}>
            {item.name}
            {item.quantity && <span className="ml-1.5 text-sm font-normal text-ink-muted">· {item.quantity}</span>}
          </span>
          {item.notes && <span className="block truncate text-xs text-ink-muted">{item.notes}</span>}
        </button>
        {shared && item.checked && checker && <Avatar name={checker.display_name} color={checker.avatar_color} size={20} title={`Checked off by ${checker.display_name}`} />}
        {shared && !item.checked && adder && adder.id !== app.me?.id && (
          <Avatar name={adder.display_name} color={adder.avatar_color} size={20} title={`Added by ${adder.display_name}`} />
        )}
      </div>
      {editing && <EditForm item={item} onSave={onSave} onDelete={onDelete} onCancel={onEdit} />}
    </li>
  );
}

function EditForm({ item, onSave, onDelete, onCancel }: { item: ShoppingItem; onSave: (c: Changes) => void; onDelete: () => void; onCancel: () => void }) {
  const [name, setName] = useState(item.name);
  const [quantity, setQuantity] = useState(item.quantity ?? "");
  const [category, setCategory] = useState(item.category);
  const [notes, setNotes] = useState(item.notes ?? "");
  const cats = (SHOPPING_CATEGORIES as readonly string[]).includes(item.category) ? SHOPPING_CATEGORIES : [...SHOPPING_CATEGORIES, item.category];
  return (
    <form className="grid gap-2 bg-surface-muted/50 px-3 pb-3 pt-1 sm:grid-cols-[2fr_1fr_1.4fr]"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        onSave({ name: name.trim(), quantity: quantity.trim() || null, category, notes: notes.trim() || null });
      }}>
      <label><span className="label">Item</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} autoFocus /></label>
      <label><span className="label">How many</span><input className="input" value={quantity} onChange={(e) => setQuantity(e.target.value)} maxLength={40} placeholder="e.g. 2 lb" /></label>
      <label><span className="label">Aisle</span>
        <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
          {cats.map((c) => <option key={c}>{c}</option>)}
        </select>
      </label>
      <label className="sm:col-span-3"><span className="label">Note</span><input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} placeholder="Brand, size, store…" /></label>
      <div className="flex gap-2 sm:col-span-3">
        <button type="submit" className="btn-primary">Save</button>
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        <button type="button" className="btn-ghost ml-auto text-red-600" onClick={onDelete}>Remove</button>
      </div>
    </form>
  );
}
