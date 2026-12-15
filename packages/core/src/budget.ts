/**
 * Budget: bank connections, accounts and balance totals. Money is always whole
 * cents (integers); convert Plaid's decimal amounts at the edge with toCents.
 */
import type { UUID } from "./types";

export type ConnectionStatus = "ok" | "needs_login" | "error";
/** Plaid's account types. */
export type AccountType = "depository" | "credit" | "loan" | "investment" | "other";
/** How Ourly groups accounts on screen and in totals. */
export type AccountGroup = "cash" | "credit" | "investments" | "loans" | "other";

export interface BankConnection {
  id: UUID;
  user_id: UUID;
  plaid_item_id: string;
  institution_id: string | null;
  institution_name: string;
  status: ConnectionStatus;
  error_code: string | null;
  last_synced_at: string | null;
  created_at: string;
}

export interface BankAccount {
  id: UUID;
  connection_id: UUID | null;
  user_id: UUID;
  plaid_account_id: string | null;
  name: string;
  official_name: string | null;
  mask: string | null;
  type: string;
  subtype: string | null;
  /** For credit and loan accounts, the amount owed. */
  current_cents: number | null;
  available_cents: number | null;
  limit_cents: number | null;
  currency: string;
  display_name: string | null;
  hidden: boolean;
  balances_at: string | null;
  /** Entered by hand (e.g. a loan from family), not linked through Plaid. */
  manual?: boolean;
  /** Interest rate, percent per year (manual accounts). */
  apr?: number | null;
  /** Who the money is owed to or held by (manual accounts). */
  lender?: string | null;
}

/** Dollars (as Plaid sends them) to whole cents. null stays null. */
export function toCents(amount: number | null | undefined): number | null {
  if (amount == null || !Number.isFinite(amount)) return null;
  return Math.round(amount * 100);
}

/** "$1,234.56", "-$12.00". */
export function formatMoney(cents: number, currency = "USD", opts: { whole?: boolean } = {}): string {
  const digits = opts.whole ? 0 : 2;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(cents / 100);
}

export function accountGroup(type: string): AccountGroup {
  switch (type) {
    case "depository": return "cash";
    case "credit": return "credit";
    case "investment": return "investments";
    case "loan": return "loans";
    default: return "other";
  }
}

export const ACCOUNT_GROUP_LABELS: Record<AccountGroup, string> = {
  cash: "Cash",
  credit: "Credit cards",
  investments: "Investments",
  loans: "Loans",
  other: "Other",
};

/** Credit and loan balances are money owed. */
export function isLiability(type: string): boolean {
  const g = accountGroup(type);
  return g === "credit" || g === "loans";
}

export function accountLabel(a: Pick<BankAccount, "display_name" | "name" | "mask">): string {
  const base = a.display_name?.trim() || a.name;
  return a.mask ? `${base} ··${a.mask}` : base;
}

export interface BalanceSummary {
  cash: number;
  investments: number;
  other: number;
  /** Owed on credit cards (positive = owed). */
  credit: number;
  /** Owed on loans (positive = owed). */
  loans: number;
  assets: number;
  liabilities: number;
  netWorth: number;
  /** Accounts counted (hidden accounts and missing balances are skipped). */
  counted: number;
}

/** Totals across accounts. Hidden accounts and accounts with no balance are left out. */
export function summarizeBalances(accounts: BankAccount[]): BalanceSummary {
  const s: BalanceSummary = { cash: 0, investments: 0, other: 0, credit: 0, loans: 0, assets: 0, liabilities: 0, netWorth: 0, counted: 0 };
  for (const a of accounts) {
    if (a.hidden || a.current_cents == null) continue;
    s[accountGroup(a.type)] += a.current_cents;
    s.counted++;
  }
  s.assets = s.cash + s.investments + s.other;
  s.liabilities = s.credit + s.loans;
  s.netWorth = s.assets - s.liabilities;
  return s;
}

/** Accounts grouped under their connection, connections sorted by bank name, accounts by group then name. */
export function groupAccountsByConnection(
  connections: BankConnection[],
  accounts: BankAccount[],
): { connection: BankConnection; accounts: BankAccount[] }[] {
  const order: AccountGroup[] = ["cash", "credit", "investments", "loans", "other"];
  return [...connections]
    .sort((a, b) => a.institution_name.localeCompare(b.institution_name))
    .map((connection) => ({
      connection,
      accounts: accounts
        .filter((a) => a.connection_id === connection.id)
        .sort((a, b) =>
          order.indexOf(accountGroup(a.type)) - order.indexOf(accountGroup(b.type)) ||
          accountLabel(a).localeCompare(accountLabel(b))),
    }));
}

/** The subset of a Plaid account object that Ourly stores. */
export interface PlaidAccountLike {
  account_id: string;
  name: string;
  official_name?: string | null;
  mask?: string | null;
  type: string;
  subtype?: string | null;
  balances: {
    current?: number | null;
    available?: number | null;
    limit?: number | null;
    iso_currency_code?: string | null;
    unofficial_currency_code?: string | null;
  };
}

