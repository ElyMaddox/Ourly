"use client";
import { createCustomType, deleteCustomType, keys, setTypeColor, updateMyProfile, useClient } from "@ourly/data";
import { typeSwatches } from "@ourly/theme";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { useAppData } from "@/lib/useAppData";
import { ThemePicker } from "@/components/ThemePicker";
import { NotificationSettings } from "@/components/NotificationSettings";
import { MfaSettings } from "@/components/MfaSettings";
import { TabSettings } from "@/components/TabSettings";
import { disablePush } from "@/lib/push";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function Swatches({ value, onPick }: { value: string; onPick: (c: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      {typeSwatches.map((c) => (
        <button key={c} type="button" onClick={() => onPick(c)} aria-label={c}
          className={`h-5 w-5 rounded-full ${value.toLowerCase() === c ? "ring-2 ring-ink ring-offset-1" : ""}`}
          style={{ background: c }} />
      ))}
      <input type="color" aria-label="Custom color" value={value} onChange={(e) => onPick(e.target.value)} className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent" />
    </div>
  );
}

function ChangePassword() {
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pw !== confirm) return setMsg({ ok: false, text: "Passwords don't match." });
    setBusy(true);
    const { error } = await getSupabase().auth.updateUser({ password: pw });
    setBusy(false);
    if (error) setMsg({ ok: false, text: error.message });
    else { setMsg({ ok: true, text: "Password updated." }); setPw(""); setConfirm(""); }
  }

  return (
    <section className="card space-y-3 p-4">
      <h2 className="font-semibold">Change password</h2>
      <form className="space-y-3" onSubmit={submit}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="new-pw">New password</label>
            <input id="new-pw" type="password" className="input" minLength={8} autoComplete="new-password"
              value={pw} onChange={(e) => setPw(e.target.value)} required />
          </div>
          <div>
            <label className="label" htmlFor="confirm-pw">Confirm</label>
            <input id="confirm-pw" type="password" className="input" minLength={8} autoComplete="new-password"
              value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
          </div>
        </div>
        {msg && <p className={`rounded-md p-2 text-sm ${msg.ok ? "bg-green-50 text-green-800" : "bg-red-50 text-red-700"}`}>{msg.text}</p>}
        <button className="btn-primary" disabled={busy}>Update password</button>
      </form>
    </section>
  );
}

