"use client";
import { formatMoney, summarizeBalances } from "@ourly/core";
import type { BankData } from "@ourly/data";

function Tile({ label, cents, note, big }: { label: string; cents: number; note?: string; big?: boolean }) {
  return (
    <div className="card p-3">
      <div className="text-xs font-medium text-ink-muted">{label}</div>
      <div className={`font-display font-semibold tabular-nums tracking-tight ${big ? "text-3xl" : "text-xl"}`}>
        {formatMoney(cents, "USD", { whole: true })}
      </div>
      {note && <div className="text-xs text-ink-muted">{note}</div>}
    </div>
  );
}

/** Balance totals. Spending and budgets join this view in later steps. */
export function OverviewView({ data }: { data: BankData }) {
  const s = summarizeBalances(data.accounts);
  const hidden = data.accounts.filter((a) => a.hidden).length;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="col-span-2 sm:col-span-4">
          <Tile big label="Net worth" cents={s.netWorth} note={`${s.counted} account${s.counted === 1 ? "" : "s"}${hidden ? `, ${hidden} hidden` : ""}`} />
        </div>
        <Tile label="Cash" cents={s.cash} />
        {s.investments !== 0 && <Tile label="Investments" cents={s.investments} />}
        <Tile label="Credit cards owed" cents={s.credit} />
        {s.loans !== 0 && <Tile label="Loans owed" cents={s.loans} />}
      </div>
    </div>
  );
}