/** A Plaid account as the bank_accounts columns the server writes. */
export function plaidAccountToRow(a: PlaidAccountLike, ids: { connection_id: UUID; user_id: UUID }, now: Date) {
  return {
    connection_id: ids.connection_id,
    user_id: ids.user_id,
    plaid_account_id: a.account_id,
    name: a.name,
    official_name: a.official_name ?? null,
    mask: a.mask ?? null,
    type: a.type,
    subtype: a.subtype ?? null,
    current_cents: toCents(a.balances.current),
    available_cents: toCents(a.balances.available),
    limit_cents: toCents(a.balances.limit),
    currency: a.balances.iso_currency_code ?? a.balances.unofficial_currency_code ?? "USD",
    balances_at: now.toISOString(),
  };
}

/** Plaid error codes that mean the person must sign in to the bank again (Link update mode). */
const LOGIN_ERRORS = new Set([
  "ITEM_LOGIN_REQUIRED",
  "PENDING_EXPIRATION",
  "PENDING_DISCONNECT",
  "ACCESS_NOT_GRANTED",
  "INVALID_UPDATED_USERNAME",
]);

export function connectionStatusFor(errorCode: string | null | undefined): ConnectionStatus {
  if (!errorCode) return "ok";
  return LOGIN_ERRORS.has(errorCode) ? "needs_login" : "error";
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------
export type CategoryKind = "expense" | "income" | "transfer";

export interface BudgetCategory {
  id: UUID;
  /** Set for built-in categories only. */
  key: string | null;
  name: string;
  color: string;
  kind: CategoryKind;
  position: number;
  owner_id: UUID | null;
}

export type BuiltinCategoryKey =
  | "groceries" | "dining" | "housing" | "utilities" | "transport" | "shopping" | "health"
  | "entertainment" | "travel" | "kids" | "subscriptions" | "gifts" | "other" | "income" | "transfers";

/**
 * Ourly's built-in category for a Plaid personal_finance_category.
 * The detailed code is checked first, then the primary one.
 */
export function categoryKeyForPlaid(primary: string | null | undefined, detailed: string | null | undefined): BuiltinCategoryKey {
  const d = detailed ?? "";
  const p = primary ?? "";
  const DETAILED: Record<string, BuiltinCategoryKey> = {
    FOOD_AND_DRINK_GROCERIES: "groceries",
    RENT_AND_UTILITIES_RENT: "housing",
    LOAN_PAYMENTS_MORTGAGE_PAYMENT: "housing",
    LOAN_PAYMENTS_CREDIT_CARD_PAYMENT: "transfers",
    ENTERTAINMENT_TV_AND_MOVIES: "subscriptions",
    ENTERTAINMENT_MUSIC_AND_AUDIO: "subscriptions",
    GENERAL_SERVICES_CHILDCARE: "kids",
    GENERAL_SERVICES_EDUCATION: "kids",
    GENERAL_MERCHANDISE_GIFTS_AND_NOVELTIES: "gifts",
    GOVERNMENT_AND_NON_PROFIT_DONATIONS: "gifts",
  };
  if (DETAILED[d]) return DETAILED[d]!;
  const PRIMARY: Record<string, BuiltinCategoryKey> = {
    INCOME: "income",
    TRANSFER_IN: "transfers",
    TRANSFER_OUT: "transfers",
    FOOD_AND_DRINK: "dining",
    RENT_AND_UTILITIES: "utilities",
    HOME_IMPROVEMENT: "housing",
    TRANSPORTATION: "transport",
    TRAVEL: "travel",
    GENERAL_MERCHANDISE: "shopping",
    MEDICAL: "health",
    PERSONAL_CARE: "health",
    ENTERTAINMENT: "entertainment",
  };
  return PRIMARY[p] ?? "other";
}

/** Rule matching is on the merchant (or the bank's name when there is no merchant), ignoring case and spacing. */
export function merchantKey(tx: { merchant_name: string | null; name: string }): string {
  return (tx.merchant_name || tx.name).trim().replace(/\s+/g, " ").toLowerCase();
}

// ---------------------------------------------------------------------------
// Transactions and spending
// ---------------------------------------------------------------------------
export interface BankTransaction {
  id: UUID;
  account_id: UUID;
  user_id: UUID;
  plaid_transaction_id: string;
  /** YYYY-MM-DD, the bank's posting date. */
  date: string;
  authorized_date: string | null;
  /** Plaid's sign: positive = money out, negative = money in. */
  amount_cents: number;
  currency: string;
  name: string;
  merchant_name: string | null;
  logo_url: string | null;
  pfc_primary: string | null;
  pfc_detailed: string | null;
  category_id: UUID | null;
  category_by_user: boolean;
  pending: boolean;
  hidden: boolean;
  note: string | null;
}

/** Inclusive date range as YYYY-MM-DD strings. */
export interface DayRange {
  start: string;
  end: string;
}

export type PeriodKind =
  | "this_month" | "last_month" | "this_week" | "this_year" | "last_30" | "last_90" | "this_quarter" | "last_quarter";

export const PERIOD_LABELS: Record<PeriodKind, string> = {
  this_month: "This month",
  last_month: "Last month",
  this_week: "This week",
  last_30: "Last 30 days",
  last_90: "Last 90 days",
  this_quarter: "This quarter",
  last_quarter: "Last quarter",
  this_year: "This year",
};

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

/** Shift a YYYY-MM-DD date by whole days. */
export function addDaysToKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** The month containing `key` (YYYY-MM-DD). */
export function monthRange(key: string): DayRange {
  const [y, m] = key.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { start: ymd(y, m, 1), end: ymd(y, m, last) };
}

/** First day of the month `delta` months from the one containing `key`. */
export function shiftMonth(key: string, delta: number): string {
  const [y, m] = key.split("-").map(Number) as [number, number];
  const t = new Date(Date.UTC(y, m - 1 + delta, 1));
  return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, 1);
}

