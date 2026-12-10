/**
 * Reminders (per person, per item) and the browser push subscriptions they're
 * delivered to. The website's /api/reminders/send does the sending.
 */
import type { Reminder } from "@ourly/core";
import type { OurlyClient } from "./api";

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

/** The signed-in person's reminders on one item, as minutes before, smallest first. */
export async function fetchMyItemReminders(sb: OurlyClient, itemId: string): Promise<number[]> {
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) return [];
  const rows = check(
    await sb.from("reminders").select("minutes_before").eq("item_id", itemId).eq("user_id", auth.user.id),
  ) as Pick<Reminder, "minutes_before">[];
  return rows.map((r) => r.minutes_before).sort((a, b) => a - b);
}

/** Replace the signed-in person's reminders on an item. Other people's stay as they are. */
export async function setMyItemReminders(sb: OurlyClient, itemId: string, minutes: number[]): Promise<void> {
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) throw new Error("Not signed in");
  const keep = [...new Set(minutes.map((m) => Math.round(m)))].filter((m) => m >= 0 && m <= 40320);
  let del = sb.from("reminders").delete().eq("item_id", itemId).eq("user_id", auth.user.id);
  if (keep.length) del = del.not("minutes_before", "in", `(${keep.join(",")})`);
  check(await del);
  if (keep.length) {
    check(
      await sb.from("reminders").upsert(
        keep.map((minutes_before) => ({ item_id: itemId, user_id: auth.user!.id, minutes_before })),
        { onConflict: "item_id,user_id,minutes_before", ignoreDuplicates: true },
      ),
    );
  }
}

/** Copy the signed-in person's reminders from one item to another (series splits). */
export async function copyMyReminders(sb: OurlyClient, fromItemId: string, toItemId: string): Promise<void> {
  // Always replace, so the new item matches exactly (including "no reminders"
  // over the automatic default the database gives new items).
  await setMyItemReminders(sb, toItemId, await fetchMyItemReminders(sb, fromItemId));
}

export interface PushSubscriptionJson {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/** Save this browser's push subscription for the signed-in person. */
export async function savePushSubscription(sb: OurlyClient, sub: PushSubscriptionJson, userAgent?: string): Promise<void> {
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) throw new Error("Not signed in");
  // Endpoints are unique; a browser that was used by someone else is reassigned
  // by removing the old row first (RLS only lets us see our own, so try both).
  await sb.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
  check(
    await sb.from("push_subscriptions").insert({
      user_id: auth.user.id,
      endpoint: sub.endpoint,
      p256dh: sub.keys.p256dh,
      auth: sub.keys.auth,
      user_agent: userAgent?.slice(0, 500) ?? null,
    }),
  );
}

export async function removePushSubscription(sb: OurlyClient, endpoint: string): Promise<void> {
  check(await sb.from("push_subscriptions").delete().eq("endpoint", endpoint));
}

/** How many devices the signed-in person gets reminders on. */
export async function countMyPushDevices(sb: OurlyClient): Promise<number> {
  const res = await sb.from("push_subscriptions").select("id", { count: "exact", head: true });
  if (res.error) throw new Error(res.error.message);
  return res.count ?? 0;
}
