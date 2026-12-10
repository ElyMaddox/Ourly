"use client";
/** Settings card: turn reminders on for this device, see install steps on iPhone, send a test. */
import { countMyPushDevices, useClient } from "@ourly/data";
import { useEffect, useState } from "react";
import { currentSubscription, disablePush, enablePush, isIos, pushSupport, sendTestPush, type PushSupport } from "@/lib/push";

export function NotificationSettings() {
  const sb = useClient();
  const [support, setSupport] = useState<PushSupport | null>(null);
  const [on, setOn] = useState(false);
  const [devices, setDevices] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function refresh() {
    setSupport(pushSupport());
    const sub = await currentSubscription().catch(() => null);
    setOn(!!sub && typeof Notification !== "undefined" && Notification.permission === "granted");
    setDevices(await countMyPushDevices(sb).catch(() => null));
  }
  useEffect(() => { void refresh(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function act(fn: () => Promise<string | void>) {
    setBusy(true);
    setMsg(null);
    try {
      const text = await fn();
      if (text) setMsg({ ok: true, text });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
      await refresh();
    }
  }

  return (
    <section className="card space-y-3 p-4">
      <h2 className="font-semibold">Reminders</h2>
      <p className="text-sm text-ink-muted">
        Get a notification before events and when to-dos are due. Pick when in each item&apos;s editor under &quot;Remind me&quot;.
        Reminders are yours alone; your family sets their own.
      </p>
      {support === "needs-install" && (
        <div className="rounded-md bg-accent-soft p-3 text-sm">
          <p className="font-medium">On iPhone, add Ourly to your Home Screen first:</p>
          <ol className="mt-1 list-decimal space-y-0.5 pl-5">
            <li>In Safari, tap the Share button.</li>
            <li>Tap &quot;Add to Home Screen&quot;, then &quot;Add&quot;.</li>
            <li>Open Ourly from the new icon and come back to Settings to turn reminders on.</li>
          </ol>
          <p className="mt-1 text-xs text-ink-muted">Needs iOS 16.4 or later.</p>
        </div>
      )}
      {support === "unsupported" && (
        <p className="text-sm text-ink-muted">This browser can&apos;t show notifications.{isIos() ? " Update to iOS 16.4 or later." : ""}</p>
      )}
      {support === "ok" && (
        <div className="flex flex-wrap items-center gap-2">
          {on ? (
            <>
              <span className="text-sm text-green-700">On for this device</span>
              <button className="btn" disabled={busy} onClick={() => void act(async () => {
                const r = await sendTestPush(sb);
                return r.sent ? `Sent a test to ${r.sent} device${r.sent === 1 ? "" : "s"}.` : "No device took the test. Try turning reminders off and on.";
              })}>Send a test</button>
              <button className="btn-ghost text-ink-muted" disabled={busy} onClick={() => void act(() => disablePush(sb))}>Turn off here</button>
            </>
          ) : (
            <button className="btn-primary" disabled={busy} onClick={() => void act(async () => {
              await enablePush(sb);
              return "Reminders are on for this device.";
            })}>Turn on reminders for this device</button>
          )}
        </div>
      )}
      {devices !== null && devices > 0 && (
        <p className="text-xs text-ink-muted">Reminders go to {devices} device{devices === 1 ? "" : "s"} signed in as you.</p>
      )}
      {msg && <p role="status" className={`rounded-md p-2 text-sm ${msg.ok ? "bg-green-50 text-green-800" : "bg-red-50 text-red-700"}`}>{msg.text}</p>}
    </section>
  );
}
