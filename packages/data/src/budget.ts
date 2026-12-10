/**
 * Budget data access: bank connections and accounts. Reads go straight to
 * Supabase (RLS keeps them to the signed-in person). Anything that talks to
 * Plaid goes through the app's server routes under /api/plaid, which hold the
 * Plaid secret and access tokens.
 */
import { merchantKey, type AccountShare, type BankAccount, type BankConnection, type BankTransaction, type Budget, type BudgetCategory, type DayRange, type ShareLevel } from "@ourly/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { OurlyClient } from "./api";
import { useClient } from "./hooks";

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

export const budgetKeys = {
  all: ["budget"] as const,
  accounts: ["budget", "accounts"] as const,
  transactions: (r: DayRange) => ["budget", "transactions", r.start, r.end] as const,
  snapshots: (since: string) => ["budget", "snapshots", since] as const,
  budgets: ["budget", "limits"] as const,
};

export interface BankData {
  /** My own connections (others' are never visible). */
  connections: BankConnection[];
  /** My accounts plus accounts shared with my families. */
  accounts: BankAccount[];
  shares: AccountShare[];
  categories: BudgetCategory[];
}

export async function fetchBankData(sb: OurlyClient): Promise<BankData> {
  const [c, a, s, cats] = await Promise.all([
    sb.from("bank_connections").select("*").order("institution_name"),
    sb.from("bank_accounts").select("*").order("name"),
    sb.from("account_shares").select("account_id, family_id, level"),
    sb.from("budget_categories").select("*").order("position").order("name"),
  ]);
  const num = (v: unknown) => (v == null ? null : Number(v)); // bigint can arrive as a string
  return {
    connections: check(c) as BankConnection[],
    shares: check(s) as AccountShare[],
    categories: check(cats) as BudgetCategory[],
    accounts: (check(a) as BankAccount[]).map((x) => ({
      ...x,
      current_cents: num(x.current_cents),
      available_cents: num(x.available_cents),
      limit_cents: num(x.limit_cents),
    })),
  };
}

export async function updateBankAccount(
  sb: OurlyClient,
  id: string,
  changes: { display_name?: string | null; hidden?: boolean },
) {
  check(await sb.from("bank_accounts").update(changes).eq("id", id));
}

/** bigint columns can arrive as strings. */
function numify<T extends object>(row: T, ...cols: (keyof T)[]): T {
  const out = { ...row } as Record<string, unknown>;
  for (const c of cols) if (out[c as string] != null) out[c as string] = Number(out[c as string]);
  return out as T;
}

/** Transactions in a date range on every account I can see. Pages past PostgREST's 1,000-row cap. */
export async function fetchTransactions(sb: OurlyClient, range: DayRange): Promise<BankTransaction[]> {
  const out: BankTransaction[] = [];
  for (let from = 0; ; from += 1000) {
    const rows = check(await sb.from("transactions").select("*")
      .gte("date", range.start).lte("date", range.end)
      .order("date", { ascending: false }).order("id")
      .range(from, from + 999)) as BankTransaction[];
    out.push(...rows.map((r) => numify(r, "amount_cents")));
    if (rows.length < 1000) return out;
  }
}

export async function fetchSnapshots(sb: OurlyClient, since: string) {
  const out: { account_id: string; day: string; current_cents: number | null }[] = [];
  for (let from = 0; ; from += 1000) {
    const rows = check(await sb.from("balance_snapshots").select("*").gte("day", since).order("day").range(from, from + 999));
    out.push(...rows.map((r) => numify(r, "current_cents")));
    if (rows.length < 1000) return out;
  }
}

export async function fetchBudgets(sb: OurlyClient): Promise<Budget[]> {
  return (check(await sb.from("budgets").select("id, user_id, family_id, category_id, amount_cents")) as Budget[])
    .map((b) => numify(b, "amount_cents"));
}

export async function updateTransaction(
  sb: OurlyClient,
  id: string,
  changes: { category_id?: string | null; category_by_user?: boolean; hidden?: boolean; note?: string | null },
) {
  check(await sb.from("transactions").update(changes).eq("id", id));
}

/**
 * "Always put this merchant in this category": saves a rule for my accounts
 * and moves my existing transactions from that merchant (except ones I set by hand).
 */
export async function setMerchantRule(sb: OurlyClient, me: string, tx: BankTransaction, categoryId: string) {
  const merchant = merchantKey(tx);
  check(await sb.from("category_rules").upsert({ user_id: me, merchant, category_id: categoryId }, { onConflict: "user_id,merchant" }));
  const col = tx.merchant_name ? "merchant_name" : "name";
  const value = tx.merchant_name ?? tx.name;
  check(await sb.from("transactions").update({ category_id: categoryId })
    .eq("user_id", me).eq("category_by_user", false).ilike(col, value.replace(/[%_\\]/g, (c) => `\\${c}`)));
}

