"use client";
import { accountLabel, categoryOf, formatMoney, merchantKey, periodRange, spendingAverages, spendingByMerchant, spendingSeries, summarizeSpending, type PeriodKind } from "@ourly/core";
import { RetailersCard } from "./RetailersCard";
import { Kpi, SpendChart } from "./SpendChart";
import { useTransactions } from "@ourly/data";
import { useMemo, useState } from "react";
import { CategoryDot, CategoryOptions, fmtDay, PeriodPicker, type BudgetCtx } from "./shared";
import { TransactionRow } from "./TransactionRow";

export function SpendingView({ ctx, period, setPeriod, initialCategory, initialPerson, initialMerchant }: {
  ctx: BudgetCtx;
  period: PeriodKind;
  setPeriod: (p: PeriodKind) => void;
  initialCategory?: string;
  initialPerson?: string;
  initialMerchant?: string;
}) {
  const range = periodRange(period, ctx.today, ctx.weekStart);
  // Charts stop at today, so a running period has no empty future bars.
  const chartRange = { start: range.start, end: range.end < ctx.today ? range.end : ctx.today < range.start ? range.start : ctx.today };
  const q = useTransactions(range);
  const [categoryId, setCategoryId] = useState(initialCategory ?? "");
  const [accountId, setAccountId] = useState("");
  const [search, setSearch] = useState("");
  const [personId, setPersonId] = useState(initialPerson ?? "");
  const [merchant, setMerchant] = useState(initialMerchant ?? "");
  const other = ctx.categories.find((c) => c.key === "other");

  const allInScope = useMemo(() => (q.data ?? []).filter((t) => ctx.spendingIds.has(t.account_id)), [q.data, ctx.spendingIds]);
  const owners = useMemo(() => [...new Set(allInScope.map((t) => t.user_id))], [allInScope]);
  const inScope = useMemo(() => personId ? allInScope.filter((t) => t.user_id === personId) : allInScope, [allInScope, personId]);
  const summary = useMemo(() => summarizeSpending(inScope, ctx.categories, range), [inScope, ctx.categories, range.start, range.end]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = useMemo(() => {
    const s = search.trim().toLowerCase();
    return inScope.filter((t) =>
      (!categoryId || categoryOf(t, ctx.categoryById, other)?.id === categoryId) &&
      (!accountId || t.account_id === accountId) &&
      (!merchant || merchantKey(t) === merchant) &&
      (!s || `${t.merchant_name ?? ""} ${t.name} ${t.note ?? ""}`.toLowerCase().includes(s)));
  }, [inScope, categoryId, accountId, merchant, search, ctx.categoryById, other]);
  const merchants = useMemo(() => spendingByMerchant(inScope, ctx.categories, range), [inScope, ctx.categories, range.start, range.end]); // eslint-disable-line react-hooks/exhaustive-deps
  const merchantInfo = merchant ? merchants.find((m) => m.key === merchant) : undefined;
  // With a category picked, the retailer list shows only that category's spending.
  const categoryMerchants = useMemo(() => categoryId
    ? spendingByMerchant(inScope.filter((t) => categoryOf(t, ctx.categoryById, other)?.id === categoryId), ctx.categories, range)
    : merchants, [categoryId, inScope, merchants, ctx.categoryById, ctx.categories, other, range.start, range.end]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Spending among the filtered list, so a search or merchant filter shows its own total. */
  const filteredSpent = useMemo(() => summarizeSpending(shown, ctx.categories, range).spent, [shown, ctx.categories, range.start, range.end]); // eslint-disable-line react-hooks/exhaustive-deps
  const series = useMemo(() => spendingSeries(inScope, ctx.categories, chartRange, { categoryId: categoryId || undefined, merchant: merchant || undefined }),
    [inScope, ctx.categories, chartRange.start, chartRange.end, categoryId, merchant]); // eslint-disable-line react-hooks/exhaustive-deps
  const avg = spendingAverages(series, chartRange, ctx.today);
  const selectedCategory = categoryId ? ctx.categoryById.get(categoryId) : undefined;
  const selectionName = [selectedCategory?.name, merchantInfo?.name].filter(Boolean).join(" at ") || "All spending";
  const money = (c: number) => formatMoney(c, "USD", { whole: true });
  const filtering = Boolean(categoryId || accountId || merchant || search.trim() || personId);
  const byDay = useMemo(() => {
    const m = new Map<string, typeof shown>();
    for (const t of shown) (m.get(t.date) ?? m.set(t.date, []).get(t.date)!).push(t);
    return [...m];
  }, [shown]);
  const spendAccounts = ctx.balanceAccounts.filter((a) => ctx.spendingIds.has(a.id));
  const family = ctx.scope.kind === "family";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <PeriodPicker value={period} onChange={setPeriod} range={range} />
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="card p-2"><div className="text-xs text-ink-muted">Spent</div><div className="font-semibold tabular-nums">{formatMoney(summary.spent, "USD", { whole: true })}</div></div>
        <div className="card p-2"><div className="text-xs text-ink-muted">Income</div><div className="font-semibold tabular-nums text-emerald-700">{formatMoney(summary.income, "USD", { whole: true })}</div></div>
        <div className="card p-2"><div className="text-xs text-ink-muted">Left over</div><div className="font-semibold tabular-nums">{formatMoney(summary.income - summary.spent, "USD", { whole: true })}</div></div>
      </div>

      {summary.byCategory.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {summary.byCategory.map((c) => (
            <button key={c.category.id} onClick={() => setCategoryId(categoryId === c.category.id ? "" : c.category.id)}
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${categoryId === c.category.id ? "border-accent bg-accent-soft" : "border-line bg-surface"}`}>
              <CategoryDot color={c.category.color} size={8} />
              {c.category.name}
              <span className="tabular-nums text-ink-muted">{formatMoney(c.cents, "USD", { whole: true })}</span>
            </button>
          ))}
        </div>
      )}

      <section className="card p-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="flex-1">{selectionName}</h2>
          {(categoryId || merchant) && (
            <button className="btn-ghost text-xs" onClick={() => { setCategoryId(""); setMerchant(""); }}>Show all spending</button>
          )}
        </div>
        <p className="mb-2 text-xs text-ink-muted">Tap a category or retailer to chart it.</p>
        {q.isLoading ? <p className="text-sm text-ink-muted">Loading…</p> : (
          <SpendChart points={series} showIncome={!categoryId && !merchant} label={`${selectionName} over the period`} />
        )}
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Kpi label="Total" value={money(avg.spent)} note={`${avg.count} purchase${avg.count === 1 ? "" : "s"}`} />
          <Kpi label="Avg per day" value={money(avg.perDay)} note={avg.days ? `over ${avg.days} day${avg.days === 1 ? "" : "s"}` : undefined} />
          <Kpi label="Avg per week" value={money(avg.perWeek)} />
          <Kpi label="Avg per month" value={money(avg.perMonth)} />
          <Kpi label="Avg purchase" value={money(avg.perPurchase)} />
          <Kpi label="Share of spending" value={summary.spent > 0 ? `${Math.round((avg.spent / summary.spent) * 100)}%` : "—"} />
        </div>
      </section>

      <RetailersCard key={categoryId} merchants={categoryMerchants} title={selectedCategory ? `Top retailers in ${selectedCategory.name}` : undefined}
        selected={merchant} onSelect={(key) => setMerchant(merchant === key ? "" : key)} />

      <div className="flex flex-wrap gap-2">
        <input className="input min-w-0 flex-1 sm:max-w-xs" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="input w-auto" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label="Category">
          <option value="">All categories</option>
          <CategoryOptions categories={ctx.categories} />
        </select>
        {family && owners.length > 1 && (
          <select className="input w-auto" value={personId} onChange={(e) => setPersonId(e.target.value)} aria-label="Person">
            <option value="">Everyone</option>
            {owners.map((id) => <option key={id} value={id}>{id === ctx.me ? "You" : ctx.people.get(id)?.display_name ?? "Family member"}</option>)}
          </select>
        )}
        {spendAccounts.length > 1 && (
          <select className="input w-auto" value={accountId} onChange={(e) => setAccountId(e.target.value)} aria-label="Account">
            <option value="">All accounts</option>
            {spendAccounts.filter((a) => !personId || a.user_id === personId).map((a) => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}
          </select>
        )}
      </div>

      {filtering && shown.length > 0 && (
        <p className="text-sm text-ink-muted">{shown.length} transaction{shown.length === 1 ? "" : "s"} · {formatMoney(filteredSpent, "USD")} spent</p>
      )}
      {q.error && <p className="text-sm text-red-700">{q.error.message}</p>}
      {q.isLoading && <p className="text-sm text-ink-muted">Loading transactions…</p>}
      {q.data && shown.length === 0 && (
        <p className="card p-4 text-sm text-ink-muted">
          {inScope.length === 0
            ? family ? "No transactions from accounts shared with this family in this period." : "No transactions in this period yet. New banks can take a few minutes to send their history."
            : "Nothing matches these filters."}
        </p>
      )}
      <div className="space-y-3">
        {byDay.map(([day, txs]) => (
          <section key={day} className="card px-3 py-1">
            <h3 className="flex justify-between border-b border-line py-1.5 text-xs font-semibold text-ink-muted">
              <span>{fmtDay(day, { weekday: "short", month: "short", day: "numeric" })}</span>
            </h3>
            <ul className="divide-y divide-line">
              {txs.map((t) => <TransactionRow key={t.id} tx={t} ctx={ctx} showOwner={family} />)}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
