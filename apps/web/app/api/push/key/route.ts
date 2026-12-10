import { NextResponse } from "next/server";
import { vapidPublicKey } from "@/lib/server/push";

export const dynamic = "force-dynamic";

/** The public key browsers need to subscribe to push. null when the server isn't set up yet. */
export function GET() {
  return NextResponse.json({ key: vapidPublicKey() });
}
