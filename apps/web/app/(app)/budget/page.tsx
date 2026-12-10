"use client";
import { dateKey, scopeAccounts, type BudgetScope, type PeriodKind } from "@ourly/core";
import { useBankData, useBudgets } from "@ourly/data";
import { useEffect, useMemo, useState } from "react";
import { AccountsView } from "@/components/budget/AccountsView";
import { BudgetsView } from "@/components/budget/BudgetsView";
import { LinkBankButton } from "@/components/budget/LinkBankButton";
import { OverviewView } from "@/components/budget/OverviewView";
import { PlanView } from "@/components/budget/PlanView";
import type { BudgetCtx } from "@/components/budget/shared";
import { SpendingView } from "@/components/budget/SpendingView";
import { useAppData } from "@/lib/useAppData";

type Tab = "overview" | "spending" | "budgets" | "plan" | "accounts";
const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "spending", label: "Spending" },
  { id: "budgets", label: "Budgets" },
  { id: "plan", label: "Plan" },
  { id: "accounts", label: "Accounts" },
];
const SCOPE_KEY = "ourly.budget.scope";

/** Budget: personal and family finance from linked bank accounts. */
export default function BudgetPage() {
  const app = useAppData();
  const q = useBankData();
  const budgetsQ = useBudgets();
  const [tab, setTab] = useState<Tab>("overview");
  const [period, setPeriod] = useState<PeriodKind>("this_month");
  const [scopeId, setScopeId] = useState("mine");
  const [spendingFilter, setSpendingFilter] = useState<{ categoryId?: string; personId?: string; merchant?: string }>({});

  useEffect(() => { setScopeId(localStorage.getItem(SCOPE_KEY) ?? "mine"); }, []);
  const chooseScope = (id: string) => { setScopeId(id); localStorage.setItem(SCOPE_KEY, id); };

  const family = app.families.find((f) => f.id === scopeId);
  const scope: BudgetScope = family ? { kind: "family", familyId: family.id } : { kind: "mine" };
  const data = q.data;
  const me = app.me?.id;

  const ctx = useMemo<BudgetCtx | null>(() => {
    if (!data || !me) return null;
    const { balances, spendingIds } = scopeAccounts(scope, data.accounts, data.shares, me);
    return {
      scope,
      me,
      tz: app.tz,
      weekStart: app.weekStart,
      today: dateKey(new Date(), app.tz),
      data,
      balanceAccounts: balances,
      spendingIds,
      budgets: budgetsQ.data ?? [],
      categories: data.categories,
      categoryById: new Map(data.categories.map((c) => [c.id, c])),
      accountById: new Map(data.accounts.map((a) => [a.id, a])),
      people: app.people,
      familyName: family?.name,
    };
  }, [data, me, scope.kind, family?.id, app.tz, app.weekStart, budgetsQ.data, app.people]); // eslint-disable-line react-hooks/exhaustive-deps

  const noBanks = data && scope.kind === "mine" && tab !== "accounts" && tab !== "plan"
    && data.connections.length === 0 && !data.accounts.some((a) => a.user_id === me && a.manual);
  const openSpending = (filter: { categoryId?: string; personId?: string; merchant?: string } = {}) => { setSpendingFilter(filter); setTab("spending"); };

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2 sm:px-4">
        <div className="flex gap-0.5 overflow-x-auto rounded-lg bg-surface-muted p-0.5">
          {TABS.map((t) => (
            <button key={t.id} onClick={() => { setTab(t.id); setSpendingFilter({}); }}
              className={`whitespace-nowrap rounded-md px-3 py-1 text-sm font-medium ${tab === t.id ? "bg-surface shadow-sm" : "text-ink-muted"}`}>
              {t.label}
            </button>
          ))}
        </div>
        {app.families.length > 0 && (
          <div className="ml-auto flex gap-0.5 rounded-lg bg-surface-muted p-0.5" role="group" aria-label="Whose finances">
            {[{ id: "mine", name: "Mine" }, ...app.families.map((f) => ({ id: f.id, name: f.name }))].map((s) => (
              <button key={s.id} onClick={() => chooseScope(s.id)}
                className={`whitespace-nowrap rounded-md px-3 py-1 text-sm font-medium ${(family?.id ?? "mine") === s.id ? "bg-accent-soft text-accent" : "text-ink-muted"}`}>
                {s.name}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl p-3 sm:p-4">
          {(q.error ?? budgetsQ.error) && <p className="text-sm text-red-700">{(q.error ?? budgetsQ.error)!.message}</p>}
          {!ctx && !q.error && <p className="text-sm text-ink-muted">Loading…</p>}
          {noBanks && (
            <div className="card mx-auto max-w-md p-6 text-center">
              <h2>Link your first bank</h2>
              <p className="mt-2 text-sm text-ink-muted">
                Ourly uses Plaid to read balances and transactions. You sign in to your bank inside Plaid's window;
                Ourly never sees your bank password. Your accounts stay private until you share them with a family.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <LinkBankButton>Link a bank</LinkBankButton>
                <button className="btn" onClick={() => setTab("accounts")}>Add a loan or account by hand</button>
              </div>
            </div>
          )}
          {ctx && !noBanks && (
            tab === "overview" ? <OverviewView ctx={ctx} period={period} setPeriod={setPeriod} openSpending={openSpending} />
            : tab === "spending" ? <SpendingView key={`${scopeId}-${spendingFilter.categoryId ?? ""}-${spendingFilter.personId ?? ""}-${spendingFilter.merchant ?? ""}`} ctx={ctx} period={period} setPeriod={setPeriod}
                initialCategory={spendingFilter.categoryId} initialPerson={spendingFilter.personId} initialMerchant={spendingFilter.merchant} />
            : tab === "budgets" ? <BudgetsView key={scopeId} ctx={ctx} />
            : tab === "plan" ? <PlanView key={scopeId} ctx={ctx} openAccounts={() => setTab("accounts")} />
            : <AccountsView data={ctx.data} ctx={ctx} families={app.families} />
          )}
        </div>
      </div>
    </div>
  );
}
