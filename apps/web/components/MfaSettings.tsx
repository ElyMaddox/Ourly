"use client";
import { confirmMfaEnrollment, listMfaFactors, removeMfaFactor, startMfaEnrollment, useClient, type MfaEnrollment, type MfaFactor } from "@ourly/data";
import { useCallback, useEffect, useState } from "react";
import { CodeInput } from "@/components/MfaGate";

/** Turn two-step sign-in on or off, and manage the authenticator apps that give the codes. */
export function MfaSettings() {
  const sb = useClient();
  const [factors, setFactors] = useState<MfaFactor[] | null>(null);
  const [setup, setSetup] = useState<MfaEnrollment | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);

  const load = useCallback(async () => setFactors(await listMfaFactors(sb)), [sb]);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }

  useEffect(() => {
    load().catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [load]);

  const on = !!factors?.length;

  return (
    <section className="card space-y-3 p-4">
      <h2 className="font-semibold">Two-step sign-in</h2>
      <p className="text-sm text-ink-muted">
        {on
          ? "On. Signing in takes your password and a code from your authenticator app."
          : "Ask for a code from an authenticator app, as well as your password, when you sign in."}
      </p>
      {error && <p role="alert" className="rounded-md bg-red-50 p-2 text-sm text-red-700">{error}</p>}

      {on && (
        <ul className="divide-y divide-line">
          {factors.map((f) => (
            <li key={f.id} className="flex items-center gap-3 py-2 text-sm">
              <span className="font-medium">{f.name}</span>
              <span className="text-xs text-ink-muted">added {new Date(f.createdAt).toLocaleDateString()}</span>
              <button type="button" className="btn-ghost ml-auto text-xs text-red-600" disabled={busy}
                onClick={() => {
                  if (confirmRemove !== f.id) return setConfirmRemove(f.id);
                  setConfirmRemove(null);
                  void run(async () => { await removeMfaFactor(sb, f.id); await load(); });
                }}
                onBlur={() => setConfirmRemove((c) => (c === f.id ? null : c))}>
                {confirmRemove === f.id ? (factors.length === 1 ? "Really turn off?" : "Really remove?") : factors.length === 1 ? "Turn off" : "Remove"}
              </button>
            </li>
          ))}
        </ul>
      )}
      {factors?.length === 1 && !setup && (
        <p className="rounded-md bg-surface-muted p-2 text-sm">
          Add a second authenticator on another device. If you lose your only one, you can&apos;t sign in until it&apos;s removed in Supabase.
        </p>
      )}

      {setup ? (
        <form className="space-y-3 border-t border-line pt-3" onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await confirmMfaEnrollment(sb, setup.factorId, code);
            setSetup(null);
            await load();
          }).finally(() => setCode(""));
        }}>
          <p className="text-sm">
            1. Scan this with an authenticator app, such as Apple Passwords, Google Authenticator or 1Password. On your phone,{" "}
            <a className="font-medium text-accent hover:underline" href={setup.uri}>open it in your app</a> instead.
          </p>
          {/* White behind the code in every theme, so cameras can read it. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={setup.qr} alt="QR code for your authenticator app" width={176} height={176} className="rounded-md p-2" style={{ background: "#fff" }} />
          <p className="text-sm text-ink-muted">
            Can&apos;t scan it? Type in this key: <code className="select-all break-all font-mono text-ink">{setup.secret}</code>
          </p>
          <div className="max-w-52">
            <label className="label" htmlFor="mfa-setup-code">2. Enter the code it shows</label>
            <CodeInput id="mfa-setup-code" value={code} onChange={setCode} />
          </div>
          <div className="flex gap-2">
            <button className="btn-primary" disabled={busy || code.length !== 6}>{on ? "Add authenticator" : "Turn on"}</button>
            <button type="button" className="btn-ghost" disabled={busy} onClick={() => {
              const { factorId } = setup;
              setSetup(null);
              setCode("");
              setError(null);
              // If this fails, the unfinished one is cleared next time setup starts.
              void removeMfaFactor(sb, factorId).catch(() => {});
            }}>Cancel</button>
          </div>
        </form>
      ) : factors && (
        <button type="button" className={on ? "btn" : "btn-primary"} disabled={busy}
          onClick={() => void run(async () => setSetup(await startMfaEnrollment(sb)))}>
          {on ? "Add another authenticator" : "Set up"}
        </button>
      )}
    </section>
  );
}
