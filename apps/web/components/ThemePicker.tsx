"use client";
import { keys, updateMyProfile, useClient } from "@ourly/data";
import type { Profile } from "@ourly/core";
import { themeFor, themes, type Theme } from "@ourly/theme";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { applyTheme } from "@/lib/theme";

/** A tiny planner drawn in the theme's own colors, with the viewer's type colors on it. */
function Preview({ theme, sample }: { theme: Theme; sample: string[] }) {
  const c = theme.colors;
  const block = (color: string, top: number, left: number, h: number) => (
    <span className="absolute rounded-[3px] border-l-[3px]"
      style={{ top, left: `${left}%`, width: "30%", height: h, borderColor: color, background: `color-mix(in srgb, ${color} ${theme.dark ? 30 : 22}%, ${c.surface})` }} />
  );
  return (
    <span aria-hidden className="relative block h-[84px] overflow-hidden rounded-md border" style={{ background: c.bg, borderColor: c.line }}>
      <span className="absolute inset-x-0 top-0 flex h-4 items-center gap-1 px-1.5" style={{ background: c.surface, borderBottom: `1px solid ${c.line}` }}>
        <span className="h-1.5 w-5 rounded-full" style={{ background: c.accent }} />
        <span className="h-1.5 w-3 rounded-full" style={{ background: c.lineStrong }} />
        <span className="ml-auto h-2 w-2 rounded-full" style={{ background: c.today }} />
      </span>
      <span className="absolute inset-x-1.5 bottom-1.5 top-[22px] rounded-[4px]" style={{ background: c.surface, border: `1px solid ${c.line}` }}>
        {block(sample[0]!, 5, 3, 22)}
        {block(sample[1]!, 14, 36, 30)}
        {block(sample[2]!, 34, 69, 18)}
        <span className="absolute bottom-1.5 left-[3%] h-1 w-[40%] rounded-full" style={{ background: c.ink, opacity: 0.75 }} />
      </span>
    </span>
  );
}

export function ThemePicker({ me, typeColors }: { me: Profile; typeColors: string[] }) {
  const sb = useClient();
  const qc = useQueryClient();
  const current = themeFor(me.theme).key;
  const [error, setError] = useState<string | null>(null);
  const sample = [...typeColors, "#2563eb", "#16a34a", "#db2777"].slice(0, 3);

  async function pick(key: string) {
    if (key === current) return;
    setError(null);
    applyTheme(key);
    qc.setQueryData<Profile>(keys.profile, (p) => (p ? { ...p, theme: key } : p));
    try {
      await updateMyProfile(sb, me.id, { theme: key });
    } catch (e) {
      // Keep the pick on this device; it just won't follow you to other devices.
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <section className="card space-y-3 p-4">
      <div>
        <h2>Theme</h2>
        <p className="text-sm text-ink-muted">Pick the colors Ourly wears for you. Your family keeps their own pick, and your event colors stay the same in every theme.</p>
      </div>
      <div role="radiogroup" aria-label="Theme" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {themes.map((t) => {
          const on = t.key === current;
          return (
            <button key={t.key} type="button" role="radio" aria-checked={on} onClick={() => void pick(t.key)}
              className={`group rounded-lg p-1.5 text-left transition-colors ${on ? "bg-accent-soft ring-2 ring-accent" : "hover:bg-surface-muted"}`}>
              <Preview theme={t} sample={sample} />
              <span className="mt-1.5 flex items-center gap-1 px-0.5 text-sm font-semibold">
                {t.name}
                {on && <svg width="14" height="14" viewBox="0 0 16 16" className="text-accent" aria-hidden><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>}
              </span>
              <span className="block px-0.5 text-xs text-ink-muted">{t.blurb}</span>
            </button>
          );
        })}
      </div>
      {error && <p className="rounded-md bg-red-50 p-2 text-sm text-red-700">Saved on this device only. Your profile couldn&apos;t be updated ({error}).</p>}
    </section>
  );
}
