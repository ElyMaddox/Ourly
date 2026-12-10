"use client";
import { accountLabel, formatMoney, isLiability, type AccountShare, type BankAccount } from "@ourly/core";
import {
  createManualAccount,
  deleteManualAccount,
  deletePayment,
  recordPayment,
  updateManualAccount,
  useBudgetMutation,
  usePayments,
  type FamilyWithMembers,
  type ManualAccountKind,
} from "@ourly/data";
import { useState } from "react";
import { fmtDay, parseMoney } from "./shared";
import { ShareSelect } from "./AccountsView";

const KIND_LABEL: Record<ManualAccountKind, string> = {
  loan: "Loan I'm paying off",
  savings: "Savings",
  asset: "Other asset",
};

function kindOf(a: BankAccount): ManualAccountKind {
  return a.type === "loan" ? "loan" : a.type === "depository" ? "savings" : "asset";
}

/** Amounts can be zero here (a paid-off loan, an empty savings account). */
function parseBalance(text: string): number | null {
  if (text.trim() === "") return null;
  const n = Number(text.replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
}

function parseApr(text: string): number | null | undefined {
  if (text.trim() === "") return null;
  const n = Number(text.replace(/[%\s]/g, ""));
  return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 100) / 100 : undefined;
}

/** Accounts entered by hand: loans from family, cash savings, anything Plaid can't link. */
export function ManualAccounts({ me, today, accounts, shares, families }: {
  me: string;
  today: string;
  accounts: BankAccount[];
  shares: AccountShare[];
  families: FamilyWithMembers[];
}) {
  const [adding, setAdding] = useState(false);
  return (
    <section className="card p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2>Added by hand</h2>
        <span className="text-xs text-ink-muted">Loans and accounts you can't link, like a loan from family</span>
        {!adding && <button className="btn ml-auto" onClick={() => setAdding(true)}>Add account</button>}
      </div>
      {adding && <AddManualAccount me={me} onDone={() => setAdding(false)} />}
      <ul className="mt-2 divide-y divide-line">
        {accounts.map((a) => <ManualRow key={a.id} account={a} today={today} shares={shares} families={families} />)}
        {accounts.length === 0 && !adding && (
          <li className="py-2 text-sm text-ink-muted">None yet. Add a loan to track what you owe and log payments as you make them.</li>
        )}
      </ul>
    </section>
  );
}

function AddManualAccount({ me, onDone }: { me: string; onDone: () => void }) {
  const [kind, setKind] = useState<ManualAccountKind>("loan");
  const [name, setName] = useState("");
  const [lender, setLender] = useState("");
  const [balance, setBalance] = useState("");
  const [apr, setApr] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const create = useBudgetMutation((sb, v: Parameters<typeof createManualAccount>[2]) => createManualAccount(sb, me, v));
  return (
    <form
      className="mt-3 grid gap-2 rounded-md bg-surface-muted p-3 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        const cents = parseBalance(balance);
        const rate = parseApr(apr);
        if (!name.trim()) return setErr("Give it a name.");
        if (cents == null) return setErr("Enter the balance, like 4,500.");
        if (rate === undefined) return setErr("Interest rate should be a percent from 0 to 100.");
        setErr(null);
        create.mutate({ kind, name: name.trim(), lender: lender.trim() || null, balanceCents: cents, apr: rate }, { onSuccess: onDone });
      }}
    >
      <label className="text-xs text-ink-muted">Type
        <select className="input mt-0.5" value={kind} onChange={(e) => setKind(e.target.value as ManualAccountKind)}>
          {(Object.keys(KIND_LABEL) as ManualAccountKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
        </select>
      </label>
      <label className="text-xs text-ink-muted">Name
        <input className="input mt-0.5" value={name} maxLength={80} placeholder={kind === "loan" ? "Car loan from Mom" : "Emergency fund"}
          onChange={(e) => setName(e.target.value)} />
      </label>
      {kind === "loan" && (
        <label className="text-xs text-ink-muted">Who it's from (optional)
          <input className="input mt-0.5" value={lender} maxLength={80} placeholder="Mom" onChange={(e) => setLender(e.target.value)} />
        </label>
      )}
      <label className="text-xs text-ink-muted">{kind === "loan" ? "Still owed" : "Balance"}
        <input className="input mt-0.5" inputMode="decimal" value={balance} placeholder="$0.00" onChange={(e) => setBalance(e.target.value)} />
      </label>
      <label className="text-xs text-ink-muted">Interest rate, % per year (optional)
        <input className="input mt-0.5" inputMode="decimal" value={apr} placeholder="0" onChange={(e) => setApr(e.target.value)} />
      </label>
      <div className="flex items-end gap-1 sm:col-span-2">
        <button className="btn-primary" type="submit" disabled={create.isPending}>{create.isPending ? "Adding…" : "Add"}</button>
        <button className="btn-ghost" type="button" onClick={onDone}>Cancel</button>
        {(err ?? create.error?.message) && <span className="text-xs text-red-700">{err ?? create.error?.message}</span>}
      </div>
    </form>
  );
}

