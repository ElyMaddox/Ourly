import { NextResponse } from "next/server";
import { syncEverything } from "@/lib/server/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Daily refresh of every bank (vercel.json schedules it). Backs up webhooks and
 * records each day's balances for the net worth trend. Vercel sends
 * "Authorization: Bearer $CRON_SECRET" when CRON_SECRET is set.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await syncEverything());
}
