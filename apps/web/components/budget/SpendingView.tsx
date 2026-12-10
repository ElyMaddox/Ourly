"use client";
import { accountLabel, categoryOf, formatMoney, merchantKey, periodRange, spendingByMerchant, summarizeSpending, type PeriodKind } from "@ourly/core";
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
  const q = useTransactions(range);
  const [categoryId, setCategoryId] = useState(initialCategory ?? "");
  const [accountId, setAccountId] = useState("");
  const [search, setSearch] = useState("");
  const [personId, setPersonId] = useState(initialPerson ?? "");
  const [merchant, setMerchant] = useState(initialMerchant ?? "");
  const [showMerchants, setShowMerchants] = useState(false);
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
  /** Spending among the filtered list, so a search or merchant filter shows its own total. */
  const filteredSpent = useMemo(() => summarizeSpending(shown, ctx.categories, range).spent, [shown, ctx.categories, range.start, range.end]); // eslint-disable-line react-hooks/exhaustive-deps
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
        <button className="flex w-full items-center justify-between text-left" onClick={() => setShowMerchants(!showMerchants)} aria-expanded={showMerchants}>
          <h2>Top retailers</h2>
          <span className="text-xs text-ink-muted">{showMerchants ? "Hide" : `Show all ${merchants.length}`}</span>
        </button>
        <ul className="mt-2 divide-y divide-line">
          {(showMerchants ? merchants : merchants.slice(0, 5)).map((m) => (
            <li key={m.key}>
              <button className={`flex w-full items-center gap-2 py-1.5 text-left text-sm ${merchant === m.key ? "font-semibold text-accent" : ""}`}
                onClick={() => setMerchant(merchant === m.key ? "" : m.key)}>
                {m.logo_url ? <img src={m.logo_url} alt="" className="h-5 w-5 rounded-full object-cover" /> : <span className="h-5 w-5 rounded-full bg-surface-muted" />}
                <span className="min-w-0 flex-1 truncate">{m.name}</span>
                <span className="text-xs text-ink-muted">{m.count}×</span>
                <span className="w-20 text-right tabular-nums">{formatMoney(m.cents, "USD", { whole: true })}</span>
              </button>
            </li>
          ))}
          {merchants.length === 0 && <li className="py-1.5 text-sm text-ink-muted">No spending in this period.</li>}
        </ul>
      </section>

      {merchantInfo && (
        <div className="flex items-center gap-2 rounded-md bg-accent-soft px-3 py-2 text-sm">
          <span className="flex-1"><b>{merchantInfo.name}</b>: {formatMoney(merchantInfo.cents, "USD")} over {merchantInfo.count} purchase{merchantInfo.count === 1 ? "" : "s"}, {formatMoney(Math.round(merchantInfo.cents / Math.max(1, merchantInfo.count)), "USD")} average</span>
          <button className="btn-ghost text-xs" onClick={() => setMerchant("")}>Clear</button>
        </div>
      )}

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