function ManualRow({ account: a, today, shares, families }: {
  account: BankAccount;
  today: string;
  shares: AccountShare[];
  families: FamilyWithMembers[];
}) {
  const [open, setOpen] = useState(false);
  const owed = isLiability(a.type);
  return (
    <li className="py-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button className="min-w-0 flex-1 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
          <div className="flex items-center gap-1 truncate text-sm font-medium">
            <span className={`inline-block text-ink-muted transition-transform ${open ? "rotate-90" : ""}`}>›</span>
            {accountLabel(a)}
          </div>
          <div className="text-xs text-ink-muted">
            {KIND_LABEL[kindOf(a)]}
            {a.lender ? ` · from ${a.lender}` : ""}
            {a.apr ? ` · ${a.apr}% APR` : ""}
          </div>
        </button>
        <div className="text-right">
          <div className="text-sm font-semibold tabular-nums">{formatMoney(a.current_cents ?? 0, a.currency)}</div>
          <div className="text-xs text-ink-muted">{owed ? (a.current_cents ? "owed" : "paid off") : ""}</div>
        </div>
      </div>
      {open && <ManualDetails account={a} today={today} shares={shares} families={families} />}
    </li>
  );
}

function ManualDetails({ account: a, today, shares, families }: {
  account: BankAccount;
  today: string;
  shares: AccountShare[];
  families: FamilyWithMembers[];
}) {
  const owed = isLiability(a.type);
  const payments = usePayments(a.id);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const pay = useBudgetMutation(recordPayment);
  const unpay = useBudgetMutation((sb, id: string) => deletePayment(sb, id));
  const remove = useBudgetMutation((sb) => deleteManualAccount(sb, a.id));
  const error = pay.error ?? unpay.error ?? remove.error ?? payments.error;
  return (
    <div className="mt-2 space-y-3 rounded-md bg-surface-muted p-3">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const cents = parseMoney(amount);
          if (!cents || !date) return;
          pay.mutate({ accountId: a.id, date, amountCents: cents, note: note.trim() || null }, {
            onSuccess: () => { setAmount(""); setNote(""); void payments.refetch(); },
          });
        }}
      >
        <label className="text-xs text-ink-muted">{owed ? "Payment" : "Deposit"}
          <input className="input mt-0.5 w-28" inputMode="decimal" value={amount} placeholder="$0.00" onChange={(e) => setAmount(e.target.value)} />
        </label>
        <label className="text-xs text-ink-muted">Date
          <input className="input mt-0.5 w-36" type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="min-w-32 flex-1 text-xs text-ink-muted">Note (optional)
          <input className="input mt-0.5" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
        </label>
        <button className="btn-primary" type="submit" disabled={pay.isPending || !parseMoney(amount)}>
          {pay.isPending ? "Saving…" : owed ? "Record payment" : "Record deposit"}
        </button>
      </form>

      <div>
        <div className="text-xs font-medium uppercase tracking-wide text-ink-muted">History</div>
        {payments.isLoading && <p className="text-sm text-ink-muted">Loading…</p>}
        {payments.data?.length === 0 && <p className="text-sm text-ink-muted">Nothing recorded yet.</p>}
        <ul className="divide-y divide-line">
          {payments.data?.map((p) => (
            <li key={p.id} className="flex items-center gap-2 py-1.5 text-sm">
              <span className="w-16 shrink-0 text-ink-muted">{fmtDay(p.date)}</span>
              <span className="min-w-0 flex-1 truncate text-ink-muted">{p.note}</span>
              <span className="font-medium tabular-nums">{formatMoney(p.amount_cents, a.currency)}</span>
              <button className="btn-ghost px-1 text-xs text-ink-muted" title="Delete and put the amount back on the balance"
                disabled={unpay.isPending} onClick={() => unpay.mutate(p.id, { onSuccess: () => void payments.refetch() })}>
                Undo
              </button>
            </li>
          ))}
        </ul>
      </div>

      {editing ? <EditManual account={a} onDone={() => setEditing(false)} /> : (
        <div className="flex flex-wrap items-center gap-1">
          <button className="btn-ghost text-xs" onClick={() => setEditing(true)}>Edit details or balance</button>
          {confirmDelete ? (
            <span className="flex items-center gap-1 text-xs">
              Delete this account and its history?
              <button className="btn-ghost text-xs text-red-700" disabled={remove.isPending} onClick={() => remove.mutate(undefined)}>Delete</button>
              <button className="btn-ghost text-xs" onClick={() => setConfirmDelete(false)}>Cancel</button>
            </span>
          ) : (
            <button className="btn-ghost text-xs text-ink-muted" onClick={() => setConfirmDelete(true)}>Delete</button>
          )}
        </div>
      )}
      {families.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {families.map((f) => <ShareSelect key={f.id} account={a} family={f} shares={shares} balanceOnly />)}
        </div>
      )}
      {error && <p className="text-xs text-red-700">{error.message}</p>}
    </div>
  );
}