/** "December 2026" for any day in that month. */
export function monthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

/** The range for a period, given today's date key in the person's time zone. */
export function periodRange(kind: PeriodKind, today: string, weekStart = 0): DayRange {
  switch (kind) {
    case "this_month": return monthRange(today);
    case "last_month": return monthRange(shiftMonth(today, -1));
    case "this_year": return { start: `${today.slice(0, 4)}-01-01`, end: `${today.slice(0, 4)}-12-31` };
    case "last_30": return { start: addDaysToKey(today, -29), end: today };
    case "last_90": return { start: addDaysToKey(today, -89), end: today };
    case "this_quarter":
    case "last_quarter": {
      // Calendar quarters: Jan–Mar, Apr–Jun, Jul–Sep, Oct–Dec.
      const m = Number(today.slice(5, 7));
      const first = shiftMonth(`${today.slice(0, 5)}${pad(m - ((m - 1) % 3))}-01`, kind === "last_quarter" ? -3 : 0);
      return { start: first, end: monthRange(shiftMonth(first, 2)).end };
    }
    case "this_week": {
      const [y, m, d] = today.split("-").map(Number) as [number, number, number];
      const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      const start = addDaysToKey(today, -((dow - weekStart + 7) % 7));
      return { start, end: addDaysToKey(start, 6) };
    }
  }
}

export function inRange(date: string, r: DayRange): boolean {
  return date >= r.start && date <= r.end;
}

/** The category a transaction counts under: its own, else Other. */
export function categoryOf(tx: BankTransaction, byId: Map<UUID, BudgetCategory>, fallback: BudgetCategory | undefined): BudgetCategory | undefined {
  return (tx.category_id ? byId.get(tx.category_id) : undefined) ?? fallback;
}

export interface CategoryTotal {
  category: BudgetCategory;
  cents: number;
  count: number;
}

export interface SpendingSummary {
  /** Spending: expense categories, money out minus refunds. */
  spent: number;
  /** Money in under income categories (positive). */
  income: number;
  byCategory: CategoryTotal[];
  count: number;
}

/**
 * Spending and income for the transactions in a range. Hidden transactions
 * and transfers (including credit card payments) are left out.
 */
export function summarizeSpending(txs: BankTransaction[], categories: BudgetCategory[], range: DayRange): SpendingSummary {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const other = categories.find((c) => c.key === "other");
  const totals = new Map<UUID, CategoryTotal>();
  let spent = 0, income = 0, count = 0;
  for (const tx of txs) {
    if (tx.hidden || !inRange(tx.date, range)) continue;
    const cat = categoryOf(tx, byId, other);
    if (!cat || cat.kind === "transfer") continue;
    count++;
    if (cat.kind === "income") { income -= tx.amount_cents; continue; }
    spent += tx.amount_cents;
    const t = totals.get(cat.id) ?? { category: cat, cents: 0, count: 0 };
    t.cents += tx.amount_cents;
    t.count++;
    totals.set(cat.id, t);
  }
  const byCategory = [...totals.values()].sort((a, b) => b.cents - a.cents || a.category.position - b.category.position);
  return { spent, income, byCategory, count };
}

/** Spending per day across a range (for a daily bar or cumulative line). */
export function dailySpending(txs: BankTransaction[], categories: BudgetCategory[], range: DayRange): { day: string; cents: number }[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const other = categories.find((c) => c.key === "other");
  const days = new Map<string, number>();
  for (let d = range.start; d <= range.end; d = addDaysToKey(d, 1)) days.set(d, 0);
  for (const tx of txs) {
    if (tx.hidden || !days.has(tx.date)) continue;
    if (categoryOf(tx, byId, other)?.kind !== "expense") continue;
    days.set(tx.date, days.get(tx.date)! + tx.amount_cents);
  }
  return [...days].map(([day, cents]) => ({ day, cents }));
}

