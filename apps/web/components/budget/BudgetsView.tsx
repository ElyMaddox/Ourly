"use client";
import {
  formatMoney,
  limitProgress,
  monthElapsed,
  monthLabel,
  monthRange,
  shiftMonth,
  spendingByPerson,
  summarizeSpending,
  type Budget,
  type BudgetCategory,
} from "@ourly/core";
import { setBudget, useBudgetMutation, useTransactions } from "@ourly/data";
import { useMemo, useState } from "react";
import { CategoryDot, categorySort, LimitBar, parseMoney, scopeBudgets, type BudgetCtx } from "./shared";

/** Monthly limits for me or the family, with this month's progress. */
export function BudgetsView({ ctx }: { ctx: BudgetCtx }) {
  const [month, setMonth] = useState(ctx.today.slice(0, 8) + "01");
  const range = monthRange(month);
  const q = useTransactions(range);
  const inScope = useMemo(() => (q.data ?? []).filter((t) => ctx.spendingIds.has(t.account_id)), [q.data, ctx.spendingIds]);
  const summary = useMemo(() => summarizeSpending(inScope, ctx.categories, range), [inScope, ctx.categories, range.start]); // eslint-disable-line react-hooks/exhaustive-deps
  const spentBy = new Map(summary.byCategory.map((c) => [c.category.id, c.cents]));
  const people = useMemo(() => ctx.scope.kind === "family" ? spendingByPerson(inScope, ctx.categories, range) : [], [ctx.scope.kind, inScope, ctx.categories, range.start]); // eslint-disable-line react-hooks/exhaustive-deps
  /** "You $120 · Katya $80" for a category (null = all spending), family view only. */
  const splitFor = (categoryId: string | null): string | undefined => {
    if (people.length < 2) return undefined;
    return people.map((p) => {
      const cents = categoryId == null ? p.spent : p.byCategory.find((c) => c.category.id === categoryId)?.cents ?? 0;
      return `${p.user_id === ctx.me ? "You" : ctx.people.get(p.user_id)?.display_name ?? "Member"} ${formatMoney(cents, "USD", { whole: true })}`;
    }).join(" · ");
  };
  const limits = scopeBudgets(ctx);
  const overall = limits.find((b) => b.category_id == null);
  const perCategory = limits.filter((b) => b.category_id != null && ctx.categoryById.has(b.category_id))
    .sort((a, b) => categorySort(ctx.categoryById.get(a.category_id!)!, ctx.categoryById.get(b.category_id!)!));
  const pace = monthElapsed(range, ctx.today);
  const owner = ctx.scope.kind === "mine" ? { userId: ctx.me } : { familyId: ctx.scope.familyId };
  const unlimited = summary.byCategory.filter((c) => !limits.some((b) => b.category_id === c.category.id));
  const free = ctx.categories.filter((c) => c.kind === "expense" && !limits.some((b) => b.category_id === c.id)).sort(categorySort);
  const isCurrent = month === ctx.today.slice(0, 8) + "01";

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <button className="btn-ghost" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month">‹</button>
        <h2 className="min-w-40 text-center font-display text-lg font-semibold">{monthLabel(month)}</h2>
        <button className="btn-ghost" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month">›</button>
        {!isCurrent && <button className="btn-ghost text-sm" onClick={() => setMonth(ctx.today.slice(0, 8) + "01")}>This month</button>}
      </div>
      <p className="text-sm text-ink-muted">
        {ctx.scope.kind === "mine"
          ? "Your limits count spending from your own accounts. Only you can see them."
          : `Family limits count spending from accounts shared in full with ${ctx.familyName ?? "this family"}. Anyone in the family can change them.`}
      </p>
      {q.error && <p className="text-sm text-red-700">{q.error.message}</p>}

      <section className="card divide-y divide-line">
        <LimitRow label="All spending" color="#57534e" spent={summary.spent} budget={overall} pace={isCurrent ? pace : undefined}
          owner={owner} categoryId={null} split={splitFor(null)} />
        {perCategory.map((b) => {
          const c = ctx.categoryById.get(b.category_id!)!;
          return <LimitRow key={b.id} label={c.name} color={c.color} spent={spentBy.get(c.id) ?? 0} budget={b}
            pace={isCurrent ? pace : undefined} owner={owner} categoryId={c.id} split={splitFor(c.id)} />;
        })}
        <AddLimit free={free} owner={owner} />
      </section>

      {unlimited.length > 0 && (
        <section>
          <h3 className="mb-1 text-sm font-semibold text-ink-muted">Spending with no limit</h3>
          <ul className="card divide-y divide-line">
            {unlimited.map((c) => (
              <li key={c.category.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                <CategoryDot color={c.category.color} />
                <span className="flex-1">{c.category.name}</span>
                <span className="tabular-nums">{formatMoney(c.cents, "USD", { whole: true })}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

type Owner = { userId: string } | { familyId: string };

function LimitRow({ label, color, spent, budget, pace, owner, categoryId, split }: {
  label: string;
  color: string;
  spent: number;
  budget: Budget | undefined;
  pace?: number;
  owner: Owner;
  categoryId: string | null;
  split?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(budget ? String(budget.amount_cents / 100) : "");
  const save = useBudgetMutation((sb, cents: number | null) => setBudget(sb, owner, categoryId, cents));
  const p = budget ? limitProgress(spent, budget.amount_cents) : null;
  return (
    <div className="px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <CategoryDot color={color} />
        <span className="font-medium">{label}</span>
        <span className="ml-auto tabular-nums">
          {formatMoney(spent, "USD", { whole: true })}
          {budget && <span className="text-ink-muted"> of {formatMoney(budget.amount_cents, "USD", { whole: true })}</span>}
        </span>
        {!editing && <button className="btn-ghost text-xs text-ink-muted" onClick={() => setEditing(true)}>{budget ? "Edit" : "Set limit"}</button>}
      </div>
      {p && (
        <div className="mt-1.5 space-y-1">
          <LimitBar p={p} pace={pace} />
          <div className={`text-xs ${p.state === "over" ? "text-red-700" : p.state === "warn" ? "text-amber-700" : "text-ink-muted"}`}>
            {p.remaining >= 0 ? `${formatMoney(p.remaining, "USD", { whole: true })} left` : `${formatMoney(-p.remaining, "USD", { whole: true })} over`}
            {" · "}{Math.round(p.ratio * 100)}% used
          </div>
        </div>
      )}
      {split && <div className="mt-0.5 text-xs text-ink-muted">{split}</div>}
      {editing && (
        <form className="mt-2 flex flex-wrap items-center gap-2" onSubmit={(e) => {
          e.preventDefault();
          const cents = parseMoney(text);
          if (cents == null) return;
          save.mutate(cents, { onSuccess: () => setEditing(false) });
        }}>
          <span className="text-sm text-ink-muted">$</span>
          <input className="input w-32" inputMode="decimal" autoFocus placeholder="per month" value={text} onChange={(e) => setText(e.target.value)} />
          <button className="btn-primary" type="submit" disabled={save.isPending || parseMoney(text) == null}>Save</button>
          {budget && <button className="btn-ghost text-red-700" type="button" onClick={() => save.mutate(null, { onSuccess: () => setEditing(false) })}>Remove limit</button>}
          <button className="btn-ghost" type="button" onClick={() => setEditing(false)}>Cancel</button>
          {save.error && <span className="text-xs text-red-700">{save.error.message}</span>}
        </form>
      )}
    </div>
  );
}

function AddLimit({ free, owner }: { free: BudgetCategory[]; owner: Owner }) {
  const [categoryId, setCategoryId] = useState("");
  const [text, setText] = useState("");
  const save = useBudgetMutation((sb, v: { categoryId: string; cents: number }) => setBudget(sb, owner, v.categoryId, v.cents));
  if (!free.length) return null;
  const cents = parseMoney(text);
  return (
    <form className="flex flex-wrap items-center gap-2 px-3 py-2.5" onSubmit={(e) => {
      e.preventDefault();
      if (!categoryId || cents == null) return;
      save.mutate({ categoryId, cents }, { onSuccess: () => { setCategoryId(""); setText(""); } });
    }}>
      <select className="input w-auto" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label="Category">
        <option value="">Add a category limit…</option>
        {free.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      {categoryId && (
        <>
          <span className="text-sm text-ink-muted">$</span>
          <input className="input w-32" inputMode="decimal" autoFocus placeholder="per month" value={text} onChange={(e) => setText(e.target.value)} />
          <button className="btn-primary" type="submit" disabled={save.isPending || cents == null}>Add</button>
        </>
      )}
      {save.error && <span className="text-xs text-red-700">{save.error.message}</span>}
    </form>
  );
}
