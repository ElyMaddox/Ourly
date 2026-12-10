import { createHash, timingSafeEqual } from "node:crypto";
import { decodeProtectedHeader, importJWK, jwtVerify, type JWK } from "jose";
import { NextResponse } from "next/server";
import { connectionStatusFor } from "@ourly/core";
import { adminClient, plaid } from "@/lib/server/plaid";
import { syncTransactions } from "@/lib/server/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const keys = new Map<string, JWK>();

/** Plaid signs each webhook with a JWT (ES256) that carries the body's SHA-256. */
async function verify(req: Request, body: string): Promise<boolean> {
  const token = req.headers.get("plaid-verification");
  if (!token) return false;
  try {
    const header = decodeProtectedHeader(token);
    if (header.alg !== "ES256" || !header.kid) return false;
    let jwk = keys.get(header.kid);
    if (!jwk) {
      jwk = (await plaid<{ key: JWK }>("/webhook_verification_key/get", { key_id: header.kid })).key;
      keys.set(header.kid, jwk);
    }
    const { payload } = await jwtVerify(token, await importJWK(jwk, "ES256"), { maxTokenAge: "5 min" });
    const claimed = Buffer.from(String(payload.request_body_sha256 ?? ""), "hex");
    const actual = createHash("sha256").update(body).digest();
    return claimed.length === actual.length && timingSafeEqual(claimed, actual);
  } catch {
    return false;
  }
}

/** Plaid webhooks: new transactions, and banks that need the person to sign in again. */
export async function POST(req: Request) {
  const body = await req.text();
  if (!(await verify(req, body))) return NextResponse.json({ error: "Bad signature" }, { status: 401 });
  const event = JSON.parse(body) as {
    webhook_type: string;
    webhook_code: string;
    item_id: string;
    error?: { error_code?: string } | null;
  };

  const sb = adminClient();
  const { data: conn } = await sb.from("bank_connections").select("id, user_id").eq("plaid_item_id", event.item_id).maybeSingle();
  if (!conn) return NextResponse.json({ ok: true, ignored: "unknown item" });

  try {
    if (event.webhook_type === "TRANSACTIONS" && event.webhook_code === "SYNC_UPDATES_AVAILABLE") {
      const { data: tok } = await sb.from("plaid_tokens").select("access_token").eq("connection_id", conn.id).single();
      if (tok) await syncTransactions(conn, tok.access_token);
    } else if (event.webhook_type === "ITEM") {
      const code =
        event.webhook_code === "ERROR" ? event.error?.error_code ?? "ITEM_ERROR"
        : event.webhook_code === "PENDING_EXPIRATION" || event.webhook_code === "PENDING_DISCONNECT" ? event.webhook_code
        : event.webhook_code === "LOGIN_REPAIRED" ? null
        : undefined;
      if (code !== undefined) {
        await sb.from("bank_connections").update({ status: connectionStatusFor(code), error_code: code }).eq("id", conn.id);
      }
    }
  } catch (e) {
    console.error("webhook handling failed", event.webhook_type, event.webhook_code, e instanceof Error ? e.message : e);
    // 500 makes Plaid retry later.
    return NextResponse.json({ error: "Sync failed" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
