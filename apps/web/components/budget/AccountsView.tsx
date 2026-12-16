"use client";
import {
  ACCOUNT_GROUP_LABELS,
  accountGroup,
  accountLabel,
  formatMoney,
  groupAccountsByConnection,
  isLiability,
  type AccountShare,
  type BankAccount,
  type BankConnection,
  type ShareLevel,
} from "@ourly/core";
import {
  refreshBalances,
  type RefreshResult,
  removeConnection,
  setAccountShare,
  updateBankAccount,
  useBudgetMutation,
  type BankData,
  type FamilyWithMembers,
} from "@ourly/data";
import { Avatar } from "@/components/Avatar";
import type { BudgetCtx } from "./shared";
import { useState } from "react";
import { LinkBankButton } from "./LinkBankButton";
import { ManualAccounts } from "./ManualAccounts";

function ago(iso: string | null): string {
  if (!iso) return "never";
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

export function AccountsView({ data, ctx, families }: { data: BankData; ctx: BudgetCtx; families: FamilyWithMembers[] }) {
  if (ctx.scope.kind === "family") return <FamilyAccounts ctx={ctx} families={families} />;
  const mine = data.accounts.filter((a) => a.user_id === ctx.me);
  const groups = groupAccountsByConnection(data.connections, mine.filter((a) => !a.manual));
  const refreshAll = useBudgetMutation((sb) => refreshBalances(sb));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <LinkBankButton>Link a bank</LinkBankButton>
        {groups.length > 0 && (
          <button className="btn" disabled={refreshAll.isPending} onClick={() => refreshAll.mutate(undefined)}>
            {refreshAll.isPending ? "Refreshing…" : "Refresh balances"}
          </button>
        )}
        {refreshAll.error && <span className="text-xs text-red-700">{refreshAll.error.message}</span>}
        {refreshAll.data && <RefreshSummary result={refreshAll.data} connections={data.connections} />}
      </div>
      {families.length > 0 && groups.length > 0 && (
        <p className="text-sm text-ink-muted">
          Accounts are private until you share them. <b>Full</b> shares the balance and every transaction; <b>Balance</b> shares only the balance.
        </p>
      )}
      {groups.map((g) => <ConnectionCard key={g.connection.id} connection={g.connection} accounts={g.accounts} shares={data.shares} families={families} />)}
      <ManualAccounts me={ctx.me} today={ctx.today} accounts={mine.filter((a) => a.manual)} shares={data.shares} families={families} />
    </div>
  );
}

/** What a "Refresh balances" press did, so a bank that failed or only had cached numbers isn't silent. */
function RefreshSummary({ result, connections }: { result: RefreshResult; connections: BankConnection[] }) {
  const name = (id: string) => connections.find((c) => c.id === id)?.institution_name ?? "A bank";
  return (
    <span className="text-xs text-ink-muted">
      {result.failed.length === 0 && result.cached === 0 && "Balances are up to date."}
      {result.failed.length === 0 && result.cached > 0 && `Updated. ${result.cached === 1 ? "One bank" : `${result.cached} banks`} only had Plaid's daily balance.`}
      {result.failed.map((f) => (
        <span key={f.connection_id} className="block text-red-700">{name(f.connection_id)} couldn't update: {f.message}</span>
      ))}
    </span>
  );
}

function ConnectionCard({ connection, accounts, shares, families }: {
  connection: BankConnection;
  accounts: BankAccount[];
  shares: AccountShare[];
  families: FamilyWithMembers[];
}) {
  const [confirmRemove, setConfirmRemove] = useState(false);
  const remove = useBudgetMutation((sb) => removeConnection(sb, connection.id));
  const refresh = useBudgetMutation((sb) => refreshBalances(sb, connection.id));
  return (
    <section className="card p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2>{connection.institution_name}</h2>
        {connection.status === "needs_login" && (
          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-900">Needs you to sign in again</span>
        )}
        {connection.status === "error" && (
          <span className="rounded bg-red-100 px-1.5 py-0.5 text-xs font-medium text-red-700" title={connection.error_code ?? ""}>
            Couldn't update
          </span>
        )}
        <span className="text-xs text-ink-muted">Updated {ago(connection.last_synced_at)}</span>
        <div className="ml-auto flex items-center gap-1">
          {connection.status === "needs_login" ? (
            <LinkBankButton connectionId={connection.id} className="btn">Fix connection</LinkBankButton>
          ) : (
            <button className="btn-ghost" disabled={refresh.isPending} onClick={() => refresh.mutate(undefined)}>
              {refresh.isPending ? "Refreshing…" : "Refresh"}
            </button>
          )}
          {confirmRemove ? (
            <span className="flex items-center gap-1 text-sm">
              Remove this bank?
              <button className="btn-ghost text-red-700" disabled={remove.isPending} onClick={() => remove.mutate(undefined)}>
                {remove.isPending ? "Removing…" : "Remove"}
              </button>
              <button className="btn-ghost" onClick={() => setConfirmRemove(false)}>Cancel</button>
            </span>
          ) : (
            <button className="btn-ghost text-ink-muted" onClick={() => setConfirmRemove(true)}>Remove</button>
          )}
        </div>
      </div>
      {confirmRemove && (
        <p className="mt-1 text-xs text-ink-muted">
          Removing deletes its accounts from Ourly. Plaid still counts it toward the 10-bank limit, so relinking uses another slot.
        </p>
      )}
      {(remove.error ?? refresh.error) && <p className="mt-1 text-xs text-red-700">{(remove.error ?? refresh.error)!.message}</p>}
      <ul className="mt-2 divide-y divide-line">
        {accounts.map((a) => <AccountRow key={a.id} account={a} shares={shares} families={families} />)}
        {accounts.length === 0 && <li className="py-2 text-sm text-ink-muted">No accounts shared from this bank.</li>}
      </ul>
    </section>
  );
}