// ---------------------------------------------------------------------------
// Limits
// ---------------------------------------------------------------------------
export interface Budget {
  id: UUID;
  user_id: UUID | null;
  family_id: UUID | null;
  /** null (with merchant null) = overall limit. */
  category_id: UUID | null;
  /** A retailer limit: the merchantKey it counts. */
  merchant?: string | null;
  /** The retailer's name as shown. */
  merchant_name?: string | null;
  amount_cents: number;
}

/** The overall monthly limit among these (no category, no retailer). */
export function overallBudget<B extends Budget>(budgets: B[]): B | undefined {
  return budgets.find((b) => b.category_id == null && !b.merchant);
}

/** Spending at one retailer in a range (refunds subtracted), by merchantKey. */
export function merchantSpent(txs: BankTransaction[], categories: BudgetCategory[], range: DayRange, merchant: string): number {
  return spendingByMerchant(txs, categories, range).find((m) => m.key === merchant)?.cents ?? 0;
}

export type LimitState = "ok" | "warn" | "over";

export interface LimitProgress {
  spent: number;
  limit: number;
  /** Spent / limit, 0..∞. */
  ratio: number;
  remaining: number;
  state: LimitState;
}

/** Green under 80%, amber 80–100%, red over. */
export function limitProgress(spent: number, limit: number): LimitProgress {
  const ratio = limit > 0 ? Math.max(0, spent) / limit : 0;
  return { spent, limit, ratio, remaining: limit - spent, state: ratio > 1 ? "over" : ratio >= 0.8 ? "warn" : "ok" };
}

export interface BudgetTotals {
  /** What the month's plan adds up to: the overall limit if set, else the category limits summed. */
  planned: number;
  /** Category limits summed (retailer limits left out, they overlap categories). */
  categoryPlanned: number;
  /** Spent so far this month. */
  spent: number;
  /** Income received so far this month. */
  received: number;
  /**
   * Spending for the month if every limit is kept from here on: each limit counts
   * in full (or what's already spent, if that's more), plus spending with no limit.
   */
  projectedSpend: number;
  /** Expected income minus projectedSpend; null with no expected income. */
  leftover: number | null;
}

/** Totals for the Budgets tab, and what's left of `expectedIncome` if the plan holds. */
export function budgetTotals(budgets: Budget[], summary: SpendingSummary, expectedIncome: number | null): BudgetTotals {
  const overall = overallBudget(budgets);
  const limits = new Map<UUID, number>();
  for (const b of budgets) if (b.category_id != null && !b.merchant) limits.set(b.category_id, b.amount_cents);
  const categoryPlanned = [...limits.values()].reduce((a, c) => a + c, 0);
  let projectedSpend: number;
  if (overall) {
    projectedSpend = Math.max(summary.spent, overall.amount_cents);
  } else {
    const spentBy = new Map(summary.byCategory.map((c) => [c.category.id, c.cents]));
    projectedSpend = summary.spent;
    for (const [id, limit] of limits) projectedSpend += Math.max(0, limit - Math.max(0, spentBy.get(id) ?? 0));
  }
  return {
    planned: overall ? overall.amount_cents : categoryPlanned,
    categoryPlanned,
    spent: summary.spent,
    received: summary.income,
    projectedSpend,
    leftover: expectedIncome == null ? null : expectedIncome - projectedSpend,
  };
}

/**
 * How far through the month `today` is (0..1), to compare against spending
 * ("67% spent, 50% of the month gone"). 1 for a month that is over.
 */
export function monthElapsed(month: DayRange, today: string): number {
  if (today > month.end) return 1;
  if (today < month.start) return 0;
  const total = Number(month.end.slice(8));
  return Number(today.slice(8)) / total;
}

// ---------------------------------------------------------------------------
// Sharing and scope
// ---------------------------------------------------------------------------
export type ShareLevel = "full" | "balance";

export interface AccountShare {
  account_id: UUID;
  family_id: UUID;
  level: ShareLevel;
}

/** Which accounts a view uses: "mine" = my own accounts; a family id = accounts shared with it. */
export type BudgetScope = { kind: "mine" } | { kind: "family"; familyId: UUID };

export function scopeAccounts(
  scope: BudgetScope,
  accounts: BankAccount[],
  shares: AccountShare[],
  me: UUID,
): { balances: BankAccount[]; spendingIds: Set<UUID> } {
  if (scope.kind === "mine") {
    const mine = accounts.filter((a) => a.user_id === me);
    return { balances: mine, spendingIds: new Set(mine.map((a) => a.id)) };
  }
  const here = shares.filter((s) => s.family_id === scope.familyId);
  const ids = new Set(here.map((s) => s.account_id));
  return {
    balances: accounts.filter((a) => ids.has(a.id)),
    spendingIds: new Set(here.filter((s) => s.level === "full").map((s) => s.account_id)),
  };
}

