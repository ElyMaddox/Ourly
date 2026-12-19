import { adminClient, ownedConnection, PlaidError, readJson, requirePlaidEnabled, requireUser, route } from "@/lib/server/plaid";
import { syncConnection } from "@/lib/server/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Pull fresh balances (live from the bank when Plaid allows it) and new
 * transactions for one connection, or all of the caller's. A bank that fails
 * doesn't stop the rest; failures come back so the page can say which.
 */
export const POST = route(async (req) => {
  const user = await requireUser(req);
  await requirePlaidEnabled(user.id);
  const { connection_id } = await readJson<{ connection_id: string }>(req);
  const ids = connection_id
    ? [connection_id]
    : ((await adminClient().from("bank_connections").select("id").eq("user_id", user.id)).data ?? []).map((c) => c.id);
  let refreshed = 0;
  let cached = 0;
  const failed: { connection_id: string; code: string; message: string }[] = [];
  for (const id of ids) {
    const { conn, accessToken } = await ownedConnection(user.id, id);
    try {
      const { live } = await syncConnection(conn, accessToken, { live: true });
      refreshed++;
      if (!live) cached++;
    } catch (e) {
      if (!(e instanceof PlaidError)) throw e;
      failed.push({ connection_id: id, code: e.code, message: e.message });
    }
  }
  // One bank asked for by name: its failure is the answer.
  const [first] = failed;
  if (connection_id && first) throw new PlaidError(first.code, "ITEM_ERROR", first.message);
  return { refreshed, cached, failed };
});
