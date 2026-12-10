"use client";
import {
  addDaysToKey,
  formatMoney,
  limitProgress,
  monthElapsed,
  netWorthSeries,
  periodRange,
  summarizeBalances,
  spendingByMerchant,
  spendingByPerson,
  summarizeSpending,
  type PeriodKind,
} from "@ourly/core";
import { useSnapshots, useTransactions } from "@ourly/data";
import { useMemo } from "react";
import { Avatar } from "@/components/Avatar";
import { LineChart } from "@/components/gym/LineChart";
import { CategoryDot, fmtDay, LimitBar, PeriodPicker, scopeBudgets, type BudgetCtx } from "./shared";
import { TransactionRow } from "./TransactionRow";

function Tile({ label, cents, note, tone }: { label: string; cents: number; note?: string; tone?: "good" | "bad" }) {
  return (
    <div className="card p-3">
      <div className="text-xs font-medium text-ink-muted">{label}</div>
      <div className={`font-display text-xl font-semibold tabular-nums tracking-tight sm:text-2xl ${tone === "good" ? "text-emerald-700" : tone === "bad" ? "text-red-700" : ""}`}>
        {formatMoney(cents, "USD", { whole: true })}
      </div>
      {note && <div className="text-xs text-ink-muted">{note}</div>}
    </div>
  );
}