/** Net worth per day from balance snapshots (accounts missing a day carry their last balance forward). */
export function netWorthSeries(
  snapshots: { account_id: UUID; day: string; current_cents: number | null }[],
  accounts: BankAccount[],
): { day: string; cents: number }[] {
  const typeOf = new Map(accounts.filter((a) => !a.hidden).map((a) => [a.id, a.type]));
  const days = [...new Set(snapshots.map((s) => s.day))].sort();
  const byDay = new Map<string, Map<UUID, number>>();
  for (const s of snapshots) {
    if (!typeOf.has(s.account_id) || s.current_cents == null) continue;
    (byDay.get(s.day) ?? byDay.set(s.day, new Map()).get(s.day)!).set(s.account_id, s.current_cents);
  }
  const last = new Map<UUID, number>();
  return days.map((day) => {
    for (const [id, c] of byDay.get(day) ?? []) last.set(id, c);
    let cents = 0;
    for (const [id, c] of last) cents += isLiability(typeOf.get(id)!) ? -c : c;
    return { day, cents };
  });
}

export interface PersonSpending {
  user_id: UUID;
  spent: number;
  income: number;
  byCategory: CategoryTotal[];
}

/** Spending split by whose account it came from (family view). Biggest spender first. */
export function spendingByPerson(txs: BankTransaction[], categories: BudgetCategory[], range: DayRange): PersonSpending[] {
  const byUser = new Map<UUID, BankTransaction[]>();
  for (const t of txs) (byUser.get(t.user_id) ?? byUser.set(t.user_id, []).get(t.user_id)!).push(t);
  return [...byUser].map(([user_id, list]) => {
    const s = summarizeSpending(list, categories, range);
    return { user_id, spent: s.spent, income: s.income, byCategory: s.byCategory };
  }).sort((a, b) => b.spent - a.spent);
}

export interface MerchantTotal {
  /** merchantKey: lowercase, spacing normalized. */
  key: string;
  /** The name as most often shown. */
  name: string;
  logo_url: string | null;
  /** Spending (expense categories), refunds subtracted. */
  cents: number;
  count: number;
}

/** Spending per merchant (retailer) in a range, biggest first. Same rules as summarizeSpending. */
export function spendingByMerchant(txs: BankTransaction[], categories: BudgetCategory[], range: DayRange): MerchantTotal[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const other = categories.find((c) => c.key === "other");
  const totals = new Map<string, MerchantTotal & { names: Map<string, number> }>();
  for (const tx of txs) {
    if (tx.hidden || !inRange(tx.date, range)) continue;
    if (categoryOf(tx, byId, other)?.kind !== "expense") continue;
    const key = merchantKey(tx);
    const t = totals.get(key) ?? { key, name: "", logo_url: null, cents: 0, count: 0, names: new Map() };
    const shown = (tx.merchant_name || tx.name).trim();
    t.names.set(shown, (t.names.get(shown) ?? 0) + 1);
    t.logo_url ??= tx.logo_url;
    t.cents += tx.amount_cents;
    t.count++;
    totals.set(key, t);
  }
  return [...totals.values()]
    .map(({ names, ...t }) => ({ ...t, name: [...names].sort((a, b) => b[1] - a[1])[0]![0] }))
    .sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name));
}

// ---------------------------------------------------------------------------
// Time series and averages (charts)
// ---------------------------------------------------------------------------
export type BucketSize = "day" | "week" | "month";

