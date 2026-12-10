import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Plaid webhooks. Linking sets this URL now so banks don't need relinking
 * later; transaction syncing (with signature checks) arrives with the
 * Spending step. Until then every event is acknowledged and ignored.
 */
export async function POST() {
  return NextResponse.json({ received: true });
}
