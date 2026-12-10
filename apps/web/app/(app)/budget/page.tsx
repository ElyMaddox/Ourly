"use client";
import { useBankData } from "@ourly/data";
import { useState } from "react";
import { AccountsView } from "@/components/budget/AccountsView";
import { LinkBankButton } from "@/components/budget/LinkBankButton";
import { OverviewView } from "@/components/budget/OverviewView";

type Tab = "overview" | "accounts";
const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "accounts", label: "Accounts" },
];

/** Budget: linked bank accounts and balances (step 1). Spending, budgets and family views come next. */
export default function BudgetPage() {
  const q = useBankData();
  const [tab, setTab] = useState<Tab>("overview");
  const data = q.data;
  const empty = data && data.connections.length === 0;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2 sm:px-4">
        <div className="flex gap-0.5 rounded-lg bg-surface-muted p-0.5">
          {TABS.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`rounded-md px-3 py-1 text-sm font-medium ${tab === t.id ? "bg-surface shadow-sm" : "text-ink-muted"}`}>
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl p-3 sm:p-4">
          {q.error && <p className="text-sm text-red-700">{q.error.message}</p>}
          {!data && !q.error && <p className="text-sm text-ink-muted">Loading…</p>}
          {empty && (
            <div className="card mx-auto max-w-md p-6 text-center">
              <h2>Link your first bank</h2>
              <p className="mt-2 text-sm text-ink-muted">
                Ourly uses Plaid to read balances and transactions. You sign in to your bank inside Plaid's window;
                Ourly never sees your bank password. Your accounts stay private until you share them with a family.
              </p>
              <div className="mt-4 flex justify-center"><LinkBankButton>Link a bank</LinkBankButton></div>
            </div>
          )}
          {data && !empty && (tab === "overview" ? <OverviewView data={data} /> : <AccountsView data={data} />)}
        </div>
      </div>
    </div>
  );
}
