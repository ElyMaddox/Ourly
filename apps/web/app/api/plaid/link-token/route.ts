import { ownedConnection, plaid, readJson, requirePlaidEnabled, requireUser, route } from "@/lib/server/plaid";

export const dynamic = "force-dynamic";

/**
 * A Plaid Link token. With connection_id, Link opens in update mode so the
 * person can sign in to that bank again; otherwise it links a new bank.
 */
export const POST = route(async (req) => {
  const user = await requireUser(req);
  await requirePlaidEnabled(user.id);
  const { connection_id } = await readJson<{ connection_id: string }>(req);
  const origin = new URL(req.url).origin;
  const body: Record<string, unknown> = {
    client_name: "Ourly",
    user: { client_user_id: user.id },
    country_codes: ["US"],
    language: "en",
  };
  if (origin.startsWith("https://")) body.webhook = `${origin}/api/plaid/webhook`;
  if (connection_id) {
    body.access_token = (await ownedConnection(user.id, connection_id)).accessToken;
  } else {
    body.products = ["transactions"];
    body.transactions = { days_requested: 730 };
  }
  const res = await plaid<{ link_token: string }>("/link/token/create", body);
  return { link_token: res.link_token };
});
