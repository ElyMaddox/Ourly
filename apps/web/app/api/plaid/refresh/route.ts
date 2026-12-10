import { adminClient, ownedConnection, PlaidError, readJson, requirePlaidEnabled, requireUser, route } from "@/lib/server/plaid";
import { syncConnection } from "@/lib/server/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Pull fresh balances and new transactions for one connection, or all of the caller's. A bank that fails doesn't stop the rest. */
export const POST = route(async (req) => {
  const user = await requireUser(req);
  await requirePlaidEnabled(user.id);
  const { connection_id } = await readJson<{ connection_id: string }>(req);
  const ids = connection_id
    ? [connection_id]
    : ((await adminClient().from("bank_connections").select("id").eq("user_id", user.id)).data ?? []).map((c) => c.id);
  let refreshed = 0;
  const failed: { connection_id: string; code: string }[] = [];
  for (const id of ids) {
    const { conn, accessToken } = await ownedConnection(user.id, id);
    try {
      await syncConnection(conn, accessToken);
      refreshed++;
    } catch (e) {
      if (!(e instanceof PlaidError)) throw e;
      failed.push({ connection_id: id, code: e.code });
    }
  }
  return { refreshed, failed };
});
