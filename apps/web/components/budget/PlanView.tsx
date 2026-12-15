"use client";
import {
  accountLabel,
  addDaysToKey,
  budgetTotals,
  formatMoney,
  goalForecast,
  goalProgress,
  goalRate,
  goalSchedule,
  requiredSaving,
  isLiability,
  monthLabel,
  shiftMonth,
  splitLeftover,
  summarizeSpending,
  type BankAccount,
  type GoalKind,
  type SavingsGoal,
} from "@ourly/core";
import { deleteGoal, saveGoal, setLeftover, useBudgetMutation, useGoals, useIncomes, useTransactions, type GoalDraft } from "@ourly/data";
import { useMemo, useState } from "react";
import { ForecastChart, GOAL_COLORS, type ForecastSeries } from "./ForecastChart";
import { parseMoney, scopeBudgets, type BudgetCtx } from "./shared";

const HORIZONS = [12, 24, 60] as const;

/** Plan: monthly amounts toward savings goals and paying off loans. */
export function PlanView({ ctx, openAccounts }: { ctx: BudgetCtx; openAccounts: () => void }) {
  const goalsQ = useGoals();
  const [editing, setEditing] = useState<SavingsGoal | "new" | null>(null);
  const [preset, setPreset] = useState<Partial<GoalDraft> | null>(null);
  const [horizon, setHorizon] = useState<number>(24);
  const [highlight, setHighlight] = useState<string | null>(null);

  const goals = (goalsQ.data ?? []).filter((g) =>
    ctx.scope.kind === "mine" ? g.user_id === ctx.me : g.family_id === ctx.scope.familyId);
  const planned = goals.reduce((s, g) => {
    const p = goalProgress(g, g.account_id ? ctx.accountById.get(g.account_id) : undefined, ctx.today);
    return s + (p.remaining > 0 || p.open ? p.monthly : 0);
  }, 0);

  // What's usually left over: income minus spending over the last 3 full months.
  const thisMonth = `${ctx.today.slice(0, 8)}01`;
  const range = { start: shiftMonth(thisMonth, -3), end: addDaysToKey(thisMonth, -1) };
  const txQ = useTransactions(range);
  const leftOver = useMemo(() => {
    if (!txQ.data) return null;
    const s = summarizeSpending(txQ.data.filter((t) => ctx.spendingIds.has(t.account_id)), ctx.categories, range);
    return Math.round((s.income - s.spent) / 3);
  }, [txQ.data, ctx.spendingIds, ctx.categories, range.start]); // eslint-disable-line react-hooks/exhaustive-deps

  // What you said is left over each month, and what Budgets suggests (income minus limits).
  const incomesQ = useIncomes();
  const incomeRow = (incomesQ.data ?? []).find((i) =>
    ctx.scope.kind === "mine" ? i.user_id === ctx.me : i.family_id === ctx.scope.familyId);
  const entered = incomeRow?.leftover_cents ?? null;
  const budgetPlanned = budgetTotals(scopeBudgets(ctx), { spent: 0, income: 0, byCategory: [], count: 0 }, null).planned;
  const fromBudget = incomeRow?.amount_cents != null && budgetPlanned > 0 ? incomeRow.amount_cents - budgetPlanned : null;
  const available = entered ?? leftOver;

  const loans = ctx.balanceAccounts.filter((a) => isLiability(a.type) && (a.current_cents ?? 0) > 0);
  const unplannedLoans = loans.filter((a) => a.manual && !goals.some((g) => g.account_id === a.id));
  const startNew = (p: Partial<GoalDraft> | null = null) => { setPreset(p); setEditing("new"); };
  const colorOf = (id: string) => GOAL_COLORS[Math.max(0, goals.findIndex((g) => g.id === id)) % GOAL_COLORS.length]!;
  const series: ForecastSeries[] = goals.map((g) => {
    const account = g.account_id ? ctx.accountById.get(g.account_id) : undefined;
    return {
      id: g.id, name: g.name, color: colorOf(g.id), kind: g.kind,
      points: goalForecast(g, account, ctx.today, horizon),
      target: g.kind === "save" ? g.target_cents ?? undefined : undefined,
    };
  });

  return (
    <div className="space-y-4">
      <section className="grid gap-2 sm:grid-cols-3">
        <Tile label="Planned each month" value={formatMoney(planned, "USD", { whole: true })}
          hint={`${goals.length} goal${goals.length === 1 ? "" : "s"}`} />
        {entered != null ? (
          <Tile label="Left over each month" value={formatMoney(entered, "USD", { whole: true })} hint="What you entered below" />
        ) : (
          <Tile label="Usually left over" value={leftOver == null ? "…" : formatMoney(leftOver, "USD", { whole: true })}
            hint={`Income minus spending, ${monthLabel(range.start).split(" ")[0]} to ${monthLabel(range.end).split(" ")[0]} average`} />
        )}
        <Tile label={available != null && planned > available ? "Over what's left" : "Not yet planned"}
          value={available == null ? "…" : formatMoney(Math.abs(available - planned), "USD", { whole: true })}
          tone={available != null && planned > available ? "bad" : "neutral"}
          hint={available != null && planned > available
            ? `Plans add up to more than you ${entered != null ? "have" : "usually have"} left`
            : "Room for more saving or paying down"} />
      </section>

      <LeftoverSplit ctx={ctx} entered={entered} fromBudget={fromBudget} average={leftOver} colorOf={colorOf}
        items={goals.map((g) => {
          const account = g.account_id ? ctx.accountById.get(g.account_id) : undefined;
          const p = goalProgress(g, account, ctx.today);
          return { item: { goal: g, account }, monthly: p.remaining > 0 || p.open ? p.monthly : 0 };
        })} />

      {unplannedLoans.length > 0 && (
        <section className="card flex flex-wrap items-center gap-2 p-3 text-sm">
          <span className="text-ink-muted">No payoff plan yet for</span>
          {unplannedLoans.map((a) => (
            <button key={a.id} className="btn"
              onClick={() => startNew({ kind: "payoff", account_id: a.id, name: `Pay off ${accountLabel(a)}` })}>
              {accountLabel(a)} ({formatMoney(a.current_cents ?? 0, a.currency, { whole: true })})
            </button>
          ))}
        </section>
      )}

      {editing ? (
        <GoalForm key={editing === "new" ? "new" : editing.id} ctx={ctx} goal={editing === "new" ? null : editing} preset={preset}
          onDone={() => { setEditing(null); setPreset(null); }} />
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-primary" onClick={() => startNew({ kind: "save" })}>New savings goal</button>
          <button className="btn" onClick={() => startNew({ kind: "payoff" })}>Plan a loan payoff</button>
          {ctx.scope.kind === "mine" && (
            <button className="btn-ghost text-ink-muted" onClick={openAccounts}>Add a loan from family…</button>
          )}
        </div>
      )}

      {series.length > 0 && (
        <section className="card p-3 sm:p-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2>Forecast</h2>
            <span className="text-xs text-ink-muted">At each goal's monthly amount, with its APY or the account's interest rate</span>
            <div className="ml-auto flex gap-0.5 rounded-lg bg-surface-muted p-0.5" role="group" aria-label="How far ahead">
              {HORIZONS.map((h) => (
                <button key={h} onClick={() => setHorizon(h)}
                  className={`rounded-md px-2.5 py-0.5 text-xs font-medium ${horizon === h ? "bg-surface shadow-sm" : "text-ink-muted"}`}>
                  {h / 12} yr{h > 12 ? "s" : ""}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-2"><ForecastChart series={series} highlight={highlight} /></div>
          <ul className="mt-2 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
            {series.map((s) => {
              const end = s.points[s.points.length - 1]!.cents;
              return (
                <li key={s.id}>
                  <button className={`flex w-full items-center gap-2 rounded px-1 py-0.5 text-left hover:bg-surface-muted ${highlight === s.id ? "bg-surface-muted" : ""}`}
                    onClick={() => setHighlight(highlight === s.id ? null : s.id)}>
                    <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: s.color }} />
                    <span className="min-w-0 flex-1 truncate">{s.name}</span>
                    <span className="text-xs text-ink-muted tabular-nums">
                      {s.kind === "payoff"
                        ? end === 0 ? "paid off" : `${formatMoney(end, "USD", { whole: true })} owed`
                        : formatMoney(end, "USD", { whole: true })} in {horizon / 12} yr{horizon > 12 ? "s" : ""}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {goalsQ.error && <p className="text-sm text-red-700">{goalsQ.error.message}</p>}
      {goalsQ.isLoading && <p className="text-sm text-ink-muted">Loading…</p>}
      {goalsQ.data && goals.length === 0 && !editing && (
        <p className="card p-4 text-sm text-ink-muted">
          Set a monthly amount toward a savings account, a purchase, or a loan you're paying off, and Ourly shows when you'll get there.
          {ctx.scope.kind === "family" && ` Goals here are shared with ${ctx.familyName ?? "the family"}, and anyone in it can change them.`}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {goals.map((g) => (
          <GoalCard key={g.id} goal={g} account={g.account_id ? ctx.accountById.get(g.account_id) : undefined} today={ctx.today}
            color={colorOf(g.id)} accounts={ctx.balanceAccounts} onEdit={() => { setPreset(null); setEditing(g); }} />
        ))}
      </div>
    </div>
  );
}

/** Enter what's left over each month and see how it splits across the goals' monthly amounts. */
function LeftoverSplit({ ctx, entered, fromBudget, average, items, colorOf }: {
  ctx: BudgetCtx;
  entered: number | null;
  fromBudget: number | null;
  average: number | null;
  items: { item: { goal: SavingsGoal; account: BankAccount | undefined }; monthly: number }[];
  colorOf: (id: string) => string;
}) {
  const owner = ctx.scope.kind === "mine" ? { userId: ctx.me } : { familyId: ctx.scope.familyId };
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const save = useBudgetMutation((sb, cents: number | null) => setLeftover(sb, owner, cents));
  const cents = text.trim() === "0" ? 0 : parseMoney(text);
  const money = (c: number) => formatMoney(c, "USD", { whole: true });
  const startEdit = () => { setText(entered != null ? String(entered / 100) : ""); setEditing(true); };
  const split = entered != null ? splitLeftover(entered, items) : null;
  return (
    <section className="card p-3 sm:p-4">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2>Where your leftover goes</h2>
        {entered != null && !editing && (
          <>
            <span className="text-sm text-ink-muted">{money(entered)} a month</span>
            <button className="btn-ghost ml-auto text-xs text-ink-muted" onClick={startEdit}>Edit</button>
          </>
        )}
      </div>
      {editing || entered == null ? (
        <form className="mt-2 flex flex-wrap items-center gap-2" onSubmit={(e) => {
          e.preventDefault();
          if (cents == null) return;
          save.mutate(cents, { onSuccess: () => setEditing(false) });
        }}>
          <label className="text-sm text-ink-muted" htmlFor="plan-leftover">Left over each month $</label>
          <input id="plan-leftover" className="input w-36" inputMode="decimal" placeholder="0" value={text}
            onChange={(e) => setText(e.target.value)} />
          <button className="btn-primary" type="submit" disabled={save.isPending || cents == null}>Save</button>
          {fromBudget != null && fromBudget > 0 && (
            <button className="btn-ghost text-sm" type="button" onClick={() => setText(String(Math.round(fromBudget / 100)))}>
              Use {money(fromBudget)} from Budgets
            </button>
          )}
          {average != null && average > 0 && (
            <button className="btn-ghost text-sm" type="button" onClick={() => setText(String(Math.round(average / 100)))}>
              Use {money(average)} usual
            </button>
          )}
          {editing && entered != null && (
            <button className="btn-ghost text-red-700" type="button" onClick={() => save.mutate(null, { onSuccess: () => setEditing(false) })}>Clear</button>
          )}
          {editing && <button className="btn-ghost" type="button" onClick={() => setEditing(false)}>Cancel</button>}
          {save.error && <span className="w-full text-xs text-red-700">{save.error.message}</span>}
          {!editing && (
            <p className="w-full text-xs text-ink-muted">
              Enter what you have left each month after spending, and see how much of it each goal takes.
              {fromBudget != null && " \"From Budgets\" is your monthly income minus your budget limits."}
            </p>
          )}
        </form>
      ) : split && (
        <ul className="mt-2 space-y-2">
          {split.rows.map(({ item: { goal: g, account }, monthly, share }) => (
            <li key={g.id} className="text-sm">
              <div className="flex items-baseline gap-2">
                <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: colorOf(g.id) }} />
                <span className="min-w-0 flex-1 truncate">
                  {g.name}
                  {account && <span className="text-xs text-ink-muted"> · {accountLabel(account)}</span>}
                </span>
                <span className="tabular-nums">{money(monthly)}</span>
                <span className="w-10 text-right text-xs text-ink-muted tabular-nums">{share == null ? "—" : `${Math.round(share * 100)}%`}</span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                <div className="h-full rounded-full" style={{ width: `${Math.min(1, share ?? 0) * 100}%`, background: colorOf(g.id) }} />
              </div>
            </li>
          ))}
          {split.rows.length === 0 && <li className="text-sm text-ink-muted">No goals have a monthly amount yet.</li>}
          <li className={`flex items-baseline gap-2 border-t border-line pt-2 text-sm ${split.unassigned < 0 ? "text-red-700" : ""}`}>
            <span className="flex-1 font-medium">{split.unassigned < 0 ? "Over what's left" : "Not assigned yet"}</span>
            <span className="tabular-nums">{money(Math.abs(split.unassigned))}</span>
            <span className="w-10 text-right text-xs tabular-nums opacity-70">
              {entered! > 0 ? `${Math.round((Math.abs(split.unassigned) / entered!) * 100)}%` : "—"}
            </span>
          </li>
        </ul>
      )}
    </section>
  );
}

function Tile({ label, value, hint, tone = "neutral" }: { label: string; value: string; hint?: string; tone?: "neutral" | "bad" }) {
  return (
    <div className="card p-3">
      <div className="text-xs font-medium uppercase tracking-wide text-ink-muted">{label}</div>
      <div className={`mt-1 font-display text-2xl font-semibold tabular-nums ${tone === "bad" ? "text-red-700" : ""}`}>{value}</div>
      {hint && <div className="mt-0.5 text-xs text-ink-muted">{hint}</div>}
    </div>
  );
}

function GoalCard({ goal: g, account, today, color, accounts, onEdit }: {
  goal: SavingsGoal;
  account: BankAccount | undefined;
  today: string;
  color: string;
  accounts: BankAccount[];
  onEdit: () => void;
}) {
  const p = goalProgress(g, account, today);
  const add = useBudgetMutation((sb, cents: number) => saveGoal(sb, { ...g, saved_cents: g.saved_cents + cents }));
  const connect = useBudgetMutation((sb, accountId: string) => saveGoal(sb, { ...g, account_id: accountId }));
  const connectable = accounts.filter((a) => (g.kind === "payoff" ? isLiability(a.type) : !isLiability(a.type)));
  const [amount, setAmount] = useState("");
  const [open, setOpen] = useState(false);
  const payoff = g.kind === "payoff";
  const rate = goalRate(g, account);
  const done = !p.open && p.remaining === 0;
  const bar = done ? "bg-emerald-600" : p.onTrack === false ? "bg-amber-500" : payoff ? "bg-sky-600" : "bg-accent";
  return (
    <section className={`card p-3 sm:p-4 ${open ? "sm:col-span-2" : ""}`}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-1.5 truncate text-base">
            <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} />
            {g.name}
          </h2>
          <div className="text-xs text-ink-muted">
            {payoff ? "Paying off" : "Saving"}
            {account ? ` · ${accountLabel(account)}` : g.account_id ? " · account removed" : ""}
            {payoff && account?.apr ? ` · ${account.apr}% APR` : ""}
            {!payoff && rate.percent ? ` · ${rate.percent}% ${rate.apy ? "APY" : "interest"}` : ""}
          </div>
        </div>
        {!done && (
          <button className="btn-ghost text-xs text-ink-muted" onClick={() => setOpen(!open)} aria-expanded={open}>
            <span className={`inline-block transition-transform ${open ? "rotate-90" : ""}`}>›</span> {open ? "Hide payments" : "Payments"}
          </button>
        )}
        <button className="btn-ghost text-xs text-ink-muted" onClick={onEdit}>Edit</button>
      </div>
      <div className="mt-3 flex items-baseline justify-between gap-2 text-sm">
        <span className="font-semibold tabular-nums">{formatMoney(p.done, "USD", { whole: true })}</span>
        <span className="text-xs text-ink-muted tabular-nums">
          {p.open ? "saved, no target" : <>{payoff ? "paid of " : "of "}{formatMoney(p.target, "USD", { whole: true })}</>}
        </span>
      </div>
      {!p.open && <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-surface-muted" role="progressbar"
        aria-valuenow={Math.round(p.ratio * 100)} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full rounded-full ${bar}`} style={{ width: `${p.ratio * 100}%` }} />
      </div>}
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
        {!p.open && (
          <>
            <dt className="text-ink-muted">{payoff ? "Still owed" : "To go"}</dt>
            <dd className="text-right tabular-nums">{formatMoney(p.remaining, "USD", { whole: true })}</dd>
          </>
        )}
        <dt className="text-ink-muted">Plan</dt>
        <dd className="text-right tabular-nums">
          {p.monthly ? `${formatMoney(p.monthly, "USD", { whole: true })}/mo` : "No monthly amount"}
          {p.auto && !done && <span className="text-ink-muted"> (from date)</span>}
        </dd>
        {p.open && p.monthly > 0 && (
          <>
            <dt className="text-ink-muted">In a year</dt>
            <dd className="text-right tabular-nums">{formatMoney(goalForecast(g, account, today, 12)[12]!.cents, "USD", { whole: true })}</dd>
          </>
        )}
        {!done && !p.open && (
          <>
            <dt className="text-ink-muted">{payoff ? "Paid off by" : "Reached by"}</dt>
            <dd className="text-right">
              {p.finishMonth ? monthLabel(p.finishMonth) : p.monthly ? "Never: the payment doesn't cover interest" : "Set a monthly amount"}
            </dd>
          </>
        )}
        {g.target_date && !done && !p.open && p.neededThisMonth != null && (
          <>
            <dt className="text-ink-muted">Rest of this month</dt>
            <dd className="text-right tabular-nums">{formatMoney(p.neededThisMonth, "USD", { whole: true })}</dd>
          </>
        )}
        {g.target_date && !done && !p.open && !p.auto && (
          <>
            <dt className="text-ink-muted">Needed by {monthLabel(g.target_date)}</dt>
            <dd className={`text-right tabular-nums ${p.onTrack === false ? "font-medium text-amber-700" : ""}`}>
              {formatMoney(p.neededMonthly ?? 0, "USD", { whole: true })}/mo{p.onTrack === true ? " ✓" : ""}
            </dd>
          </>
        )}
      </dl>
      {open && !done && <GoalPayments goal={g} account={account} today={today} color={color} />}
      {done && <p className="mt-2 text-sm font-medium text-emerald-700">{payoff ? "Paid off!" : "Goal reached!"}</p>}
      {!account && !done && (
        <form className="mt-3 flex gap-1" onSubmit={(e) => {
          e.preventDefault();
          const c = parseMoney(amount);
          if (c) add.mutate(c, { onSuccess: () => setAmount("") });
        }}>
          <input className="input py-1" inputMode="decimal" placeholder={payoff ? "Paid $" : "Put aside $"} value={amount}
            onChange={(e) => setAmount(e.target.value)} />
          <button className="btn py-1" type="submit" disabled={add.isPending || !parseMoney(amount)}>Add</button>
        </form>
      )}
      {!account && connectable.length > 0 && (
        <label className="mt-2 flex items-center gap-1.5 text-xs text-ink-muted">
          Connect an account
          <select className="input w-auto flex-1 py-0.5 text-xs" value="" disabled={connect.isPending}
            onChange={(e) => e.target.value && connect.mutate(e.target.value)}>
            <option value="">{payoff ? "Pick the loan…" : "Pick where you're saving…"}</option>
            {connectable.map((a) => (
              <option key={a.id} value={a.id}>{accountLabel(a)} ({formatMoney(a.current_cents ?? 0, a.currency, { whole: true })})</option>
            ))}
          </select>
        </label>
      )}
      {account && payoff && account.manual && !done && (
        <p className="mt-2 text-xs text-ink-muted">Record payments on the loan in Accounts and this updates.</p>
      )}
      {(add.error ?? connect.error) && <p className="mt-1 text-xs text-red-700">{(add.error ?? connect.error)!.message}</p>}
    </section>
  );
}

function GoalForm({ ctx, goal, preset, onDone }: {
  ctx: BudgetCtx;
  goal: SavingsGoal | null;
  preset: Partial<GoalDraft> | null;
  onDone: () => void;
}) {
  const init = { ...goal, ...preset };
  const [kind, setKind] = useState<GoalKind>(init.kind ?? "save");
  const [name, setName] = useState(init.name ?? "");
  const [accountId, setAccountId] = useState(init.account_id ?? "");
  const cents = (v: number | null | undefined) => (v ? (v / 100).toFixed(2) : "");
  const [target, setTarget] = useState(cents(goal ? (goal.kind === "payoff" ? goal.start_cents ?? goal.target_cents : goal.target_cents) : null));
  const noTarget = kind === "save" && !target.trim();
  const [saved, setSaved] = useState(cents(goal?.saved_cents));
  const [monthly, setMonthly] = useState(cents(init.monthly_cents));
  const [date, setDate] = useState(init.target_date ?? "");
  const [apy, setApy] = useState(init.apy != null ? String(init.apy) : "");
  const [err, setErr] = useState<string | null>(null);
  const save = useBudgetMutation(saveGoal);
  const remove = useBudgetMutation((sb, id: string) => deleteGoal(sb, id));

  const options = ctx.balanceAccounts.filter((a) => (kind === "payoff" ? isLiability(a.type) : !isLiability(a.type)));
  const account = accountId ? ctx.accountById.get(accountId) : undefined;
  // A payoff tied to an account starts from what that account owes now.
  const targetFromAccount = kind === "payoff" && account && !goal;
  // Left to go, for working out the monthly amount from the date.
  const typedTarget = targetFromAccount ? account.current_cents ?? 0 : parseMoney(target) ?? 0;
  const typedSaved = Math.round((Number(saved.replace(/[$,\s]/g, "")) || 0) * 100);
  const toGo = kind === "payoff"
    ? account ? account.current_cents ?? 0 : typedTarget - typedSaved
    : typedTarget - (account ? account.current_cents ?? 0 : typedSaved);
  const need = date && date > ctx.today && typedTarget > 0 ? requiredSaving(Math.max(0, toGo), ctx.today, date) : null;

  return (
    <form
      className="card grid gap-2 p-3 sm:grid-cols-2 sm:p-4"
      onSubmit={(e) => {
        e.preventDefault();
        const owed = account?.current_cents ?? 0;
        const t = targetFromAccount ? owed : noTarget ? null : parseMoney(target);
        const m = monthly.trim() ? parseMoney(monthly) : null;
        const s = saved.trim() ? Number(saved.replace(/[$,\s]/g, "")) : 0;
        if (!name.trim()) return setErr("Give it a name.");
        if (!t && !noTarget) return setErr(kind === "payoff" ? "Enter how much is owed." : "Target amount should be a number.");
        if (noTarget && !m) return setErr("With no target, enter how much to put in each month.");
        if (monthly.trim() && !m) return setErr("Monthly amount should be a number.");
        if (!Number.isFinite(s) || s < 0) return setErr("Amount so far should be a number.");
        const a = apy.trim() ? Number(apy.replace(/[%\s]/g, "")) : null;
        if (a != null && (!Number.isFinite(a) || a < 0 || a > 100)) return setErr("APY should be a percent, like 4.2.");
        setErr(null);
        const draft: GoalDraft & { id?: string } = {
          id: goal?.id,
          user_id: ctx.scope.kind === "mine" ? ctx.me : null,
          family_id: ctx.scope.kind === "family" ? ctx.scope.familyId : null,
          name: name.trim(),
          kind,
          account_id: accountId || null,
          target_cents: t,
          start_cents: kind === "payoff" ? t : null,
          saved_cents: accountId ? 0 : Math.round(s * 100),
          monthly_cents: m,
          target_date: noTarget ? null : date || null,
          apy: kind === "save" ? a : null,
        };
        if (goal) { draft.user_id = goal.user_id; draft.family_id = goal.family_id; }
        save.mutate(draft, { onSuccess: onDone });
      }}
    >
      <div className="flex gap-0.5 rounded-lg bg-surface-muted p-0.5 sm:col-span-2" role="group" aria-label="Goal type">
        {(["save", "payoff"] as const).map((k) => (
          <button key={k} type="button" onClick={() => { setKind(k); setAccountId(""); }}
            className={`flex-1 rounded-md px-3 py-1 text-sm font-medium ${kind === k ? "bg-surface shadow-sm" : "text-ink-muted"}`}>
            {k === "save" ? "Save toward something" : "Pay off a loan"}
          </button>
        ))}
      </div>
      <label className="text-xs text-ink-muted">Name
        <input className="input mt-0.5" value={name} maxLength={80} placeholder={kind === "save" ? "Emergency fund" : "Loan from Mom"}
          onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="text-xs text-ink-muted">{kind === "save" ? "Savings account (optional)" : "Loan account (optional)"}
        <select className="input mt-0.5" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
          <option value="">{kind === "save" ? "None, I'll enter amounts" : "None, I'll enter payments here"}</option>
          {options.map((a) => (
            <option key={a.id} value={a.id}>{accountLabel(a)} ({formatMoney(a.current_cents ?? 0, a.currency, { whole: true })})</option>
          ))}
        </select>
      </label>
      {targetFromAccount ? (
        <p className="self-end text-xs text-ink-muted">
          Starts from the {formatMoney(account.current_cents ?? 0, account.currency)} owed now; progress follows the account's balance.
        </p>
      ) : (
        <label className="text-xs text-ink-muted">{kind === "save" ? "Target amount (optional)" : "Amount owed at the start"}
          <input className="input mt-0.5" inputMode="decimal" value={target} placeholder="$0.00" onChange={(e) => setTarget(e.target.value)} />
        </label>
      )}
      {!accountId && (
        <label className="text-xs text-ink-muted">{kind === "save" ? "Saved so far" : "Paid so far"}
          <input className="input mt-0.5" inputMode="decimal" value={saved} placeholder="$0.00" onChange={(e) => setSaved(e.target.value)} />
        </label>
      )}
      <label className="text-xs text-ink-muted">Done by (optional)
        <input disabled={noTarget} title={noTarget ? "Needs a target amount" : undefined} className="input mt-0.5" type="date" value={date} min={ctx.today} onChange={(e) => setDate(e.target.value)} />
      </label>
      <label className="text-xs text-ink-muted">{kind === "save" ? "Put aside each month" : "Pay each month"}
        <input className="input mt-0.5" inputMode="decimal" value={monthly}
          placeholder={need ? `Auto: ${formatMoney(need.perMonth, "USD", { whole: true })}` : "$0.00"}
          onChange={(e) => setMonthly(e.target.value)} />
      </label>
      {kind === "save" && (
        <label className="text-xs text-ink-muted">Average APY (optional)
          <input className="input mt-0.5" inputMode="decimal" value={apy}
            placeholder={account?.apr ? `Account: ${account.apr}%` : "e.g. 4.2%"} onChange={(e) => setApy(e.target.value)} />
        </label>
      )}
      {need && (
        <p className="text-xs text-ink-muted sm:col-span-2">
          {monthly.trim() ? "Clear the monthly amount to have it worked out from the date: " : "Worked out from the date, and it updates as you go: "}
          about {formatMoney(Math.round(need.perDay), "USD")}/day, so {formatMoney(need.perMonth, "USD", { whole: true })} a month
          and {formatMoney(need.thisMonth, "USD", { whole: true })} for the rest of this month.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-1 sm:col-span-2">
        <button className="btn-primary" type="submit" disabled={save.isPending}>{save.isPending ? "Saving…" : goal ? "Save" : "Add goal"}</button>
        <button className="btn-ghost" type="button" onClick={onDone}>Cancel</button>
        {goal && (
          <button className="btn-ghost ml-auto text-red-700" type="button" disabled={remove.isPending}
            onClick={() => remove.mutate(goal.id, { onSuccess: onDone })}>Delete goal</button>
        )}
        {(err ?? save.error?.message ?? remove.error?.message) && (
          <span className="w-full text-xs text-red-700">{err ?? save.error?.message ?? remove.error?.message}</span>
        )}
      </div>
    </form>
  );
}

/** The planned payments for a goal, by date, and a chart of how they add up. */
function GoalPayments({ goal: g, account, today, color }: { goal: SavingsGoal; account: BankAccount | undefined; today: string; color: string }) {
  const [all, setAll] = useState(false);
  const setDay = useBudgetMutation((sb, day: number) => saveGoal(sb, { ...g, pay_day: day }));
  const payoff = g.kind === "payoff";
  const p = goalProgress(g, account, today);
  const schedule = useMemo(() => goalSchedule(g, account, today), [g, account, today]);
  const start = payoff ? p.remaining : p.done;
  const interest = schedule.reduce((s, x) => s + x.interest, 0);
  // The "paid in" line only differs from the balance when there's interest.
  const series = ([
    {
      id: "balance", name: payoff ? "Still owed" : "Balance", color, kind: payoff ? "payoff" : "save",
      points: [{ month: today, cents: start }, ...schedule.map((x) => ({ month: x.date, cents: x.balance }))],
      target: payoff ? undefined : g.target_cents ?? undefined,
    },
    {
      id: "paid", name: payoff ? "Paid so far" : "Put in", color: "#78716c", kind: "save",
      points: [{ month: today, cents: payoff ? 0 : start }, ...schedule.map((x) => ({ month: x.date, cents: (payoff ? 0 : start) + x.contributed }))],
    },
  ] as ForecastSeries[]).filter((x) => x.id === "balance" || interest > 0 || payoff);
  const shown = all ? schedule : schedule.slice(0, 12);
  const last = schedule[schedule.length - 1];
  const fmt = (k: string) => {
    const [y, m, d] = k.split("-").map(Number) as [number, number, number];
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  };
  return (
    <div className="mt-3 space-y-3 border-t border-line pt-3">
      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
        <label className="flex items-center gap-1.5">
          {payoff ? "Pay on the" : "Deposit on the"}
          <select className="input w-auto py-0.5 text-xs" value={g.pay_day ?? 1} disabled={setDay.isPending}
            onChange={(e) => setDay.mutate(Number(e.target.value))}>
            {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{ordinal(d)}</option>)}
          </select>
          of each month
        </label>
        {last && (
          <span className="ml-auto">
            {schedule.length} payment{schedule.length === 1 ? "" : "s"} · {formatMoney(last.contributed, "USD", { whole: true })} in total
            {interest > 0 ? ` · ${formatMoney(interest, "USD", { whole: true })} ${payoff ? "interest" : "earned"}` : ""}
          </span>
        )}
      </div>
      {setDay.error && <p className="text-xs text-red-700">{setDay.error.message}</p>}
      {schedule.length === 0 ? (
        <p className="text-sm text-ink-muted">Set a monthly amount or a date to see the payments.</p>
      ) : (
        <>
          <ForecastChart series={series} owedLabel={false} />
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-ink-muted">
                <th className="py-1 font-medium">Date</th>
                <th className="py-1 text-right font-medium">{payoff ? "Payment" : "Deposit"}</th>
                {interest > 0 && <th className="py-1 text-right font-medium">Interest</th>}
                <th className="py-1 text-right font-medium">{payoff ? "Owed after" : "Balance after"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line tabular-nums">
              {shown.map((x) => (
                <tr key={x.date}>
                  <td className="py-1">{fmt(x.date)}</td>
                  <td className="py-1 text-right">{formatMoney(x.amount, "USD")}</td>
                  {interest > 0 && <td className="py-1 text-right text-ink-muted">{x.interest ? `+${formatMoney(x.interest, "USD")}` : "—"}</td>}
                  <td className="py-1 text-right">{formatMoney(x.balance, "USD")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {schedule.length > 12 && (
            <button className="btn-ghost text-xs" onClick={() => setAll(!all)}>
              {all ? "Show fewer" : `Show all ${schedule.length} payments`}
            </button>
          )}
          {schedule.length === 120 && <p className="text-xs text-ink-muted">Showing the first 10 years.</p>}
          {p.open && <p className="text-xs text-ink-muted">No target, so this shows the next 12 months.</p>}
        </>
      )}
    </div>
  );
}

function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th";
  return `${n}${s}`;
}
