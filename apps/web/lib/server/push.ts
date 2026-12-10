/**
 * Server-only: sends Web Push notifications and works out which reminders are due.
 *
 * Env (Vercel, never NEXT_PUBLIC_): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY,
 * VAPID_SUBJECT (optional, a mailto: or https: URL), REMINDERS_SECRET (must
 * match the "reminders_secret" Vault secret the Supabase cron job sends).
 */
import { dueReminders, reminderMessage, type ItemWithLinks, type OccurrenceOverride, type Item } from "@ourly/core";
import webpush from "web-push";
import { adminClient, HttpError } from "./plaid";

if (typeof window !== "undefined") throw new Error("lib/server/push.ts must not be imported in the browser");

/** How far back a run looks, so a missed or late cron minute still delivers. */
const CATCH_UP_MS = 15 * 60_000;

export function vapidPublicKey(): string | null {
  return process.env.VAPID_PUBLIC_KEY?.trim() || null;
}

let configured = false;
function configure() {
  if (configured) return;
  const pub = vapidPublicKey();
  const priv = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!pub || !priv) throw new HttpError(500, "The server is missing VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY. Add them in Vercel's environment variables.");
  webpush.setVapidDetails(process.env.VAPID_SUBJECT?.trim() || "https://ourly-jade.vercel.app", pub, priv);
  configured = true;
}

export interface PushPayload {
  title: string;
  body: string;
  /** Page to open when the notification is tapped. */
  url: string;
  /** Notifications with the same tag replace each other. */
  tag?: string;
}

type SubRow = { id: string; user_id: string; endpoint: string; p256dh: string; auth: string };

/** Send to every device of the given people. Dead subscriptions are removed. */
export async function sendToUsers(userIds: string[], payloadFor: (userId: string) => PushPayload): Promise<{ sent: number; failed: number }> {
  configure();
  const sb = adminClient();
  if (!userIds.length) return { sent: 0, failed: 0 };
  const { data, error } = await sb.from("push_subscriptions").select("id, user_id, endpoint, p256dh, auth").in("user_id", userIds);
  if (error) throw new Error(error.message);
  return sendToSubscriptions((data ?? []) as SubRow[], payloadFor);
}

async function sendToSubscriptions(subs: SubRow[], payloadFor: (userId: string) => PushPayload) {
  const sb = adminClient();
  let sent = 0;
  let failed = 0;
  const dead: string[] = [];
  const used: string[] = [];
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(payloadFor(s.user_id)),
        { TTL: 60 * 60, urgency: "high" },
      );
      sent++;
      used.push(s.id);
    } catch (e) {
      failed++;
      const status = (e as { statusCode?: number }).statusCode;
      // 404/410: the browser dropped this subscription (permission revoked, app removed).
      if (status === 404 || status === 410) dead.push(s.id);
      else console.error("Push failed", status, (e as Error).message);
    }
  }));
  if (dead.length) await sb.from("push_subscriptions").delete().in("id", dead);
  if (used.length) await sb.from("push_subscriptions").update({ last_used_at: new Date().toISOString() }).in("id", used);
  return { sent, failed };
}

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

/** Find reminders that have come due since the last few minutes and send each once. */
export async function sendDueReminders(now = new Date()) {
  configure();
  const sb = adminClient();
  const since = new Date(now.getTime() - CATCH_UP_MS);
  const reminders = check(await sb.rpc("active_reminders"));
  if (!reminders.length) return { due: 0, sent: 0, failed: 0 };

  const itemIds = [...new Set(reminders.map((r) => r.item_id))];
  const items = check(await sb.from("items").select("*").in("id", itemIds)) as Item[];
  const recurring = items.filter((i) => i.rrule).map((i) => i.id);
  const overrides = recurring.length
    ? (check(await sb.from("item_occurrences").select("*").in("item_id", recurring)) as OccurrenceOverride[])
    : [];
  const due = dueReminders({
    reminders,
    items: items.map((i): ItemWithLinks => ({ ...i, calendar_ids: [], assignee_ids: [] })),
    overrides,
    since,
    now,
  });
  if (!due.length) return { due: 0, sent: 0, failed: 0 };

  // Claim each delivery first, so overlapping runs never send twice.
  const claimed = check(
    await sb
      .from("reminder_deliveries")
      .upsert(
        due.map((d) => ({ reminder_id: d.reminder.id, occurrence_at: d.anchor.toISOString() })),
        { onConflict: "reminder_id,occurrence_at", ignoreDuplicates: true },
      )
      .select("reminder_id, occurrence_at"),
  );
  const claimedKeys = new Set(claimed.map((c) => `${c.reminder_id}:${new Date(c.occurrence_at).getTime()}`));
  const toSend = due.filter((d) => claimedKeys.has(`${d.reminder.id}:${d.anchor.getTime()}`));

  const userIds = [...new Set(toSend.map((d) => d.reminder.user_id))];
  const [subsRes, profilesRes] = await Promise.all([
    sb.from("push_subscriptions").select("id, user_id, endpoint, p256dh, auth").in("user_id", userIds.length ? userIds : ["00000000-0000-0000-0000-000000000000"]),
    sb.from("profiles").select("id, time_zone").in("id", userIds.length ? userIds : ["00000000-0000-0000-0000-000000000000"]),
  ]);
  const subs = check(subsRes) as SubRow[];
  const tzOf = new Map(check(profilesRes).map((p) => [p.id, p.time_zone || "America/New_York"]));

  let sent = 0;
  let failed = 0;
  for (const d of toSend) {
    const msg = reminderMessage(d.occurrence, tzOf.get(d.reminder.user_id) ?? "America/New_York", now);
    const item = d.occurrence.item;
    const payload: PushPayload = {
      title: msg.title,
      body: msg.body,
      url: item.is_task ? "/todos" : "/calendar",
      tag: `${item.id}:${d.anchor.getTime()}`,
    };
    const r = await sendToSubscriptions(subs.filter((s) => s.user_id === d.reminder.user_id), () => payload);
    sent += r.sent;
    failed += r.failed;
  }

  // Old delivery records are only needed while their window could repeat.
  await sb.from("reminder_deliveries").delete().lt("sent_at", new Date(now.getTime() - 60 * 864e5).toISOString());
  return { due: toSend.length, sent, failed };
}