export default function SettingsPage() {
  const app = useAppData();
  const sb = useClient();
  const qc = useQueryClient();
  const me = app.me;
  const [form, setForm] = useState({ display_name: "", avatar_color: "#6366f1", time_zone: "", week_start: 0, archive_after_days: 3 });
  const [saved, setSaved] = useState(false);
  const [newType, setNewType] = useState({ name: "", color: "#0891b2" });
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  useEffect(() => {
    if (me) setForm({ display_name: me.display_name, avatar_color: me.avatar_color, time_zone: me.time_zone, week_start: me.week_start, archive_after_days: me.archive_after_days });
  }, [me?.id, me?.display_name, me?.avatar_color, me?.time_zone, me?.week_start, me?.archive_after_days]);

  const zones = useMemo(() => {
    try {
      return Intl.supportedValuesOf("timeZone");
    } catch {
      return [form.time_zone];
    }
  }, [form.time_zone]);

  const refreshColors = () => qc.invalidateQueries({ queryKey: keys.colors(me?.id ?? "") });
  const refreshTypes = () => Promise.all([qc.invalidateQueries({ queryKey: keys.types }), refreshColors()]);

  const builtIn = app.types.filter((t) => t.owner_id === null);
  const mine = app.types.filter((t) => t.owner_id === me?.id);
  const others = app.types.filter((t) => t.owner_id && t.owner_id !== me?.id);

  async function guard(fn: () => Promise<unknown>) {
    setError(null);
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }

  if (!me) return <p className="p-4 text-sm text-ink-muted">Loading…</p>;

  return (
    <div className="mx-auto h-full max-w-2xl space-y-6 overflow-y-auto p-4">
      {error && <p role="alert" className="rounded-md bg-red-50 p-2 text-sm text-red-700">{error}</p>}
      <ThemePicker me={me} typeColors={builtIn.map((t) => app.colorFor(t.id).color)} />
      <section className="card space-y-3 p-4">
        <h2 className="font-semibold">Profile</h2>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void guard(async () => {
          await updateMyProfile(sb, me.id, form);
          await Promise.all([qc.invalidateQueries({ queryKey: keys.profile }), qc.invalidateQueries({ queryKey: keys.families })]);
          setSaved(true); setTimeout(() => setSaved(false), 2000);
        }); }}>
          <div>
            <label className="label" htmlFor="profile-name">Name</label>
            <input id="profile-name" className="input" value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} />
          </div>
          <div>
            <label className="label">Your color (shows on items assigned to you)</label>
            <Swatches value={form.avatar_color} onPick={(c) => setForm({ ...form, avatar_color: c })} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="label" htmlFor="profile-tz">Time zone</label>
              <select id="profile-tz" className="input" value={form.time_zone} onChange={(e) => setForm({ ...form, time_zone: e.target.value })}>
                {zones.map((z) => <option key={z}>{z}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="profile-week">Week starts on</label>
              <select id="profile-week" className="input" value={form.week_start} onChange={(e) => setForm({ ...form, week_start: Number(e.target.value) })}>
                {DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="profile-archive">Archive done to-dos after</label>
              <select id="profile-archive" className="input" value={form.archive_after_days} onChange={(e) => setForm({ ...form, archive_after_days: Number(e.target.value) })}>
                {[0, 1, 2, 3, 5, 7, 14, 30].map((n) => <option key={n} value={n}>{n === 0 ? "Right away" : `${n} day${n === 1 ? "" : "s"}`}</option>)}
              </select>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button className="btn-primary">Save</button>
            {saved && <span className="text-sm text-green-700">Saved</span>}
          </div>
        </form>
      </section>

      <TabSettings me={me} />

      <section className="card space-y-3 p-4">
        <h2 className="font-semibold">Event type colors</h2>
        <p className="text-sm text-ink-muted">These colors are yours alone. Your family sees their own colors.</p>
        <ul className="divide-y divide-line">
          {[...builtIn, ...mine].map((t) => {
            const { color } = app.colorFor(t.id);
            return (
              <li key={t.id} className="flex flex-wrap items-center gap-3 py-2">
                <span className="h-4 w-4 rounded" style={{ background: color }} />
                <span className="w-28 text-sm font-medium">{t.name}</span>
                <Swatches value={color} onPick={(c) => void guard(async () => { await setTypeColor(sb, me.id, t.id, c); await refreshColors(); })} />
                {t.owner_id === me.id && (
                  <button className="btn-ghost ml-auto text-xs text-red-600"
                    onClick={() => {
                      if (confirmDelete !== t.id) return setConfirmDelete(t.id);
                      setConfirmDelete(null);
                      void guard(async () => { await deleteCustomType(sb, t.id); await refreshTypes(); });
                    }}
                    onBlur={() => setConfirmDelete((c) => (c === t.id ? null : c))}>
                    {confirmDelete === t.id ? "Really delete?" : "Delete"}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        <form className="flex flex-wrap items-center gap-2 border-t border-line pt-3"
          onSubmit={(e) => { e.preventDefault(); if (newType.name.trim()) void guard(async () => { await createCustomType(sb, me.id, newType.name.trim(), newType.color); setNewType({ ...newType, name: "" }); await refreshTypes(); }); }}>
          <input className="input w-48" aria-label="New custom type" placeholder="New custom type" value={newType.name} onChange={(e) => setNewType({ ...newType, name: e.target.value })} />
          <Swatches value={newType.color} onPick={(c) => setNewType({ ...newType, color: c })} />
          <button className="btn">Add type</button>
        </form>
      </section>

      {others.length > 0 && (
        <section className="card space-y-3 p-4">
          <h2 className="font-semibold">Types from your family</h2>
          <p className="text-sm text-ink-muted">Types someone else made. Until you pick a color, their items show grey with a ⚠.</p>
          <ul className="divide-y divide-line">
            {others.map((t) => {
              const { color, unknown } = app.colorFor(t.id);
              return (
                <li key={t.id} className="flex flex-wrap items-center gap-3 py-2">
                  <span className="h-4 w-4 rounded" style={{ background: color }} />
                  <span className="w-28 text-sm font-medium">{unknown && "⚠ "}{t.name}</span>
                  <span className="text-xs text-ink-muted">from {app.people.get(t.owner_id!)?.display_name ?? "family"}</span>
                  <Swatches value={color} onPick={(c) => void guard(async () => { await setTypeColor(sb, me.id, t.id, c); await refreshColors(); })} />
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <NotificationSettings />

      <MfaSettings />

      <ChangePassword />

      <button className="btn" onClick={() => void (async () => {
        // This device stops getting this person's reminders once they sign out.
        await disablePush(sb).catch(() => {});
        await getSupabase().auth.signOut();
      })()}>Sign out</button>
    </div>
  );
}