/** The dashboard: spending for the period, limits, net worth, recent activity. */
export function OverviewView({ ctx, period, setPeriod, openSpending }: {
  ctx: BudgetCtx;
  period: PeriodKind;
  setPeriod: (p: PeriodKind) => void;
  openSpending: (filter?: { categoryId?: string; personId?: string; merchant?: string }) => void;
}) {
  const range = periodRange(period, ctx.today, ctx.weekStart);
  const q = useTransactions(range);
  const since = addDaysToKey(ctx.today, -365);
  const snaps = useSnapshots(since);

  const inScope = useMemo(() => (q.data ?? []).filter((t) => ctx.spendingIds.has(t.account_id)), [q.data, ctx.spendingIds]);
  const s = useMemo(() => summarizeSpending(inScope, ctx.categories, range), [inScope, ctx.categories, range.start, range.end]); // eslint-disable-line react-hooks/exhaustive-deps
  const balances = summarizeBalances(ctx.balanceAccounts);
  const isMonth = period === "this_month" || period === "last_month";
  const limits = isMonth ? scopeBudgets(ctx) : [];
  const overall = limits.find((b) => b.category_id == null);
  const limitFor = new Map(limits.filter((b) => b.category_id).map((b) => [b.category_id!, b.amount_cents]));
  const pace = period === "this_month" ? monthElapsed(range, ctx.today) : undefined;
  const top = s.byCategory.slice(0, 8);
  const maxCat = Math.max(1, ...top.map((c) => Math.max(c.cents, limitFor.get(c.category.id) ?? 0)));

  const trend = useMemo(() => {
    const ids = new Set(ctx.balanceAccounts.map((a) => a.id));
    return netWorthSeries((snaps.data ?? []).filter((x) => ids.has(x.account_id)), ctx.balanceAccounts);
  }, [snaps.data, ctx.balanceAccounts]);

  const family = ctx.scope.kind === "family";
  const people = useMemo(() => family ? spendingByPerson(inScope, ctx.categories, range) : [], [family, inScope, ctx.categories, range.start, range.end]); // eslint-disable-line react-hooks/exhaustive-deps
  const maxPerson = Math.max(1, ...people.map((p) => p.spent));

  const merchants = useMemo(() => spendingByMerchant(inScope, ctx.categories, range).slice(0, 5), [inScope, ctx.categories, range.start, range.end]); // eslint-disable-line react-hooks/exhaustive-deps

  const recent = inScope.filter((t) => !t.hidden).slice(0, 6);

  return (
    <div className="space-y-4">
      <PeriodPicker value={period} onChange={setPeriod} range={range} />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile label="Spent" cents={s.spent} note={overall ? `of ${formatMoney(overall.amount_cents, "USD", { whole: true })} limit` : `${s.count} transactions`} />
        <Tile label="Income" cents={s.income} tone="good" />
        <Tile label="Left over" cents={s.income - s.spent} tone={s.income - s.spent < 0 ? "bad" : undefined} />
        <Tile label="Net worth" cents={balances.netWorth} note={`Cash ${formatMoney(balances.cash, "USD", { whole: true })} · Cards ${formatMoney(balances.credit, "USD", { whole: true })}`} />
      </div>

      {overall && (
        <section className="card p-3">
          <div className="mb-1.5 flex items-baseline justify-between text-sm">
            <span className="font-semibold">Monthly limit</span>
            <span className="tabular-nums">{formatMoney(s.spent, "USD", { whole: true })} of {formatMoney(overall.amount_cents, "USD", { whole: true })}</span>
          </div>
          <LimitBar p={limitProgress(s.spent, overall.amount_cents)} pace={pace} />
          {pace != null && <div className="mt-1 text-xs text-ink-muted">{Math.round(pace * 100)}% of the month gone</div>}
        </section>
      )}

      <section className="card p-3">
        <div className="mb-2 flex items-baseline justify-between">
          <h2>Where it went</h2>
          <button className="btn-ghost text-xs" onClick={() => openSpending()}>All transactions</button>
        </div>
        {q.isLoading && <p className="text-sm text-ink-muted">Loading…</p>}
        {q.data && top.length === 0 && <p className="text-sm text-ink-muted">No spending in this period yet.</p>}
        <ul className="space-y-2.5">
          {top.map((c) => {
            const lim = limitFor.get(c.category.id);
            const p = lim ? limitProgress(c.cents, lim) : null;
            return (
              <li key={c.category.id}>
                <button className="w-full text-left" onClick={() => openSpending({ categoryId: c.category.id })}>
                  <div className="flex items-center gap-2 text-sm">
                    <CategoryDot color={c.category.color} />
                    <span className="flex-1">{c.category.name}</span>
                    <span className="tabular-nums">{formatMoney(c.cents, "USD", { whole: true })}</span>
                    {lim != null && <span className="w-20 text-right text-xs tabular-nums text-ink-muted">of {formatMoney(lim, "USD", { whole: true })}</span>}
                  </div>
                  <div className="mt-1">
                    {p ? <LimitBar p={p} pace={pace} /> : (
                      <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                        <div className="h-full rounded-full" style={{ width: `${(Math.max(0, c.cents) / maxCat) * 100}%`, background: c.category.color }} />
                      </div>
                    )}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
        {s.byCategory.length > top.length && (
          <p className="mt-2 text-xs text-ink-muted">and {s.byCategory.length - top.length} more categories</p>
        )}
      </section>

      {family && people.length > 0 && (
        <section className="card p-3">
          <h2 className="mb-2">By person</h2>
          <ul className="space-y-3">
            {people.map((p) => {
              const person = ctx.people.get(p.user_id);
              const color = person?.avatar_color ?? "#9ca3af";
              return (
                <li key={p.user_id}>
                  <button className="w-full text-left" onClick={() => openSpending({ personId: p.user_id })}>
                    <div className="flex items-center gap-2 text-sm">
                      <Avatar name={person?.display_name ?? "?"} color={color} size={22} />
                      <span className="flex-1 font-medium">{p.user_id === ctx.me ? "You" : person?.display_name ?? "Family member"}</span>
                      <span className="tabular-nums">{formatMoney(p.spent, "USD", { whole: true })}</span>
                      <span className="w-12 text-right text-xs tabular-nums text-ink-muted">{s.spent > 0 ? `${Math.round((p.spent / s.spent) * 100)}%` : ""}</span>
                    </div>
                    <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                      <div className="h-full rounded-full" style={{ width: `${(Math.max(0, p.spent) / maxPerson) * 100}%`, background: color }} />
                    </div>
                    {p.byCategory.length > 0 && (
                      <div className="mt-1 truncate text-xs text-ink-muted">
                        {p.byCategory.slice(0, 3).map((c) => `${c.category.name} ${formatMoney(c.cents, "USD", { whole: true })}`).join(" · ")}
                      </div>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {merchants.length > 0 && (
        <section className="card p-3">
          <div className="mb-1 flex items-baseline justify-between">
            <h2>Top retailers</h2>
            <button className="btn-ghost text-xs" onClick={() => openSpending()}>See all</button>
          </div>
          <ul className="divide-y divide-line">
            {merchants.map((m) => (
              <li key={m.key}>
                <button className="flex w-full items-center gap-2 py-1.5 text-left text-sm" onClick={() => openSpending({ merchant: m.key })}>
                  {m.logo_url ? <img src={m.logo_url} alt="" className="h-5 w-5 rounded-full object-cover" /> : <span className="h-5 w-5 rounded-full bg-surface-muted" />}
                  <span className="min-w-0 flex-1 truncate">{m.name}</span>
                  <span className="text-xs text-ink-muted">{m.count}×</span>
                  <span className="w-20 text-right tabular-nums">{formatMoney(m.cents, "USD", { whole: true })}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card p-3">
        <h2 className="mb-2">Net worth</h2>
        {trend.length >= 2 ? (
          <LineChart unitLabel="$" points={trend.map((p) => ({
            t: Date.parse(`${p.day}T12:00:00Z`),
            y: Math.round(p.cents / 100),
            label: fmtDay(p.day, { month: "short", day: "numeric", year: "numeric" }),
            value: formatMoney(p.cents, "USD", { whole: true }),
          }))} />
        ) : (
          <p className="text-sm text-ink-muted">
            {formatMoney(balances.netWorth, "USD", { whole: true })} today. Ourly saves your balances every day, so the trend line fills in from here.
          </p>
        )}
        <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
          <span className="text-ink-muted">Cash <b className="block tabular-nums text-ink">{formatMoney(balances.cash, "USD", { whole: true })}</b></span>
          <span className="text-ink-muted">Investments <b className="block tabular-nums text-ink">{formatMoney(balances.investments, "USD", { whole: true })}</b></span>
          <span className="text-ink-muted">Cards owed <b className="block tabular-nums text-ink">{formatMoney(balances.credit, "USD", { whole: true })}</b></span>
          <span className="text-ink-muted">Loans owed <b className="block tabular-nums text-ink">{formatMoney(balances.loans, "USD", { whole: true })}</b></span>
        </div>
      </section>

      {recent.length > 0 && (
        <section className="card px-3 py-2">
          <h2 className="py-1">Recent</h2>
          <ul className="divide-y divide-line">
            {recent.map((t) => <TransactionRow key={t.id} tx={t} ctx={ctx} showOwner={ctx.scope.kind === "family"} />)}
          </ul>
        </section>
      )}
    </div>
  );
}
