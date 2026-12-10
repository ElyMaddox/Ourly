import { NextResponse } from "next/server";
import { sendDueReminders } from "@/lib/server/push";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Sends reminders that have come due. A Supabase pg_cron job calls this every
 * minute with "Authorization: Bearer $REMINDERS_SECRET" (see
 * supabase/migrations/20261210190100_reminders_cron.sql). Safe to call more
 * often: each reminder is sent once per occurrence.
 */
async function handle(req: Request) {
  const secret = process.env.REMINDERS_SECRET?.trim();
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json(await sendDueReminders());
  } catch (e) {
    console.error("Reminders", e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
