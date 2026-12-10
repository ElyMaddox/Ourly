"use client";
import {
  accountLabel,
  addDaysToKey,
  formatMoney,
  goalProgress,
  isLiability,
  monthLabel,
  shiftMonth,
  summarizeSpending,
  type BankAccount,
  type GoalKind,
  type SavingsGoal,
} from "@ourly/core";
import { deleteGoal, saveGoal, useBudgetMutation, useGoals, useTransactions, type GoalDraft } from "@ourly/data";
import { useMemo, useState } from "react";
import { parseMoney, type BudgetCtx } from "./shared";

/** Plan: monthly amounts toward savings goals and paying off loans. */
export function PlanView({ ctx, openAccounts }: { ctx: BudgetCtx; openAccounts: () => void }) {
  const goalsQ = useGoals();
  const [editing, setEditing] = useState<SavingsGoal | "new" | null>(null);
  const [preset, setPreset] = useState<Partial<GoalDraft> | null>(null);

  const goals = (goalsQ.data ?? []).filter((g) =>
    ctx.scope.kind === "mine" ? g.user_id === ctx.me : g.family_id === ctx.scope.familyId);
  const planned = goals.reduce((s, g) => s + (g.monthly_cents ?? 0), 0);

  // What's usually left over: income minus spending over the last 3 full months.
  const thisMonth = `${ctx.today.slice(0, 8)}01`;
  const range = { start: shiftMonth(thisMonth, -3), end: addDaysToKey(thisMonth, -1) };
  const txQ = useTransactions(range);
  const leftOver = useMemo(() => {
    if (!txQ.data) return null;
    const s = summarizeSpending(txQ.data.filter((t) => ctx.spendingIds.has(t.account_id)), ctx.categories, range);
    return Math.round((s.income - s.spent) / 3);
  }, [txQ.data, ctx.spendingIds, ctx.categories, range.start]); // eslint-disable-line react-hooks/exhaustive-deps

  const loans = ctx.balanceAccounts.filter((a) => isLiability(a.type) && (a.current_cents ?? 0) > 0);
  const unplannedLoans = loans.filter((a) => a.manual && !goals.some((g) => g.account_id === a.id));
  const startNew = (p: Partial<GoalDraft> | null = null) => { setPreset(p); setEditing("new"); };

  return (
    <div className="space-y-4">
      <section className="grid gap-2 sm:grid-cols-3">
        <Tile label="Planned each month" value={formatMoney(planned, "USD", { whole: true })}
          hint={`${goals.length} goal${goals.length === 1 ? "" : "s"}`} />
        <Tile label="Usually left over" value={leftOver == null ? "…" : formatMoney(leftOver, "USD", { whole: true })}
          hint={`Income minus spending, ${monthLabel(range.start).split(" ")[0]} to ${monthLabel(range.end).split(" ")[0]} average`} />
        <Tile label={leftOver != null && planned > leftOver ? "Over what's left" : "Not yet planned"}
          value={leftOver == null ? "…" : formatMoney(Math.abs(leftOver - planned), "USD", { whole: true })}
          tone={leftOver != null && planned > leftOver ? "bad" : "neutral"}
          hint={leftOver != null && planned > leftOver ? "Plans add up to more than you usually have left" : "Room for more saving or paying down"} />
      </section>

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
            onEdit={() => { setPreset(null); setEditing(g); }} />
        ))}
      </div>
    </div>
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

