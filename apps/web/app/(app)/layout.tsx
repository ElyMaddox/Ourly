"use client";
import { useProfile, useRealtimeItems } from "@ourly/data";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { Avatar } from "@/components/Avatar";
import { applyTheme } from "@/lib/theme";
import { registerServiceWorker } from "@/lib/push";

const NAV = [
  { href: "/calendar", label: "Planner" },
  { href: "/shopping", label: "Shopping" },
  { href: "/meals", label: "Meals" },
  { href: "/travel", label: "Travel" },
  { href: "/gym", label: "Gym" },
  { href: "/budget", label: "Budget" },
  { href: "/family", label: "Family" },
  { href: "/settings", label: "Settings" },
];

function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const profile = useProfile();
  useRealtimeItems();
  const theme = profile.data?.theme;
  useEffect(() => { if (theme) applyTheme(theme); }, [theme]);
  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-1 border-b border-line bg-surface/70 px-3 py-2 backdrop-blur sm:gap-4 sm:px-4">
        <Link href="/calendar" className="mr-1 font-display text-xl font-bold tracking-tight text-accent max-sm:hidden">Ourly</Link>
        <nav className="flex gap-0.5 overflow-x-auto" aria-label="Main">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} aria-current={pathname.startsWith(n.href) ? "page" : undefined}
              className={`whitespace-nowrap rounded-md px-2 py-1.5 text-sm font-medium sm:px-2.5 ${pathname.startsWith(n.href) ? "bg-accent-soft font-semibold text-accent" : "text-ink-muted hover:bg-surface-muted hover:text-ink"}`}>
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {profile.data && <Avatar name={profile.data.display_name} color={profile.data.avatar_color} size={28} />}
        </div>
      </header>
      <main className="min-h-0 flex-1">{children}</main>
    </div>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [state, setState] = useState<"loading" | "in" | "out">("loading");

  useEffect(() => {
    const sb = getSupabase();
    sb.auth.getSession().then(({ data }) => setState(data.session ? "in" : "out"));
    const { data: sub } = sb.auth.onAuthStateChange((_e, session) => setState(session ? "in" : "out"));
    return () => sub.subscription.unsubscribe();
  }, []);

  // Keeps the notification worker installed and up to date for reminders.
  useEffect(() => {
    if (state === "in") void registerServiceWorker();
  }, [state]);

  useEffect(() => {
    if (state === "out") router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [state, router, pathname]);

  if (state !== "in") {
    return <div className="flex h-full items-center justify-center text-sm text-ink-muted">Loading…</div>;
  }
  return <Shell>{children}</Shell>;
}
