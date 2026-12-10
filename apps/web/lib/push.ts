"use client";
/**
 * Browser side of push reminders: the service worker, permission, and this
 * device's subscription. iPhones only allow web push for sites added to the
 * Home Screen (iOS 16.4+) and opened from that icon.
 */
import { removePushSubscription, savePushSubscription, type OurlyClient } from "@ourly/data";

export type PushSupport = "ok" | "needs-install" | "unsupported";

export function isIos(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

export function pushSupport(): PushSupport {
  if (typeof window === "undefined") return "unsupported";
  const has = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (isIos() && !isStandalone()) return "needs-install";
  return has ? "ok" : "unsupported";
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  try {
    await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    return await navigator.serviceWorker.ready;
  } catch (e) {
    console.warn("Service worker", e);
    return null;
  }
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (pushSupport() !== "ok") return null;
  const reg = await navigator.serviceWorker.getRegistration("/");
  return (await reg?.pushManager.getSubscription()) ?? null;
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** Ask for permission (must run from a tap), subscribe this device, and save it. */
export async function enablePush(sb: OurlyClient): Promise<void> {
  if (pushSupport() !== "ok") throw new Error("This browser can't show notifications.");
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error(permission === "denied"
      ? "Notifications are blocked for Ourly. Turn them on in your device's settings, then try again."
      : "Notifications weren't allowed.");
  }
  const res = await fetch("/api/push/key");
  const { key } = (await res.json().catch(() => ({}))) as { key?: string | null };
  if (!key) throw new Error("Reminders aren't set up on the server yet (VAPID keys missing).");
  const reg = await registerServiceWorker();
  if (!reg) throw new Error("Couldn't start the background worker for notifications.");
  let sub = await reg.pushManager.getSubscription();
  // A subscription made with an old key can't receive pushes signed with the new one.
  const existingKey = sub?.options.applicationServerKey;
  if (sub && existingKey && btoa(String.fromCharCode(...new Uint8Array(existingKey))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") !== key) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
  const json = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) throw new Error("The browser returned an incomplete subscription.");
  await savePushSubscription(sb, { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } }, navigator.userAgent);
}

/** Stop reminders on this device. */
export async function disablePush(sb: OurlyClient): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  await removePushSubscription(sb, sub.endpoint).catch(() => {});
  await sub.unsubscribe().catch(() => false);
}

/** Send a test notification to all of the signed-in person's devices. */
export async function sendTestPush(sb: OurlyClient): Promise<{ sent: number; failed: number }> {
  const { data } = await sb.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Not signed in");
  const res = await fetch("/api/push/test", { method: "POST", headers: { authorization: `Bearer ${token}` } });
  const json = (await res.json().catch(() => ({}))) as { error?: string; sent?: number; failed?: number };
  if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
  return { sent: json.sent ?? 0, failed: json.failed ?? 0 };
}
