import { adminClient, HttpError, plaid, PlaidError, readJson, requirePlaidEnabled, requireUser, route, syncAccounts } from "@/lib/server/plaid";
import { syncTransactions } from "@/lib/server/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Finish linking a bank: swap Link's public token for an access token and load the accounts. */
export const POST = route(async (req) => {
  const user = await requireUser(req);
  await requirePlaidEnabled(user.id);
  const { public_token, institution } = await readJson<{
    public_token: string;
    institution: { id?: string | null; name?: string | null } | null;
  }>(req);
  if (!public_token) throw new HttpError(400, "public_token is required");

  const ex = await plaid<{ access_token: string; item_id: string }>("/item/public_token/exchange", { public_token });
  const sb = adminClient();
  const { data: conn, error } = await sb
    .from("bank_connections")
    .upsert(
      {
        user_id: user.id,
        plaid_item_id: ex.item_id,
        institution_id: institution?.id ?? null,
        institution_name: institution?.name?.slice(0, 120) || "Bank",
      },
      { onConflict: "plaid_item_id" },
    )
    .select()
    .single();
  if (error || !conn) throw new Error(error?.message ?? "Could not save the connection");
  const tok = await sb
    .from("plaid_tokens")
    .upsert({ connection_id: conn.id, access_token: ex.access_token, updated_at: new Date().toISOString() });
  if (tok.error) throw new Error(tok.error.message);

  await syncAccounts(conn, ex.access_token);
  try {
    // Usually empty right after linking; Plaid sends a webhook when history is ready.
    await syncTransactions(conn, ex.access_token);
  } catch (e) {
    if (!(e instanceof PlaidError)) throw e;
  }
  return { connection_id: conn.id };
});