export interface Bucket {
  start: string;
  end: string;
  /** Short axis label: "Dec 5", "Dec 1–7", "Dec". */
  label: string;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const shortDay = (key: string) => `${MONTHS[Number(key.slice(5, 7)) - 1]} ${Number(key.slice(8))}`;

/** Days in a range, inclusive. */
export function daysIn(r: DayRange): number {
  const t = (k: string) => Date.UTC(Number(k.slice(0, 4)), Number(k.slice(5, 7)) - 1, Number(k.slice(8)));
  return Math.round((t(r.end) - t(r.start)) / 86_400_000) + 1;
}

/** Days per bar: daily up to ~5 weeks, weekly up to ~4 months, monthly beyond. */
export function bucketSizeFor(r: DayRange): BucketSize {
  const n = daysIn(r);
  return n <= 35 ? "day" : n <= 125 ? "week" : "month";
}

/** Split a range into chart buckets (weeks run from the range's first day; months are calendar months). */
export function buckets(r: DayRange, size: BucketSize = bucketSizeFor(r)): Bucket[] {
  const out: Bucket[] = [];
  let start = r.start;
  while (start <= r.end) {
    let end: string;
    if (size === "day") end = start;
    else if (size === "week") end = addDaysToKey(start, 6);
    else end = monthRange(start).end;
    if (end > r.end) end = r.end;
    const label = size === "day" ? shortDay(start)
      : size === "week" ? `${shortDay(start)}–${start.slice(5, 7) === end.slice(5, 7) ? Number(end.slice(8)) : shortDay(end)}`
      : MONTHS[Number(start.slice(5, 7)) - 1]!;
    out.push({ start, end, label });
    start = addDaysToKey(end, 1);
  }
  return out;
}

/** Narrows which transactions a chart or average counts. */
export interface SpendFilter {
  categoryId?: string;
  merchant?: string;
}

export interface SeriesPoint extends Bucket {
  spent: number;
  income: number;
  count: number;
}

/** Spending (and income) per bucket. With a category or retailer filter, income is only what matches it. */
export function spendingSeries(
  txs: BankTransaction[],
  categories: BudgetCategory[],
  range: DayRange,
  filter: SpendFilter = {},
  size: BucketSize = bucketSizeFor(range),
): SeriesPoint[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const other = categories.find((c) => c.key === "other");
  const bs = buckets(range, size);
  const points: SeriesPoint[] = bs.map((b) => ({ ...b, spent: 0, income: 0, count: 0 }));
  for (const tx of txs) {
    if (tx.hidden || !inRange(tx.date, range)) continue;
    const cat = categoryOf(tx, byId, other);
    if (!cat || cat.kind === "transfer") continue;
    if (filter.categoryId && cat.id !== filter.categoryId) continue;
    if (filter.merchant && merchantKey(tx) !== filter.merchant) continue;
    // Buckets are sorted and contiguous: binary search by start.
    let lo = 0, hi = points.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (points[mid]!.start <= tx.date) lo = mid; else hi = mid - 1; }
    const p = points[lo]!;
    if (cat.kind === "income") p.income -= tx.amount_cents;
    else { p.spent += tx.amount_cents; p.count++; }
  }
  return points;
}

export interface Averages {
  spent: number;
  income: number;
  count: number;
  /** Days counted: the range, cut off at today for a period still running. */
  days: number;
  perDay: number;
  perWeek: number;
  /** Per 30.44-day month. */
  perMonth: number;
  incomePerMonth: number;
  perPurchase: number;
  /** (income − spent) / income, null without income. */
  savingsRate: number | null;
}

/**
 * Totals and averages for a range. Days in the future are not counted, so
 * "per day" this month means per day so far.
 */
export function spendingAverages(points: SeriesPoint[], range: DayRange, today: string): Averages {
  const spent = points.reduce((s, p) => s + p.spent, 0);
  const income = points.reduce((s, p) => s + p.income, 0);
  const count = points.reduce((s, p) => s + p.count, 0);
  const end = today < range.end ? today : range.end;
  const days = end < range.start ? 0 : daysIn({ start: range.start, end });
  const perDay = days ? spent / days : 0;
  return {
    spent, income, count, days,
    perDay: Math.round(perDay),
    perWeek: Math.round(perDay * 7),
    perMonth: Math.round(perDay * 30.44),
    incomePerMonth: days ? Math.round((income / days) * 30.44) : 0,
    perPurchase: count ? Math.round(spent / count) : 0,
    savingsRate: income > 0 ? (income - spent) / income : null,
  };
}

// ---------------------------------------------------------------------------
// Savings and payoff goals
// ---------------------------------------------------------------------------
export type GoalKind = "save" | "payoff";

export interface SavingsGoal {
  id: UUID;
  user_id: UUID | null;
  family_id: UUID | null;
  name: string;
  kind: GoalKind;
  account_id: UUID | null;
  /** Save goals: null = no target, just a monthly amount put in (open-ended). */
  target_cents: number | null;
  /** Payoff: owed when the goal started. */
  start_cents: number | null;
  /** Save goals with no account: put aside so far (by hand). Payoff goals with no account: paid so far. */
  saved_cents: number;
  monthly_cents: number | null;
  target_date: string | null;
  /** Day of the month payments happen (1-28); null = the 1st. */
  pay_day?: number | null;
  /** Save goals: average yearly interest (APY, %) to forecast with; null = the account's rate, if any. */
  apy?: number | null;
}

/** Yearly rate in % a goal grows (save) or accrues (payoff) at: its own APY, else the account's rate. */
export function goalRate(goal: Pick<SavingsGoal, "kind" | "apy">, account: BankAccount | undefined): { percent: number; apy: boolean } {
  if (goal.kind === "save" && goal.apy != null) return { percent: goal.apy, apy: true };
  return { percent: account?.apr ?? 0, apy: false };
}

/** Interest per period of `days` (or a month when omitted) at the goal's rate. APY compounds to the period; an APR divides. */
function periodRate(goal: Pick<SavingsGoal, "kind" | "apy">, account: BankAccount | undefined, days?: number): number {
  const { percent, apy } = goalRate(goal, account);
  if (!percent) return 0;
  const fraction = days == null ? 1 / 12 : days / 365.25;
  return apy ? Math.pow(1 + percent / 100, fraction) - 1 : (percent / 100) * fraction;
}