/** Share an account with a family at a level, or stop sharing (null). */
export async function setAccountShare(sb: OurlyClient, accountId: string, familyId: string, level: ShareLevel | null) {
  if (level == null) check(await sb.from("account_shares").delete().eq("account_id", accountId).eq("family_id", familyId));
  else check(await sb.from("account_shares").upsert({ account_id: accountId, family_id: familyId, level }, { onConflict: "account_id,family_id" }));
}

/** Set a monthly limit (amount null removes it). Owner is me or a family. */
export async function setBudget(
  sb: OurlyClient,
  owner: { userId: string } | { familyId: string },
  categoryId: string | null,
  amountCents: number | null,
) {
  let q = sb.from("budgets").select("id");
  q = "userId" in owner ? q.eq("user_id", owner.userId) : q.eq("family_id", owner.familyId);
  q = categoryId ? q.eq("category_id", categoryId) : q.is("category_id", null);
  const existing = check(await q.maybeSingle()) as { id: string } | null;
  if (amountCents == null) {
    if (existing) check(await sb.from("budgets").delete().eq("id", existing.id));
  } else if (existing) {
    check(await sb.from("budgets").update({ amount_cents: amountCents }).eq("id", existing.id));
  } else {
    check(await sb.from("budgets").insert({
      user_id: "userId" in owner ? owner.userId : null,
      family_id: "familyId" in owner ? owner.familyId : null,
      category_id: categoryId,
      amount_cents: amountCents,
    }));
  }
}

export async function createCategory(sb: OurlyClient, draft: { name: string; color: string }): Promise<BudgetCategory> {
  return check(await sb.from("budget_categories").insert({ ...draft, kind: "expense" }).select().single()) as BudgetCategory;
}

let plaidBase = "";
/** The iPhone app calls this once with the website's URL; the web leaves it empty (same origin). */
export function setPlaidBaseUrl(url: string) {
  plaidBase = url.replace(/\/$/, "");
}

/**
 * POST to one of the app's /api/plaid routes as the signed-in person.
 * `baseUrl` is empty on the web (same origin); the iPhone app passes the site URL.
 */
export async function plaidRequest<T>(sb: OurlyClient, route: string, body: unknown = {}, baseUrl = ""): Promise<T> {
  const { data } = await sb.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Not signed in");
  const res = await fetch(`${baseUrl || plaidBase}/api/plaid/${route}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
  return json as T;
}

/** A Plaid Link token. Pass connectionId to fix a connection that needs the person to sign in again. */
export function createLinkToken(sb: OurlyClient, connectionId?: string) {
  return plaidRequest<{ link_token: string }>(sb, "link-token", { connection_id: connectionId });
}

export function exchangePublicToken(
  sb: OurlyClient,
  publicToken: string,
  institution: { id?: string | null; name?: string | null } | null,
) {
  return plaidRequest<{ connection_id: string }>(sb, "exchange", { public_token: publicToken, institution });
}

/** Pull fresh balances for every connection (or one). */
export function refreshBalances(sb: OurlyClient, connectionId?: string) {
  return plaidRequest<{ refreshed: number }>(sb, "refresh", { connection_id: connectionId });
}

/** Disconnect a bank in Plaid and delete it and its accounts from Ourly. */
export function removeConnection(sb: OurlyClient, connectionId: string) {
  return plaidRequest<{ ok: true }>(sb, "remove", { connection_id: connectionId });
}

export function useBankData() {
  const sb = useClient();
  return useQuery({ queryKey: budgetKeys.accounts, queryFn: () => fetchBankData(sb) });
}

export function useTransactions(range: DayRange) {
  const sb = useClient();
  return useQuery({ queryKey: budgetKeys.transactions(range), queryFn: () => fetchTransactions(sb, range) });
}

export function useSnapshots(since: string) {
  const sb = useClient();
  return useQuery({ queryKey: budgetKeys.snapshots(since), queryFn: () => fetchSnapshots(sb, since) });
}

export function useBudgets() {
  const sb = useClient();
  return useQuery({ queryKey: budgetKeys.budgets, queryFn: () => fetchBudgets(sb) });
}

/** A mutation that refreshes budget data when it settles. */
export function useBudgetMutation<V, R = unknown>(fn: (sb: OurlyClient, v: V) => Promise<R>) {
  const sb = useClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: V) => fn(sb, v),
    onSettled: () => qc.invalidateQueries({ queryKey: budgetKeys.all }),
  });
}
