"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { getSupabase } from "@/lib/supabase";

/** Only same-site paths: "/x" yes; "//evil.com", "/\\evil.com" or "https://..." fall back to /calendar. */
function safeNext(raw: string | null): string {
  return raw && /^\/(?![\/\\])/.test(raw) ? raw : "/calendar";
}

function LoginForm() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const [mode, setMode] = useState<"signin" | "signup" | "forgot">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    const sb = getSupabase();
    try {
      if (mode === "forgot") {
        const { error } = await sb.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        setMessage(error ? error.message : "If that email has an account, a reset link is on its way. Check your inbox.");
      } else if (mode === "signin") {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) setMessage(error.message);
        else router.replace(next);
      } else {
        const { data, error } = await sb.auth.signUp({
          email,
          password,
          options: {
            data: { display_name: name, time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone },
            emailRedirectTo: `${window.location.origin}${next}`,
          },
        });
        if (error) setMessage(error.message);
        else if (data.session) router.replace(next);
        else setMessage("Check your email to confirm your account, then sign in.");
      }
    } catch {
      setMessage(navigator.onLine ? "Couldn't reach Ourly. Try again in a moment." : "You're offline. Connect and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-full items-center justify-center bg-surface-muted p-6">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4 p-6 shadow-sm">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Ourly</h1>
          <p className="text-sm text-ink-muted">Calendar and to-dos for the whole family.</p>
        </div>
        {mode === "signup" && (
          <div>
            <label className="label" htmlFor="name">Your name</label>
            <input id="name" className="input" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
        )}
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" type="email" className="input" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        {mode !== "forgot" && (
          <div>
            <div className="flex items-baseline justify-between">
              <label className="label" htmlFor="password">Password</label>
              {mode === "signin" && (
                <button type="button" className="text-xs font-medium text-accent hover:underline"
                  onClick={() => { setMode("forgot"); setMessage(null); }}>
                  Forgot password?
                </button>
              )}
            </div>
            <input id="password" type="password" className="input" minLength={8}
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
        )}
        {mode === "forgot" && (
          <p className="text-sm text-ink-muted">Enter your email and we&apos;ll send a link to set a new password.</p>
        )}
        {message && <p role="alert" className="rounded-md bg-surface-muted p-2 text-sm">{message}</p>}
        <button className="btn-primary w-full" disabled={busy}>
          {mode === "signin" ? "Sign in" : mode === "signup" ? "Create account" : "Send reset link"}
        </button>
        <button type="button" className="btn-ghost w-full text-ink-muted"
          onClick={() => { setMode(mode === "signin" ? "signup" : "signin"); setMessage(null); }}>
          {mode === "signin" ? "New here? Create an account" : mode === "signup" ? "Have an account? Sign in" : "Back to sign in"}
        </button>
      </form>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