function GoalCard({ goal: g, account, today, onEdit }: { goal: SavingsGoal; account: BankAccount | undefined; today: string; onEdit: () => void }) {
  const p = goalProgress(g, account, today);
  const add = useBudgetMutation((sb, cents: number) => saveGoal(sb, { ...g, saved_cents: g.saved_cents + cents }));
  const [amount, setAmount] = useState("");
  const payoff = g.kind === "payoff";
  const done = p.remaining === 0;
  const bar = done ? "bg-emerald-600" : p.onTrack === false ? "bg-amber-500" : payoff ? "bg-sky-600" : "bg-accent";
  return (
    <section className="card p-3 sm:p-4">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base">{g.name}</h2>
          <div className="text-xs text-ink-muted">
            {payoff ? "Paying off" : "Saving"}
            {account ? ` · ${accountLabel(account)}` : g.account_id ? " · account removed" : ""}
            {payoff && account?.apr ? ` · ${account.apr}% APR` : ""}
          </div>
        </div>
        <button className="btn-ghost text-xs text-ink-muted" onClick={onEdit}>Edit</button>
      </div>
      <div className="mt-3 flex items-baseline justify-between gap-2 text-sm">
        <span className="font-semibold tabular-nums">{formatMoney(p.done, "USD", { whole: true })}</span>
        <span className="text-xs text-ink-muted tabular-nums">
          {payoff ? "paid of " : "of "}{formatMoney(p.target, "USD", { whole: true })}
        </span>
      </div>
      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-surface-muted" role="progressbar"
        aria-valuenow={Math.round(p.ratio * 100)} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full rounded-full ${bar}`} style={{ width: `${p.ratio * 100}%` }} />
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
        <dt className="text-ink-muted">{payoff ? "Still owed" : "To go"}</dt>
        <dd className="text-right tabular-nums">{formatMoney(p.remaining, "USD", { whole: true })}</dd>
        <dt className="text-ink-muted">Plan</dt>
        <dd className="text-right tabular-nums">{g.monthly_cents ? `${formatMoney(g.monthly_cents, "USD", { whole: true })}/mo` : "No monthly amount"}</dd>
        {!done && (
          <>
            <dt className="text-ink-muted">{payoff ? "Paid off by" : "Reached by"}</dt>
            <dd className="text-right">
              {p.finishMonth ? monthLabel(p.finishMonth) : g.monthly_cents ? "Never: the payment doesn't cover interest" : "Set a monthly amount"}
            </dd>
          </>
        )}
        {g.target_date && !done && (
          <>
            <dt className="text-ink-muted">Needed by {monthLabel(g.target_date)}</dt>
            <dd className={`text-right tabular-nums ${p.onTrack === false ? "font-medium text-amber-700" : ""}`}>
              {formatMoney(p.neededMonthly ?? 0, "USD", { whole: true })}/mo{p.onTrack === true ? " ✓" : ""}
            </dd>
          </>
        )}
      </dl>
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
      {account && payoff && account.manual && !done && (
        <p className="mt-2 text-xs text-ink-muted">Record payments on the loan in Accounts and this updates.</p>
      )}
      {add.error && <p className="mt-1 text-xs text-red-700">{add.error.message}</p>}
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
  const [saved, setSaved] = useState(cents(goal?.saved_cents));
  const [monthly, setMonthly] = useState(cents(init.monthly_cents));
  const [date, setDate] = useState(init.target_date ?? "");
  const [err, setErr] = useState<string | null>(null);
  const save = useBudgetMutation(saveGoal);
  const remove = useBudgetMutation((sb, id: string) => deleteGoal(sb, id));

  const options = ctx.balanceAccounts.filter((a) => (kind === "payoff" ? isLiability(a.type) : !isLiability(a.type)));
  const account = accountId ? ctx.accountById.get(accountId) : undefined;
  // A payoff tied to an account starts from what that account owes now.
  const targetFromAccount = kind === "payoff" && account && !goal;

  return (
    <form
      className="card grid gap-2 p-3 sm:grid-cols-2 sm:p-4"
      onSubmit={(e) => {
        e.preventDefault();
        const owed = account?.current_cents ?? 0;
        const t = targetFromAccount ? owed : parseMoney(target);
        const m = monthly.trim() ? parseMoney(monthly) : null;
        const s = saved.trim() ? Number(saved.replace(/[$,\s]/g, "")) : 0;
        if (!name.trim()) return setErr("Give it a name.");
        if (!t) return setErr(kind === "payoff" ? "Enter how much is owed." : "Enter a target amount.");
        if (monthly.trim() && !m) return setErr("Monthly amount should be a number.");
        if (!Number.isFinite(s) || s < 0) return setErr("Amount so far should be a number.");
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
          target_date: date || null,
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
        <label className="text-xs text-ink-muted">{kind === "save" ? "Target amount" : "Amount owed at the start"}
          <input className="input mt-0.5" inputMode="decimal" value={target} placeholder="$0.00" onChange={(e) => setTarget(e.target.value)} />
        </label>
      )}
      {!accountId && (
        <label className="text-xs text-ink-muted">{kind === "save" ? "Saved so far" : "Paid so far"}
          <input className="input mt-0.5" inputMode="decimal" value={saved} placeholder="$0.00" onChange={(e) => setSaved(e.target.value)} />
        </label>
      )}
      <label className="text-xs text-ink-muted">{kind === "save" ? "Put aside each month" : "Pay each month"}
        <input className="input mt-0.5" inputMode="decimal" value={monthly} placeholder="$0.00" onChange={(e) => setMonthly(e.target.value)} />
      </label>
      <label className="text-xs text-ink-muted">Done by (optional)
        <input className="input mt-0.5" type="date" value={date} min={ctx.today} onChange={(e) => setDate(e.target.value)} />
      </label>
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
