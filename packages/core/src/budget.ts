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
  connection_id: UUID;
  user_id: UUID;
  plaid_account_id: string;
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
