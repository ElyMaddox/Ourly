/**
 * Server-only helpers for the /api/plaid routes: Plaid's REST API, a Supabase
 * client with the service role (bypasses RLS, so every query here must filter
 * by the caller's user id), and the caller check.
 *
 * Env (set in Vercel, never NEXT_PUBLIC_): PLAID_CLIENT_ID, PLAID_SECRET,
 * PLAID_ENV (sandbox | production), SUPABASE_SERVICE_ROLE_KEY.
 */
import { createClient } from "@supabase/supabase-js";
import { connectionStatusFor, dateKey, needsMfaCode, plaidAccountToRow, type PlaidAccountLike } from "@ourly/core";
import type { Database, OurlyClient } from "@ourly/data";
import { NextResponse } from "next/server";

if (typeof window !== "undefined") throw new Error("lib/server/plaid.ts must not be imported in the browser");

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export class PlaidError extends Error {
  constructor(public code: string, public type: string, message: string) {
    super(message);
  }
}

function env(name: string): string {
  // Trim: a value pasted into Vercel with a stray space or newline makes Plaid reject the keys.
  const v = process.env[name]?.trim();
  if (!v) throw new HttpError(500, `The server is missing ${name}. Add it in Vercel's environment variables.`);
  return v;
}

function plaidBase(): string {
  const e = (process.env.PLAID_ENV ?? "sandbox").trim().toLowerCase();
  if (e !== "sandbox" && e !== "production") throw new HttpError(500, "PLAID_ENV must be sandbox or production");
  return `https://${e}.plaid.com`;
}

/** POST to Plaid. Throws PlaidError with Plaid's error_code on failure. */
export async function plaid<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${plaidBase()}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_id: env("PLAID_CLIENT_ID"), secret: env("PLAID_SECRET"), ...body }),
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error("Plaid", path, res.status, JSON.stringify(json));
    const j = json as { error_code?: string; error_type?: string; error_message?: string; display_message?: string };
    const code = j.error_code ?? "UNKNOWN";
    const message = code === "INVALID_API_KEYS"
      ? `Plaid rejected the keys (${plaidBase().includes("production") ? "production" : "sandbox"}, client ID ending ${env("PLAID_CLIENT_ID").slice(-4)}): ${j.error_message ?? "invalid client_id or secret"}`
      : j.display_message ?? j.error_message ?? `Plaid request failed (${res.status})`;
    throw new PlaidError(code, j.error_type ?? "API_ERROR", message);
  }
  return json as T;
}

