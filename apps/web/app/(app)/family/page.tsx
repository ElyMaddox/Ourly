"use client";
import { createFamily, createFamilyInvite, joinFamily, keys, leaveFamily, useClient } from "@ourly/data";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Avatar } from "@/components/Avatar";
import { useAppData } from "@/lib/useAppData";

export default function FamilyPage() {
  const app = useAppData();
  const sb = useClient();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [invites, setInvites] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState<string | null>(null);

  const refresh = () =>
    Promise.all([keys.families, keys.calendars, keys.items].map((k) => qc.invalidateQueries({ queryKey: k })));

  async function attempt(fn: () => Promise<unknown>) {
    setError(null);
    try {
      await fn();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="mx-auto h-full max-w-2xl space-y-6 overflow-y-auto p-4">
      {error && <p role="alert" className="rounded-md bg-red-50 p-2 text-sm text-red-700">{error}</p>}

      {app.families.map((f) => {
        const myRole = f.members.find((m) => m.user_id === app.me?.id)?.role;
        const link = invites[f.id] ? `${typeof window !== "undefined" ? window.location.origin : ""}/join/${invites[f.id]}` : null;
        return (
          <section key={f.id} className="card p-4">
            <div className="mb-3 flex items-center gap-2">
              <h2 className="text-lg font-semibold">👪 {f.name}</h2>
              <span className="text-xs text-ink-muted">{f.members.length} member{f.members.length === 1 ? "" : "s"}</span>
            </div>
            <ul className="mb-4 space-y-2">
              {f.members.map((m) => (
                <li key={m.user_id} className="flex items-center gap-2 text-sm">
                  <Avatar name={m.profile.display_name} color={m.profile.avatar_color} size={28} />
                  <span className="font-medium">{m.profile.display_name}</span>
                  {m.user_id === app.me?.id && <span className="text-ink-muted">(you)</span>}
                  <span className="ml-auto text-xs text-ink-muted capitalize">{m.role}</span>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-2">
              <button className="btn" onClick={() => attempt(async () => {
                const c = await createFamilyInvite(sb, f.id);
                setInvites((s) => ({ ...s, [f.id]: c }));
              })}>Invite someone</button>
              {confirmLeave === f.id ? (
                <span className="ml-auto flex items-center gap-2 text-sm">
                  <span className="text-ink-muted">You&apos;ll lose its shared calendar.</span>
                  <button className="btn-ghost font-semibold text-red-600" onClick={() => { setConfirmLeave(null); void attempt(() => leaveFamily(sb, f.id, app.me!.id)); }}>
                    Leave {f.name}
                  </button>
                  <button className="btn-ghost" onClick={() => setConfirmLeave(null)}>Cancel</button>
                </span>
              ) : (
                <button className="btn-ghost ml-auto text-red-600" onClick={() => setConfirmLeave(f.id)}>
                  {myRole === "owner" && f.members.length === 1 ? "Leave (family stays empty)" : "Leave family"}
                </button>
              )}
            </div>
            {link && (
              <div className="mt-3 rounded-md bg-surface-muted p-3 text-sm">
                <p className="mb-1">Send this link (works for 7 days), or share the code <b className="font-mono">{invites[f.id]}</b>:</p>
                <div className="flex gap-2">
                  <input readOnly aria-label="Invite link" className="input font-mono text-xs" value={link} onFocus={(e) => e.target.select()} />
                  <button className="btn" onClick={() => { void navigator.clipboard.writeText(link); setCopied(f.id); }}>
                    {copied === f.id ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>
            )}
          </section>
        );
      })}

      <section className="card space-y-3 p-4">
        <h2 className="font-semibold">Create a family</h2>
        <p className="text-sm text-ink-muted">A family gets its own shared calendar. You can belong to more than one.</p>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void attempt(async () => { await createFamily(sb, name.trim()); setName(""); }); }}>
          <input className="input" aria-label="Family name" placeholder="Family name, e.g. Maddox" value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn-primary">Create</button>
        </form>
      </section>

      <section className="card space-y-3 p-4">
        <h2 className="font-semibold">Join with a code</h2>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (code.trim()) void attempt(async () => { await joinFamily(sb, code.trim()); setCode(""); }); }}>
          <input className="input font-mono" aria-label="Invite code" placeholder="Invite code" value={code} onChange={(e) => setCode(e.target.value)} />
          <button className="btn">Join</button>
        </form>
      </section>
    </div>
  );
}