/** Months until savings of `start` reach `target`, adding `monthly` and interest at `r` a month. Infinity past 100 years. */
export function monthsToSave(start: number, target: number, monthly: number, r: number): number {
  let v = start;
  for (let m = 0; m <= 1200; m++) {
    if (v >= target) return m;
    v = v * (1 + r) + monthly;
  }
  return Infinity;
}

export interface GoalProgress {
  /** A save goal with no target: it keeps going at the monthly amount. */
  open: boolean;
  /** Saved, or paid off. */
  done: number;
  target: number;
  remaining: number;
  ratio: number;
  /** First day of the month it's reached at the planned monthly amount; null without a plan. */
  finishMonth: string | null;
  /** Per month to reach it by target_date; null without a date. */
  neededMonthly: number | null;
  /** Still needed this calendar month to stay on pace (prorated by day); null without a date. */
  neededThisMonth: number | null;
  /** The monthly amount in use: the one set, or the needed one when none is set. */
  monthly: number;
  /** True when no monthly amount is set and it follows the target date. */
  auto: boolean;
  /** Set monthly ≥ needed monthly; null if either is missing. */
  onTrack: boolean | null;
}

/**
 * What it takes to reach `remaining` by `targetDate`, spread evenly per day
 * from today up to (not including) the target date, so a goal set mid-month
 * only asks for the rest of this month's share.
 */
export function requiredSaving(remaining: number, today: string, targetDate: string) {
  const days = Math.max(1, daysIn({ start: today, end: targetDate }) - 1);
  const perDay = Math.max(0, remaining) / days;
  const monthEnd = monthRange(today).end;
  const leftThisMonth = Number(monthEnd.slice(8)) - Number(today.slice(8)) + 1;
  return {
    days,
    perDay,
    perMonth: Math.ceil(perDay * 30.44),
    thisMonth: Math.ceil(perDay * Math.min(days, leftThisMonth)),
  };
}

/** Whole months from today's month to the target date's month (at least 1). */
export function monthsUntil(today: string, date: string): number {
  const m = (k: string) => Number(k.slice(0, 4)) * 12 + Number(k.slice(5, 7)) - 1;
  return Math.max(1, m(date) - m(today));
}

/**
 * Months to pay off a balance at a monthly payment with interest compounding
 * monthly. Infinity if the payment doesn't cover the interest.
 */
export function monthsToPayoff(balanceCents: number, aprPercent: number, monthlyCents: number): number {
  if (balanceCents <= 0) return 0;
  if (monthlyCents <= 0) return Infinity;
  const r = aprPercent / 100 / 12;
  if (r <= 0) return Math.ceil(balanceCents / monthlyCents);
  const x = 1 - (r * balanceCents) / monthlyCents;
  if (x <= 0) return Infinity;
  return Math.ceil(-Math.log(x) / Math.log(1 + r) - 1e-9);
}

export function goalProgress(goal: SavingsGoal, account: BankAccount | undefined, today: string): GoalProgress {
  let done: number, target: number;
  const open = goal.kind === "save" && goal.target_cents == null;
  if (open) {
    const done = Math.max(0, account ? account.current_cents ?? 0 : goal.saved_cents);
    const monthly = goal.monthly_cents ?? 0;
    return {
      open, done, target: 0, remaining: 0, ratio: 0, finishMonth: null,
      neededMonthly: null, neededThisMonth: null, monthly, auto: false, onTrack: null,
    };
  }
  if (goal.kind === "payoff") {
    target = goal.start_cents ?? goal.target_cents ?? 0;
    const owed = account?.current_cents ?? Math.max(0, target - goal.saved_cents);
    done = Math.max(0, target - owed);
  } else {
    target = goal.target_cents ?? 0;
    done = Math.max(0, account ? account.current_cents ?? 0 : goal.saved_cents);
  }
  const remaining = Math.max(0, target - done);
  const need = goal.target_date && goal.target_date > today ? requiredSaving(remaining, today, goal.target_date) : null;
  const neededMonthly = goal.target_date ? need?.perMonth ?? remaining : null;
  const auto = goal.monthly_cents == null && neededMonthly != null;
  const monthly = goal.monthly_cents ?? neededMonthly ?? 0;
  const months = goal.kind === "payoff"
    ? monthsToPayoff(remaining, account?.apr ?? 0, monthly)
    : monthsToSave(done, target, monthly, periodRate(goal, account));
  const finishMonth = remaining === 0 ? `${today.slice(0, 8)}01`
    : Number.isFinite(months) ? shiftMonth(today, months) : null;
  return {
    open, done, target, remaining,
    ratio: target > 0 ? Math.min(1, done / target) : 0,
    finishMonth,
    neededMonthly,
    neededThisMonth: goal.target_date ? need?.thisMonth ?? remaining : null,
    monthly,
    auto,
    onTrack: neededMonthly != null && goal.monthly_cents != null ? monthly >= neededMonthly : null,
  };
}