function AccountRow({ account: a, shares, families }: { account: BankAccount; shares: AccountShare[]; families: FamilyWithMembers[] }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(a.display_name ?? "");
  const save = useBudgetMutation((sb, changes: { display_name?: string | null; hidden?: boolean }) => updateBankAccount(sb, a.id, changes));
  const owed = isLiability(a.type);
  return (
    <li className={`flex flex-wrap items-center gap-x-3 gap-y-1 py-2 ${a.hidden ? "opacity-50" : ""}`}>
      <div className="min-w-0 flex-1">
        {editing ? (
          <form
            className="flex gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              save.mutate({ display_name: name.trim() || null });
              setEditing(false);
            }}
          >
            <input className="input max-w-xs" autoFocus value={name} placeholder={a.name} maxLength={80} onChange={(e) => setName(e.target.value)} />
            <button className="btn" type="submit">Save</button>
            <button className="btn-ghost" type="button" onClick={() => setEditing(false)}>Cancel</button>
          </form>
        ) : (
          <button className="truncate text-left text-sm font-medium hover:underline" title="Rename" onClick={() => setEditing(true)}>
            {accountLabel(a)}
          </button>
        )}
        <div className="text-xs text-ink-muted">
          {ACCOUNT_GROUP_LABELS[accountGroup(a.type)]}
          {a.subtype ? ` · ${a.subtype}` : ""}
          {a.hidden ? " · hidden from totals" : ""}
        </div>
      </div>
      <div className="text-right">
        <div className="text-sm font-semibold tabular-nums">
          {a.current_cents == null ? "—" : formatMoney(a.current_cents, a.currency)}
        </div>
        <div className="text-xs text-ink-muted tabular-nums">
          {owed
            ? a.limit_cents != null ? `owed of ${formatMoney(a.limit_cents, a.currency, { whole: true })} limit` : "owed"
            : a.available_cents != null && a.available_cents !== a.current_cents ? `${formatMoney(a.available_cents, a.currency)} available` : ""}
        </div>
      </div>
      <button className="btn-ghost text-xs text-ink-muted" onClick={() => save.mutate({ hidden: !a.hidden })}>
        {a.hidden ? "Show" : "Hide"}
      </button>
      {families.length > 0 && (
        <div className="flex w-full flex-wrap gap-2">
          {families.map((f) => <ShareSelect key={f.id} account={a} family={f} shares={shares} />)}
        </div>
      )}
    </li>
  );
}

export function ShareSelect({ account, family, shares, balanceOnly }: {
  account: BankAccount;
  family: FamilyWithMembers;
  shares: AccountShare[];
  /** Hand-entered accounts have no transactions, so sharing is just on or off. */
  balanceOnly?: boolean;
}) {
  const level = shares.find((s) => s.account_id === account.id && s.family_id === family.id)?.level ?? "";
  const set = useBudgetMutation((sb, l: ShareLevel | null) => setAccountShare(sb, account.id, family.id, l));
  return (
    <label className="flex items-center gap-1.5 text-xs text-ink-muted">
      Share with {family.name}
      <select className="input w-auto py-0.5 text-xs" value={level} disabled={set.isPending}
        onChange={(e) => set.mutate((e.target.value || null) as ShareLevel | null)}>
        <option value="">Not shared</option>
        {balanceOnly ? (
          <option value={level || "balance"}>Shared</option>
        ) : (
          <>
            <option value="full">Full</option>
            <option value="balance">Balance only</option>
          </>
        )}
      </select>
      {set.error && <span className="text-red-700">{set.error.message}</span>}
    </label>
  );
}

/** Accounts shared with a family, grouped by whose they are. */
function FamilyAccounts({ ctx, families }: { ctx: BudgetCtx; families: FamilyWithMembers[] }) {
  if (ctx.scope.kind !== "family") return null;
  const familyId = ctx.scope.familyId;
  const family = families.find((f) => f.id === familyId);
  const shares = ctx.data.shares.filter((s) => s.family_id === familyId);
  const owners = [...new Set(ctx.balanceAccounts.map((a) => a.user_id))];
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-muted">
        These are the accounts people have shared with {family?.name ?? "this family"}. Share your own from the Accounts tab under Mine.
      </p>
      {owners.length === 0 && <p className="card p-4 text-sm text-ink-muted">Nobody has shared an account with this family yet.</p>}
      {owners.map((uid) => {
        const person = ctx.people.get(uid);
        return (
          <section key={uid} className="card p-3 sm:p-4">
            <div className="flex items-center gap-2">
              {person && <Avatar name={person.display_name} color={person.avatar_color} size={24} />}
              <h2>{uid === ctx.me ? "Yours" : person?.display_name ?? "Family member"}</h2>
            </div>
            <ul className="mt-2 divide-y divide-line">
              {ctx.balanceAccounts.filter((a) => a.user_id === uid).map((a) => {
                const level = shares.find((s) => s.account_id === a.id)?.level;
                return (
                  <li key={a.id} className="flex items-center gap-3 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{accountLabel(a)}</div>
                      <div className="text-xs text-ink-muted">
                        {ACCOUNT_GROUP_LABELS[accountGroup(a.type)]} · {a.manual ? `added by hand${a.lender ? `, from ${a.lender}` : ""}` : level === "full" ? "Full" : "Balance only"}
                      </div>
                    </div>
                    <div className="text-sm font-semibold tabular-nums">{a.current_cents == null ? "—" : formatMoney(a.current_cents, a.currency)}</div>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