function EditManual({ account: a, onDone }: { account: BankAccount; onDone: () => void }) {
  const [name, setName] = useState(a.name);
  const [lender, setLender] = useState(a.lender ?? "");
  const [balance, setBalance] = useState(((a.current_cents ?? 0) / 100).toFixed(2));
  const [apr, setApr] = useState(a.apr == null ? "" : String(a.apr));
  const [err, setErr] = useState<string | null>(null);
  const save = useBudgetMutation((sb, v: Parameters<typeof updateManualAccount>[2]) => updateManualAccount(sb, a.id, v));
  return (
    <form
      className="grid gap-2 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        const cents = parseBalance(balance);
        const rate = parseApr(apr);
        if (!name.trim() || cents == null || rate === undefined) return setErr("Check the name, balance and rate.");
        const changes: Parameters<typeof updateManualAccount>[2] = { name: name.trim(), lender: lender.trim() || null, apr: rate };
        if (cents !== a.current_cents) changes.current_cents = cents;
        save.mutate(changes, { onSuccess: onDone });
      }}
    >
      <label className="text-xs text-ink-muted">Name
        <input className="input mt-0.5" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
      </label>
      {a.type === "loan" && (
        <label className="text-xs text-ink-muted">Who it's from
          <input className="input mt-0.5" value={lender} maxLength={80} onChange={(e) => setLender(e.target.value)} />
        </label>
      )}
      <label className="text-xs text-ink-muted">{a.type === "loan" ? "Still owed" : "Balance"}
        <input className="input mt-0.5" inputMode="decimal" value={balance} onChange={(e) => setBalance(e.target.value)} />
      </label>
      <label className="text-xs text-ink-muted">Interest rate, %
        <input className="input mt-0.5" inputMode="decimal" value={apr} onChange={(e) => setApr(e.target.value)} />
      </label>
      <div className="flex items-center gap-1 sm:col-span-2">
        <button className="btn" type="submit" disabled={save.isPending}>Save</button>
        <button className="btn-ghost" type="button" onClick={onDone}>Cancel</button>
        <span className="text-xs text-ink-muted">Changing the balance here doesn't add to the payment history.</span>
        {(err ?? save.error?.message) && <span className="text-xs text-red-700">{err ?? save.error?.message}</span>}
      </div>
    </form>
  );
}