let admin: OurlyClient | null = null;
export function adminClient(): OurlyClient {
  if (!admin) {
    admin = createClient<Database>(env("NEXT_PUBLIC_SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return admin;
}

/** The signed-in caller, from the Authorization: Bearer <Supabase access token> header. */
export async function requireUser(req: Request): Promise<{ id: string }> {
  const token = /^Bearer (.+)$/.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!token) throw new HttpError(401, "Not signed in");
  const { data, error } = await adminClient().auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, "Not signed in");
  // The service role skips the database's two-step check, so make it here.
  if (needsMfaCode(token, data.user.factors)) throw new HttpError(403, "Enter your two-step sign-in code first");
  return { id: data.user.id };
}

/** Linking banks is limited to people with profiles.plaid_enabled (set by an admin). */
export async function requirePlaidEnabled(userId: string): Promise<void> {
  const { data, error } = await adminClient().from("profiles").select("plaid_enabled").eq("id", userId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data?.plaid_enabled) throw new HttpError(403, "Bank linking isn't turned on for your account");
}

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

/**
 * A connection's Plaid access token, decrypted from Supabase Vault, or null if
 * it has none. Tokens never sit in a table in plain text.
 */
export async function plaidToken(connectionId: string): Promise<string | null> {
  const { data, error } = await adminClient().rpc("plaid_token", { conn: connectionId });
  if (error) throw new Error(error.message);
  return data ?? null;
}

/** Save (or replace) a connection's access token in Supabase Vault. */
export async function savePlaidToken(connectionId: string, token: string): Promise<void> {
  const { error } = await adminClient().rpc("save_plaid_token", { conn: connectionId, token });
  if (error) throw new Error(error.message);
}

/** A connection the caller owns, with its access token. */
export async function ownedConnection(userId: string, connectionId: string) {
  const sb = adminClient();
  const c = await sb.from("bank_connections").select("*").eq("id", connectionId).eq("user_id", userId).maybeSingle();
  if (c.error) throw new Error(c.error.message);
  if (!c.data) throw new HttpError(404, "That bank connection was not found");
  const accessToken = await plaidToken(c.data.id);
  if (!accessToken) throw new Error("Missing access token");
  return { conn: c.data, accessToken };
}

export async function ownerTimeZone(userId: string): Promise<string> {
  const { data } = await adminClient().from("profiles").select("time_zone").eq("id", userId).maybeSingle();
  return data?.time_zone || "America/New_York";
}

/**
 * Balances for one connection. /accounts/get is Plaid's cached copy (updated
 * about once a day), so a refresh the person asked for asks the bank live with
 * /accounts/balance/get. If the live call fails for a reason other than a
 * broken login (Balance not enabled, the bank doesn't support it, a timeout),
 * fall back to the cached copy so the refresh still saves what Plaid has.
 */
async function fetchAccounts(accessToken: string, live: boolean): Promise<{ accounts: PlaidAccountLike[]; live: boolean }> {
  if (live) {
    try {
      const res = await plaid<{ accounts: PlaidAccountLike[] }>("/accounts/balance/get", { access_token: accessToken });
      return { accounts: res.accounts, live: true };
    } catch (e) {
      if (!(e instanceof PlaidError) || connectionStatusFor(e.code) === "needs_login") throw e;
      console.error("Live balance failed, using cached balances", e.code);
    }
  }
  const res = await plaid<{ accounts: PlaidAccountLike[] }>("/accounts/get", { access_token: accessToken });
  return { accounts: res.accounts, live: false };
}

/**
 * Fetch accounts and balances for one connection from Plaid and save them.
 * live: ask the bank for up-to-the-minute balances (a paid Plaid call), for refreshes the person starts.
 * Returns whether the balances came live from the bank.
 */
export async function syncAccounts(conn: { id: string; user_id: string }, accessToken: string, opts: { live?: boolean } = {}): Promise<boolean> {
  const sb = adminClient();
  try {
    const res = await fetchAccounts(accessToken, !!opts.live);
    const now = new Date();
    const rows = res.accounts.map((a) => plaidAccountToRow(a, { connection_id: conn.id, user_id: conn.user_id }, now));
    if (rows.length) {
      const saved = check(await sb.from("bank_accounts").upsert(rows, { onConflict: "plaid_account_id" }).select("id, current_cents"));
      // Today's balance for the net worth trend, dated in the owner's time zone.
      const day = dateKey(now, await ownerTimeZone(conn.user_id));
      check(await sb.from("balance_snapshots").upsert(
        saved.map((a) => ({ account_id: a.id, day, current_cents: a.current_cents })),
        { onConflict: "account_id,day" },
      ));
    }
    // Accounts the person un-shared with Ourly at the bank disappear here.
    const keep = rows.map((r) => r.plaid_account_id);
    let del = sb.from("bank_accounts").delete().eq("connection_id", conn.id);
    if (keep.length) del = del.not("plaid_account_id", "in", `(${keep.map((k) => `"${k}"`).join(",")})`);
    check(await del);
    check(await sb.from("bank_connections")
      .update({ status: "ok", error_code: null, last_synced_at: now.toISOString() })
      .eq("id", conn.id));
    return res.live;
  } catch (e) {
    if (e instanceof PlaidError) {
      check(await sb.from("bank_connections")
        .update({ status: connectionStatusFor(e.code), error_code: e.code })
        .eq("id", conn.id));
    }
    throw e;
  }
}

/** Wraps a route handler: JSON errors with the right status. */
export function route(handler: (req: Request) => Promise<unknown>) {
  return async (req: Request) => {
    try {
      return NextResponse.json(await handler(req));
    } catch (e) {
      if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
      if (e instanceof PlaidError) {
        console.error("Plaid error", e.code, e.message);
        return NextResponse.json({ error: e.message, code: e.code }, { status: 502 });
      }
      console.error(e);
      return NextResponse.json({ error: "Something went wrong on the server" }, { status: 500 });
    }
  };
}

export async function readJson<T>(req: Request): Promise<Partial<T>> {
  return ((await req.json().catch(() => ({}))) ?? {}) as Partial<T>;
}