export interface LeftoverShare<T> {
  item: T;
  monthly: number;
  /** Part of the leftover (0..), null when there's no leftover to split. */
  share: number | null;
}

/**
 * How a month's leftover is split across goals' monthly amounts: each one's
 * share, what's assigned in total, and what's left unassigned (negative when
 * the plans add up to more than is left over).
 */
export function splitLeftover<T>(leftover: number, items: { item: T; monthly: number }[]) {
  const rows: LeftoverShare<T>[] = items
    .filter((x) => x.monthly > 0)
    .map((x) => ({ ...x, share: leftover > 0 ? x.monthly / leftover : null }))
    .sort((a, b) => b.monthly - a.monthly);
  const assigned = rows.reduce((s, x) => s + x.monthly, 0);
  return { rows, assigned, unassigned: leftover - assigned };
}

export interface ForecastPoint {
  /** First day of the month (YYYY-MM-01). */
  month: string;
  /** Save goals: projected balance. Payoff goals: projected amount still owed. */
  cents: number;
}

/**
 * Month-by-month projection at the goal's monthly amount, from this month
 * (point 0, today's figure) through `months` months ahead. Interest compounds
 * monthly from the linked account's rate: a loan's APR adds to what's owed, a
 * savings account's rate adds to the balance. Payoffs stop at zero.
 */
export function goalForecast(goal: SavingsGoal, account: BankAccount | undefined, today: string, months: number): ForecastPoint[] {
  const p = goalProgress(goal, account, today);
  const r = periodRate(goal, account);
  const monthly = p.monthly;
  let v = goal.kind === "payoff" ? p.remaining : p.done;
  const start = `${today.slice(0, 8)}01`;
  const out: ForecastPoint[] = [{ month: start, cents: v }];
  for (let i = 1; i <= months; i++) {
    v = goal.kind === "payoff" ? Math.max(0, Math.round(v * (1 + r)) - monthly) : Math.round(v * (1 + r)) + monthly;
    out.push({ month: shiftMonth(start, i), cents: v });
  }
  return out;
}

export interface ScheduledPayment {
  date: string;
  /** Paid in (savings) or paid toward the loan. */
  amount: number;
  /** Interest since the last payment: earned on savings, added to a loan. */
  interest: number;
  /** After this payment: the savings balance, or what's still owed. */
  balance: number;
  /** Total paid in so far, this one included. */
  contributed: number;
}

/**
 * The planned payments for a goal, from the next pay day until it's reached
 * (or `max` payments). With an automatic amount (target date, no monthly set)
 * each payment covers the days since the last one at the per-day rate, and
 * the last one before the date covers the rest. Interest from the account's
 * rate accrues by day between payments.
 */
export function goalSchedule(goal: SavingsGoal, account: BankAccount | undefined, today: string, max = 120): ScheduledPayment[] {
  const p = goalProgress(goal, account, today);
  if (p.open) max = Math.min(max, 12); // no end: show the next year
  if ((!p.open && p.remaining <= 0) || p.monthly <= 0) return [];
  const day = String(goal.pay_day ?? 1).padStart(2, "0");
  const thisMonth = `${today.slice(0, 8)}${day}`;
  let date = thisMonth >= today ? thisMonth : `${shiftMonth(today, 1).slice(0, 8)}${day}`;
  const payoff = goal.kind === "payoff";
  const target = goal.kind === "save" ? goal.target_cents ?? Infinity : 0;
  const rate = (days: number) => periodRate(goal, account, days);
  const perDay = p.auto && goal.target_date ? requiredSaving(p.remaining, today, goal.target_date).perDay : 0;
  let balance = payoff ? p.remaining : p.done;
  let contributed = 0;
  let prev = today;
  const out: ScheduledPayment[] = [];
  while (out.length < max) {
    const days = Math.max(0, daysIn({ start: prev, end: date }) - 1);
    const interest = Math.round(balance * rate(days));
    balance += interest;
    const left = payoff ? balance : Math.max(0, target - balance);
    if (left <= 0) break;
    const next = `${shiftMonth(date, 1).slice(0, 8)}${day}`;
    let amount = p.auto ? Math.ceil(perDay * days) : p.monthly;
    if (p.auto && goal.target_date && next >= goal.target_date) amount = left; // last one before the date
    amount = Math.min(amount, left);
    if (amount <= 0) { date = next; continue; } // a pay day of today with nothing due yet
    balance += payoff ? -amount : amount;
    contributed += amount;
    out.push({ date, amount, interest, balance, contributed });
    if ((payoff ? balance : target - balance) <= 0) break;
    prev = date;
    date = next;
  }
  return out;
}
