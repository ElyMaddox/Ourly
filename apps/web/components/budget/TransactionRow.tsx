"use client";
import { accountLabel, categoryOf, formatMoney, type BankTransaction } from "@ourly/core";
import { createCategory, setMerchantRule, updateTransaction, useBudgetMutation, useClient } from "@ourly/data";
import { useState } from "react";
import { Avatar } from "@/components/Avatar";
import { CategoryDot, CategoryOptions, type BudgetCtx } from "./shared";

/** One transaction; tap to recategorize, hide or add a note. */
export function TransactionRow({ tx, ctx, showOwner }: { tx: BankTransaction; ctx: BudgetCtx; showOwner?: boolean }) {
  const [open, setOpen] = useState(false);
  const other = ctx.categories.find((c) => c.key === "other");
  const cat = categoryOf(tx, ctx.categoryById, other);
  const account = ctx.accountById.get(tx.account_id);
  const owner = ctx.people.get(tx.user_id);
  const moneyIn = tx.amount_cents < 0;
  return (
    <li className={tx.hidden ? "opacity-50" : ""}>
      <button className="flex w-full items-center gap-3 py-2 text-left hover:bg-surface-muted/60" onClick={() => setOpen(!open)} aria-expanded={open}>
        {tx.logo_url
          ? <img src={tx.logo_url} alt="" className="h-7 w-7 shrink-0 rounded-full bg-surface-muted object-cover" />
          : <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full" style={{ background: `${cat?.color ?? "#9ca3af"}22` }}><CategoryDot color={cat?.color ?? "#9ca3af"} /></span>}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">
            {tx.merchant_name || tx.name}
            {tx.pending && <span className="ml-1.5 rounded bg-surface-muted px-1 text-[10px] font-medium uppercase text-ink-muted">Pending</span>}
          </span>
          <span className="block truncate text-xs text-ink-muted">
            {cat?.name ?? "Uncategorized"}
            {account ? ` · ${accountLabel(account)}` : ""}
            {tx.hidden ? " · hidden" : ""}
            {tx.note ? ` · ${tx.note}` : ""}
          </span>
        </span>
        {showOwner && owner && <Avatar name={owner.display_name} color={owner.avatar_color} size={20} />}
        <span className={`shrink-0 text-sm font-semibold tabular-nums ${moneyIn ? "text-emerald-700" : ""}`}>
          {moneyIn ? "+" : ""}{formatMoney(Math.abs(tx.amount_cents), tx.currency)}
        </span>
      </button>
      {open && <TransactionEditor tx={tx} ctx={ctx} onDone={() => setOpen(false)} />}
    </li>
  );
}

function TransactionEditor({ tx, ctx, onDone }: { tx: BankTransaction; ctx: BudgetCtx; onDone: () => void }) {
  const sb = useClient();
  const other = ctx.categories.find((c) => c.key === "other");
  const [categoryId, setCategoryId] = useState(tx.category_id ?? other?.id ?? "");
  const [always, setAlways] = useState(false);
  const [note, setNote] = useState(tx.note ?? "");
  const [newName, setNewName] = useState<string | null>(null);
  const mine = tx.user_id === ctx.me;
  const save = useBudgetMutation(async (_sb, v: { hidden?: boolean } | void) => {
    let cid = categoryId;
    if (newName != null && newName.trim()) cid = (await createCategory(sb, { name: newName.trim().slice(0, 40), color: "#64748b" })).id;
    const changes: Parameters<typeof updateTransaction>[2] = { note: note.trim() || null };
    if (cid !== (tx.category_id ?? other?.id)) Object.assign(changes, { category_id: cid, category_by_user: true });
    if (v && "hidden" in v) changes.hidden = v.hidden;
    await updateTransaction(sb, tx.id, changes);
    if (always && mine && cid) await setMerchantRule(sb, ctx.me, tx, cid);
  });
  const done = { onSuccess: onDone };
  return (
    <form className="mb-2 space-y-2 rounded-md border border-line bg-surface-muted/40 p-3"
      onSubmit={(e) => { e.preventDefault(); save.mutate(undefined, done); }}>
      <div className="text-xs text-ink-muted">
        {tx.name}{tx.date ? ` · ${tx.date}` : ""}{tx.pfc_detailed ? ` · Plaid: ${tx.pfc_detailed.toLowerCase().replace(/_/g, " ")}` : ""}
      </div>
      <div className="flex flex-wrap gap-2">
        {newName == null ? (
          <select className="input w-auto" value={categoryId} aria-label="Category"
            onChange={(e) => e.target.value === "__new" ? setNewName("") : setCategoryId(e.target.value)}>
            <CategoryOptions categories={ctx.categories} />
            <option value="__new">+ New category…</option>
          </select>
        ) : (
          <input className="input w-48" autoFocus placeholder="New category name" maxLength={40} value={newName} onChange={(e) => setNewName(e.target.value)} />
        )}
        <input className="input min-w-0 flex-1" placeholder="Note" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      {mine && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={always} onChange={(e) => setAlways(e.target.checked)} />
          Always use this category for {tx.merchant_name || tx.name}
        </label>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-primary" type="submit" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save"}</button>
        <button className="btn" type="button" disabled={save.isPending} onClick={() => save.mutate({ hidden: !tx.hidden }, done)}>
          {tx.hidden ? "Count it again" : "Hide from totals"}
        </button>
        <button className="btn-ghost" type="button" onClick={onDone}>Cancel</button>
        {save.error && <span className="text-xs text-red-700">{save.error.message}</span>}
      </div>
    </form>
  );
}
