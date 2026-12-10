"use client";
import {
  PERIOD_LABELS,
  type BankAccount,
  type Budget,
  type BudgetCategory,
  type BudgetScope,
  type DayRange,
  type LimitProgress,
  type PeriodKind,
  type Profile,
} from "@ourly/core";
import type { BankData } from "@ourly/data";

/** Everything the Budget sub-tabs need, built once by the page. */
export interface BudgetCtx {
  scope: BudgetScope;
  me: string;
  tz: string;
  weekStart: number;
  today: string;
  data: BankData;
  /** Accounts whose balances count in this view. */
  balanceAccounts: BankAccount[];
  /** Accounts whose transactions count in this view. */
  spendingIds: Set<string>;
  budgets: Budget[];
  categories: BudgetCategory[];
  categoryById: Map<string, BudgetCategory>;
  accountById: Map<string, BankAccount>;
  people: Map<string, Profile>;
  familyName?: string;
}

/** The limits that belong to this view: mine, or the family's. */
export function scopeBudgets(ctx: Pick<BudgetCtx, "scope" | "me" | "budgets">): Budget[] {
  return ctx.budgets.filter((b) =>
    ctx.scope.kind === "mine" ? b.user_id === ctx.me : b.family_id === ctx.scope.familyId);
}

export const STATE_BAR: Record<LimitProgress["state"], string> = {
  ok: "bg-emerald-600",
  warn: "bg-amber-500",
  over: "bg-red-600",
};

export function PeriodPicker({ value, onChange, range }: { value: PeriodKind; onChange: (p: PeriodKind) => void; range: DayRange }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <select className="input w-auto py-1" value={value} onChange={(e) => onChange(e.target.value as PeriodKind)} aria-label="Period">
        {(Object.keys(PERIOD_LABELS) as PeriodKind[]).map((k) => <option key={k} value={k}>{PERIOD_LABELS[k]}</option>)}
      </select>
      <span className="text-xs text-ink-muted">{fmtDay(range.start)} to {fmtDay(range.end)}</span>
    </label>
  );
}

export function fmtDay(key: string, opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }): string {
  const [y, m, d] = key.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });
}

/** "$1,200.50" or "1200" → cents; null if not a positive amount. */
export function parseMoney(text: string): number | null {
  const n = Number(text.replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
}

export function CategoryDot({ color, size = 10 }: { color: string; size?: number }) {
  return <span className="inline-block shrink-0 rounded-full" style={{ width: size, height: size, background: color }} />;
}

/** A progress bar for spending against a limit, with an optional "where you should be" tick. */
export function LimitBar({ p, pace }: { p: LimitProgress; pace?: number }) {
  return (
    <div className="relative h-2 w-full overflow-hidden rounded-full bg-surface-muted" role="progressbar"
      aria-valuenow={Math.round(p.ratio * 100)} aria-valuemin={0} aria-valuemax={100}>
      <div className={`h-full rounded-full ${STATE_BAR[p.state]}`} style={{ width: `${Math.min(100, p.ratio * 100)}%` }} />
      {pace != null && pace > 0 && pace < 1 && (
        <div className="absolute top-0 h-full w-0.5 bg-ink/40" style={{ left: `${pace * 100}%` }} title="Where you'd be spending evenly" />
      )}
    </div>
  );
}

export function categorySort(a: BudgetCategory, b: BudgetCategory) {
  return a.position - b.position || a.name.localeCompare(b.name);
}

/** <option>s grouped: spending categories, then income and transfers. */
export function CategoryOptions({ categories }: { categories: BudgetCategory[] }) {
  const exp = categories.filter((c) => c.kind === "expense").sort(categorySort);
  const rest = categories.filter((c) => c.kind !== "expense").sort(categorySort);
  return (
    <>
      <optgroup label="Spending">{exp.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>
      <optgroup label="Not spending">{rest.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>
    </>
  );
}
