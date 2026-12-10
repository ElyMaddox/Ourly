import { adminClient, HttpError, ownedConnection, plaid, PlaidError, readJson, requireUser, route } from "@/lib/server/plaid";

export const dynamic = "force-dynamic";

/** Disconnect a bank at Plaid and delete it, its token and its accounts from Ourly. */
export const POST = route(async (req) => {
  const user = await requireUser(req);
  const { connection_id } = await readJson<{ connection_id: string }>(req);
  if (!connection_id) throw new HttpError(400, "connection_id is required");
  const { conn, accessToken } = await ownedConnection(user.id, connection_id);
  try {
    await plaid("/item/remove", { access_token: accessToken });
  } catch (e) {
    // Already gone at Plaid: still remove it here.
    if (!(e instanceof PlaidError) || e.code !== "ITEM_NOT_FOUND") throw e;
  }
  const { error } = await adminClient().from("bank_connections").delete().eq("id", conn.id);
  if (error) throw new Error(error.message);
  return { ok: true };
});
