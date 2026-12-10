/**
 * Budget data access: bank connections and accounts. Reads go straight to
 * Supabase (RLS keeps them to the signed-in person). Anything that talks to
 * Plaid goes through the app's server routes under /api/plaid, which hold the
 * Plaid secret and access tokens.
 */
import type { BankAccount, BankConnection } from "@ourly/core";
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
};

export interface BankData {
  connections: BankConnection[];
  accounts: BankAccount[];
}

export async function fetchBankData(sb: OurlyClient): Promise<BankData> {
  const [c, a] = await Promise.all([
    sb.from("bank_connections").select("*").order("institution_name"),
    sb.from("bank_accounts").select("*").order("name"),
  ]);
  const num = (v: unknown) => (v == null ? null : Number(v)); // bigint can arrive as a string
  return {
    connections: check(c) as BankConnection[],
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

/**
 * POST to one of the app's /api/plaid routes as the signed-in person.
 * `baseUrl` is empty on the web (same origin); the iPhone app passes the site URL.
 */
export async function plaidRequest<T>(sb: OurlyClient, route: string, body: unknown = {}, baseUrl = ""): Promise<T> {
  const { data } = await sb.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Not signed in");
  const res = await fetch(`${baseUrl}/api/plaid/${route}`, {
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

/** A mutation that refreshes budget data when it settles. */
export function useBudgetMutation<V, R = unknown>(fn: (sb: OurlyClient, v: V) => Promise<R>) {
  const sb = useClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: V) => fn(sb, v),
    onSettled: () => qc.invalidateQueries({ queryKey: budgetKeys.all }),
  });
}
