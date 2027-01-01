"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { MfaGate } from "@/components/MfaGate";
import { getSupabase } from "@/lib/supabase";

/** Landing page for the emailed reset link: Supabase signs the user in from the URL, then they pick a new password. */
function ResetPassword() {
  const router = useRouter();
  const [ready, setReady] = useState<boolean | null>(null);
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const sb = getSupabase();
    const { data } = sb.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || session) setReady(true);
    });
    // The link may already have been processed before this listener attached.
    void sb.auth.getSession().then(({ data: { session } }) => {
      if (session) setReady(true);
      else {
        const hash = new URLSearchParams(window.location.hash.slice(1));
        const err = hash.get("error_description");
        if (err) { setMessage(err); setReady(false); }
        else setTimeout(() => setReady((r) => r ?? false), 2500);
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pw !== confirm) return setMessage("Passwords don't match.");
    setBusy(true);
    setMessage(null);
    const { error } = await getSupabase().auth.updateUser({ password: pw });
    setBusy(false);
    if (error) setMessage(error.message);
    else router.replace("/calendar");
  }

  return (
    <main className="flex min-h-full items-center justify-center bg-surface-muted p-6">
      <div className="card w-full max-w-sm space-y-4 p-6 shadow-sm">
        <h1 className="text-2xl font-bold tracking-tight">Set a new password</h1>
        {ready === null && <p className="text-sm text-ink-muted">Checking your reset link…</p>}
        {ready === false && (
          <>
            <p className="text-sm">{message ?? "This reset link is invalid or has expired."}</p>
            <Link href="/login" className="btn-primary block w-full text-center">Back to sign in</Link>
          </>
        )}
        {ready && (
          <form onSubmit={submit} className="space-y-4">
            <div>
              <label className="label" htmlFor="pw">New password</label>
              <input id="pw" type="password" className="input" minLength={8} autoComplete="new-password"
                value={pw} onChange={(e) => setPw(e.target.value)} required />
            </div>
            <div>
              <label className="label" htmlFor="confirm">Confirm password</label>
              <input id="confirm" type="password" className="input" minLength={8} autoComplete="new-password"
                value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
            </div>
            {message && <p className="rounded-md bg-surface-muted p-2 text-sm">{message}</p>}
            <button className="btn-primary w-full" disabled={busy}>Save password</button>
          </form>
        )}
      </div>
    </main>
  );
}

/** Supabase only changes the password of an account with two-step sign-in after a code, so ask for it first. */
export default function ResetPasswordPage() {
  return <MfaGate><ResetPassword /></MfaGate>;
}
