"use client";
import {
  budgetTotals,
  formatMoney,
  limitProgress,
  merchantKey,
  merchantSpent,
  monthElapsed,
  monthLabel,
  monthRange,
  overallBudget,
  shiftMonth,
  spendingByMerchant,
  spendingByPerson,
  summarizeSpending,
  type Budget,
  type BudgetCategory,
  type BudgetTotals,
} from "@ourly/core";
import { setBudget, setIncome, useBudgetMutation, useIncomes, useTransactions, type BudgetTarget } from "@ourly/data";
import { useMemo, useState } from "react";
import { Kpi } from "./SpendChart";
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
  /** The same split for one retailer. */
  const merchantSplitFor = (merchant: string): string | undefined => {
    if (people.length < 2) return undefined;
    return people.map((p) => {
      const cents = merchantSpent(inScope.filter((t) => t.user_id === p.user_id), ctx.categories, range, merchant);
      return `${p.user_id === ctx.me ? "You" : ctx.people.get(p.user_id)?.display_name ?? "Member"} ${formatMoney(cents, "USD", { whole: true })}`;
    }).join(" · ");
  };
  const merchants = useMemo(() => spendingByMerchant(inScope, ctx.categories, range), [inScope, ctx.categories, range.start]); // eslint-disable-line react-hooks/exhaustive-deps
  const limits = scopeBudgets(ctx);
  const overall = overallBudget(limits);
  const perMerchant = limits.filter((b) => b.merchant).sort((a, b) => (a.merchant_name ?? "").localeCompare(b.merchant_name ?? ""));
  const perCategory = limits.filter((b) => b.category_id != null && !b.merchant && ctx.categoryById.has(b.category_id))
    .sort((a, b) => categorySort(ctx.categoryById.get(a.category_id!)!, ctx.categoryById.get(b.category_id!)!));
  const pace = monthElapsed(range, ctx.today);
  const owner = ctx.scope.kind === "mine" ? { userId: ctx.me } : { familyId: ctx.scope.familyId };
  const unlimited = summary.byCategory.filter((c) => !limits.some((b) => b.category_id === c.category.id));
  const free = ctx.categories.filter((c) => c.kind === "expense" && !limits.some((b) => b.category_id === c.id)).sort(categorySort);
  const isCurrent = month === ctx.today.slice(0, 8) + "01";
  const incomesQ = useIncomes();
  const income = (incomesQ.data ?? []).find((i) =>
    ctx.scope.kind === "mine" ? i.user_id === ctx.me : i.family_id === ctx.scope.familyId);
  const totals = budgetTotals(limits, summary, income?.amount_cents ?? null);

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
      {incomesQ.error && <p className="text-sm text-red-700">{incomesQ.error.message}</p>}

      <TotalsCard totals={totals} hasOverall={!!overall} income={income?.amount_cents ?? null} owner={owner}
        isCurrent={isCurrent} family={ctx.scope.kind === "family"} />

      <section className="card divide-y divide-line">
        <LimitRow label="All spending" color="#57534e" spent={summary.spent} budget={overall} pace={isCurrent ? pace : undefined}
          owner={owner} target={null} split={splitFor(null)} />
        {perCategory.map((b) => {
          const c = ctx.categoryById.get(b.category_id!)!;
          return <LimitRow key={b.id} label={c.name} color={c.color} spent={spentBy.get(c.id) ?? 0} budget={b}
            pace={isCurrent ? pace : undefined} owner={owner} target={c.id} split={splitFor(c.id)} />;
        })}
        <AddLimit free={free} owner={owner} />
      </section>

      <section>
        <h3 className="mb-1 text-sm font-semibold text-ink-muted">Retailers</h3>
        <div className="card divide-y divide-line">
          {perMerchant.map((b) => (
            <LimitRow key={b.id} label={b.merchant_name ?? b.merchant!} color="#78716c" budget={b}
              spent={merchants.find((m) => m.key === b.merchant)?.cents ?? 0}
              pace={isCurrent ? pace : undefined} owner={owner}
              target={{ merchant: b.merchant!, name: b.merchant_name ?? b.merchant! }} split={merchantSplitFor(b.merchant!)} />
          ))}
          <AddRetailerLimit owner={owner} today={ctx.today} spendingIds={ctx.spendingIds} categories={ctx.categories}
            taken={new Set(perMerchant.map((b) => b.merchant!))} />
        </div>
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

const money = (cents: number) => formatMoney(cents, "USD", { whole: true });

