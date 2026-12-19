/**
 * Transaction sync with Plaid's /transactions/sync. Keeps people's own edits
 * (category picked by hand, note, hidden) across Plaid updates, and carries
 * them over when a pending transaction posts.
 */
import { categoryKeyForPlaid, merchantKey, toCents } from "@ourly/core";
import { adminClient, plaid, PlaidError, plaidToken, syncAccounts } from "./plaid";

interface PlaidTransaction {
  transaction_id: string;
  account_id: string;
  amount: number;
  iso_currency_code: string | null;
  unofficial_currency_code: string | null;
  date: string;
  authorized_date: string | null;
  name: string;
  merchant_name: string | null;
  logo_url: string | null;
  pending: boolean;
  pending_transaction_id: string | null;
  personal_finance_category?: { primary: string; detailed: string } | null;
}

interface SyncPage {
  added: PlaidTransaction[];
  modified: PlaidTransaction[];
  removed: { transaction_id: string }[];
  next_cursor: string;
  has_more: boolean;
}

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

const chunks = <T>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

/** Pull every page Plaid has since the saved cursor. Restarts if the data changes mid-pagination. */
async function pullAll(accessToken: string, start: string | null): Promise<SyncPage> {
  for (let attempt = 0; ; attempt++) {
    const all: SyncPage = { added: [], modified: [], removed: [], next_cursor: start ?? "", has_more: false };
    let cursor = start;
    try {
      for (;;) {
        const page = await plaid<SyncPage>("/transactions/sync", {
          access_token: accessToken,
          count: 500,
          ...(cursor ? { cursor } : {}),
        });
        all.added.push(...page.added);
        all.modified.push(...page.modified);
        all.removed.push(...page.removed);
        all.next_cursor = page.next_cursor;
        cursor = page.next_cursor;
        if (!page.has_more) return all;
      }
    } catch (e) {
      if (e instanceof PlaidError && e.code === "TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION" && attempt < 3) continue;
      throw e;
    }
  }
}

/** Sync one connection's transactions. Returns how many rows changed. */
export async function syncTransactions(conn: { id: string; user_id: string }, accessToken: string): Promise<number> {
  const sb = adminClient();
  const tok = await sb.from("plaid_tokens").select("transactions_cursor").eq("connection_id", conn.id).single();
  if (tok.error) throw new Error(tok.error.message);
  const start = tok.data.transactions_cursor;
  const res = await pullAll(accessToken, start);
  const changed = res.added.length + res.modified.length + res.removed.length;

  if (res.added.length || res.modified.length) {
    const accounts = check(await sb.from("bank_accounts").select("id, plaid_account_id").eq("connection_id", conn.id));
    const accountId = new Map(accounts.map((a) => [a.plaid_account_id, a.id]));
    const builtins = check(await sb.from("budget_categories").select("id, key").not("key", "is", null));
    const byKey = new Map(builtins.map((c) => [c.key!, c.id]));
    const rules = check(await sb.from("category_rules").select("merchant, category_id").eq("user_id", conn.user_id));
    const ruleFor = new Map(rules.map((r) => [r.merchant, r.category_id]));

    const incoming = [...res.added, ...res.modified].filter((t) => accountId.has(t.account_id));
    // Existing rows (and the pending versions of newly posted ones) whose edits must be kept.
    const lookupIds = [...new Set(incoming.flatMap((t) => [t.transaction_id, t.pending_transaction_id ?? []].flat()))];
    const kept = new Map<string, { category_id: string | null; category_by_user: boolean; hidden: boolean; note: string | null }>();
    for (const ids of chunks(lookupIds, 200)) {
      const rows = check(await sb.from("transactions")
        .select("plaid_transaction_id, category_id, category_by_user, hidden, note")
        .in("plaid_transaction_id", ids));
      for (const r of rows) kept.set(r.plaid_transaction_id, r);
    }

    const rows = incoming.map((t) => {
      const prev = kept.get(t.transaction_id) ?? (t.pending_transaction_id ? kept.get(t.pending_transaction_id) : undefined);
      const pfc = t.personal_finance_category;
      const auto = ruleFor.get(merchantKey({ merchant_name: t.merchant_name, name: t.name }))
        ?? byKey.get(categoryKeyForPlaid(pfc?.primary, pfc?.detailed))
        ?? null;
      return {
        account_id: accountId.get(t.account_id)!,
        user_id: conn.user_id,
        plaid_transaction_id: t.transaction_id,
        pending_transaction_id: t.pending_transaction_id,
        date: t.date,
        authorized_date: t.authorized_date,
        amount_cents: toCents(t.amount) ?? 0,
        currency: t.iso_currency_code ?? t.unofficial_currency_code ?? "USD",
        name: t.name ?? "",
        merchant_name: t.merchant_name,
        logo_url: t.logo_url,
        pfc_primary: pfc?.primary ?? null,
        pfc_detailed: pfc?.detailed ?? null,
        pending: t.pending,
        category_id: prev?.category_by_user ? prev.category_id : auto,
        category_by_user: prev?.category_by_user ?? false,
        hidden: prev?.hidden ?? false,
        note: prev?.note ?? null,
      };
    });
    for (const part of chunks(rows, 500)) {
      check(await sb.from("transactions").upsert(part, { onConflict: "plaid_transaction_id" }));
    }
  }

  for (const ids of chunks(res.removed.map((r) => r.transaction_id), 200)) {
    check(await sb.from("transactions").delete().in("plaid_transaction_id", ids));
  }

  // Before the first history is ready Plaid returns nothing; keep asking from the start until it does.
  if (changed || start) {
    check(await sb.from("plaid_tokens")
      .update({ transactions_cursor: res.next_cursor, updated_at: new Date().toISOString() })
      .eq("connection_id", conn.id));
  }
  return changed;
}

/** Balances, then transactions. Plaid errors mark the connection and are rethrown. live: see syncAccounts. */
export async function syncConnection(
  conn: { id: string; user_id: string },
  accessToken: string,
  opts: { live?: boolean } = {},
): Promise<{ changed: number; live: boolean }> {
  const live = await syncAccounts(conn, accessToken, opts);
  return { changed: await syncTransactions(conn, accessToken), live };
}

/** Every connection in Ourly (cron). A failing bank doesn't stop the others. */
export async function syncEverything(): Promise<{ ok: number; failed: number }> {
  const sb = adminClient();
  const conns = check(await sb.from("bank_connections").select("id, user_id"));
  let ok = 0, failed = 0;
  for (const c of conns) {
    let token: string | null;
    try {
      token = await plaidToken(c.id);
    } catch (e) {
      console.error("token read failed", c.id, e instanceof Error ? e.message : e);
      failed++;
      continue;
    }
    if (!token) continue;
    try {
      await syncConnection(c, token);
      ok++;
    } catch (e) {
      console.error("sync failed", c.id, e instanceof Error ? e.message : e);
      failed++;
    }
  }
  return { ok, failed };
}
