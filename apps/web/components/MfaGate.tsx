"use client";
import { cleanMfaCode } from "@ourly/core";
import { sessionNeedsCode, verifyMfaCode } from "@ourly/data";
import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";

/** One input for a six-digit code, set up so phones offer to fill it in. */
export function CodeInput({ id, value, onChange }: { id: string; value: string; onChange: (code: string) => void }) {
  return (
    <input id={id} className="input text-center font-mono text-lg tracking-[0.3em]" inputMode="numeric" autoComplete="one-time-code"
      placeholder="123456" value={value} onChange={(e) => onChange(cleanMfaCode(e.target.value))} required autoFocus />
  );
}

function Challenge() {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      // On success the gate hears about the new session and lets the page through.
      await verifyMfaCode(getSupabase(), code);
    } catch (err) {
      setCode("");
      setMessage(err instanceof Error ? err.message : "Couldn't check that code. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-full items-center justify-center bg-surface-muted p-6">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4 p-6 shadow-sm">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Enter your code</h1>
          <p className="text-sm text-ink-muted">Open your authenticator app and type the six-digit code for Ourly.</p>
        </div>
        <div>
          <label className="label" htmlFor="mfa-code">Code</label>
          <CodeInput id="mfa-code" value={code} onChange={setCode} />
        </div>
        {message && <p role="alert" className="rounded-md bg-surface-muted p-2 text-sm">{message}</p>}
        <button className="btn-primary w-full" disabled={busy || code.length !== 6}>Continue</button>
        <button type="button" className="btn-ghost w-full text-ink-muted"
          onClick={() => void getSupabase().auth.signOut({ scope: "local" }).then(() => window.location.assign("/login"))}>
          Use a different account
        </button>
      </form>
    </main>
  );
}

/** Holds back a page until the signed-in person has entered their code, if their account uses one. */
export function MfaGate({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<"loading" | "code" | "ok">("loading");

  useEffect(() => {
    const sb = getSupabase();
    void sb.auth.getSession().then(({ data }) => setState(sessionNeedsCode(data.session) ? "code" : "ok"));
    const { data: sub } = sb.auth.onAuthStateChange((_e, session) => setState(sessionNeedsCode(session) ? "code" : "ok"));
    return () => sub.subscription.unsubscribe();
  }, []);

  if (state === "loading") {
    return <div className="flex h-full items-center justify-center text-sm text-ink-muted">Loading…</div>;
  }
  return state === "code" ? <Challenge /> : <>{children}</>;
}