/** Planned vs spent vs income for the month, and what's left of expected income if the limits hold. */
function TotalsCard({ totals, hasOverall, income, owner, isCurrent, family }: {
  totals: BudgetTotals;
  hasOverall: boolean;
  income: number | null;
  owner: Owner;
  isCurrent: boolean;
  family: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const save = useBudgetMutation((sb, cents: number | null) => setIncome(sb, owner, cents));
  const cents = parseMoney(text);
  const startEdit = () => { setText(income ? String(income / 100) : ""); setEditing(true); };
  const extra = totals.projectedSpend - totals.planned;
  const usedPct = totals.planned > 0 ? Math.round((totals.spent / totals.planned) * 100) : null;
  return (
    <section className="card p-3">
      <h2 className="mb-2">{isCurrent ? "This month at a glance" : "Month at a glance"}</h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi label="Planned to spend" value={totals.planned ? money(totals.planned) : "—"}
          note={!totals.planned ? "set limits below"
            : hasOverall ? (totals.categoryPlanned ? `overall limit · categories ${money(totals.categoryPlanned)}` : "overall limit")
            : "category limits added up"} />
        <Kpi label="Spent so far" value={money(totals.spent)} tone={totals.planned && totals.spent > totals.planned ? "bad" : undefined}
          note={usedPct == null ? undefined : `${usedPct}% of plan`} />
        <Kpi label="Income received" value={money(totals.received)} tone="good" note={isCurrent ? "so far this month" : "that month"} />
        <Kpi label="Monthly income" value={income ? money(income) : "—"} note={income ? "what you expect" : "not set yet"} />
      </div>

      {editing ? (
        <form className="mt-3 flex flex-wrap items-center gap-2" onSubmit={(e) => {
          e.preventDefault();
          if (cents == null) return;
          save.mutate(cents, { onSuccess: () => setEditing(false) });
        }}>
          <label className="text-sm text-ink-muted" htmlFor="budget-income">{family ? "Family income per month" : "Your income per month"} $</label>
          <input id="budget-income" className="input w-36" inputMode="decimal" autoFocus placeholder="after taxes" value={text}
            onChange={(e) => setText(e.target.value)} />
          <button className="btn-primary" type="submit" disabled={save.isPending || cents == null}>Save</button>
          {totals.received > 0 && (
            <button className="btn-ghost text-sm" type="button" onClick={() => setText(String(Math.round(totals.received / 100)))}>
              Use {money(totals.received)} received
            </button>
          )}
          {income != null && <button className="btn-ghost text-red-700" type="button" onClick={() => save.mutate(null, { onSuccess: () => setEditing(false) })}>Clear</button>}
          <button className="btn-ghost" type="button" onClick={() => setEditing(false)}>Cancel</button>
          {save.error && <span className="text-xs text-red-700">{save.error.message}</span>}
        </form>
      ) : totals.leftover == null ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-ink-muted">Add your monthly income to see how much you'll have left over if you stick to your budget.</span>
          <button className="btn-primary" onClick={startEdit}>Add income</button>
        </div>
      ) : (
        <div className="mt-3 rounded-lg border border-line px-3 py-2">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="text-sm">{isCurrent ? "If you stick to your budget, you'll have" : "Sticking to that budget left"}</span>
            <span className={`font-display text-xl font-semibold tabular-nums ${totals.leftover < 0 ? "text-red-700" : "text-emerald-700"}`}>
              {totals.leftover < 0 ? `${money(-totals.leftover)} short` : `${money(totals.leftover)} left over`}
            </span>
            <button className="btn-ghost ml-auto text-xs text-ink-muted" onClick={startEdit}>Edit income</button>
          </div>
          <div className="mt-0.5 text-xs text-ink-muted">
            {money(income!)} income − {money(totals.projectedSpend)} spending
            {extra > 0 && ` (your ${money(totals.planned)} plan plus ${money(extra)} already spent past limits or with no limit)`}
          </div>
        </div>
      )}
    </section>
  );
}

function LimitRow({ label, color, spent, budget, pace, owner, target, split }: {
  label: string;
  color: string;
  spent: number;
  budget: Budget | undefined;
  pace?: number;
  owner: Owner;
  target: BudgetTarget;
  split?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(budget ? String(budget.amount_cents / 100) : "");
  const save = useBudgetMutation((sb, cents: number | null) => setBudget(sb, owner, target, cents));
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

/** Add a limit for one retailer, picked from the last 3 months' spending or typed in. */
function AddRetailerLimit({ owner, today, spendingIds, categories, taken }: {
  owner: Owner;
  today: string;
  spendingIds: Set<string>;
  categories: BudgetCategory[];
  taken: Set<string>;
}) {
  const range = { start: shiftMonth(today, -2), end: today };
  const q = useTransactions(range);
  const options = useMemo(
    () => spendingByMerchant((q.data ?? []).filter((t) => spendingIds.has(t.account_id)), categories, range).filter((m) => !taken.has(m.key)),
    [q.data, spendingIds, categories, taken, range.start], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const save = useBudgetMutation((sb, v: { merchant: string; name: string; cents: number }) =>
    setBudget(sb, owner, { merchant: v.merchant, name: v.name }, v.cents));
  const cents = parseMoney(text);
  const typed = name.trim();
  const match = options.find((m) => m.name.toLowerCase() === typed.toLowerCase());
  const key = match?.key ?? merchantKey({ merchant_name: typed, name: typed });
  return (
    <form className="flex flex-wrap items-center gap-2 px-3 py-2.5" onSubmit={(e) => {
      e.preventDefault();
      if (!typed || cents == null || taken.has(key)) return;
      save.mutate({ merchant: key, name: match?.name ?? typed, cents }, { onSuccess: () => { setName(""); setText(""); } });
    }}>
      <input className="input w-56" list="retailer-options" placeholder="Add a retailer limit…" value={name} maxLength={120}
        onChange={(e) => setName(e.target.value)} aria-label="Retailer" />
      <datalist id="retailer-options">
        {options.slice(0, 100).map((m) => <option key={m.key} value={m.name} />)}
      </datalist>
      {typed && (
        <>
          <span className="text-sm text-ink-muted">$</span>
          <input className="input w-32" inputMode="decimal" placeholder="per month" value={text} onChange={(e) => setText(e.target.value)} />
          <button className="btn-primary" type="submit" disabled={save.isPending || cents == null || taken.has(key)}>Add</button>
          {!match && q.data && typed.length >= 3 && <span className="text-xs text-ink-muted">No spending there in the last 3 months; it'll count once there is.</span>}
          {taken.has(key) && <span className="text-xs text-ink-muted">Already has a limit.</span>}
        </>
      )}
      {save.error && <span className="text-xs text-red-700">{save.error.message}</span>}
    </form>
  );
}
