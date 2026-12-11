"use client";
import { APP_TABS, setTabHidden, type Profile } from "@ourly/core";
import { keys, updateMyProfile, useClient } from "@ourly/data";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

/** Pick which tabs show in the top bar. Planner and Settings always show. */
export function TabSettings({ me }: { me: Profile }) {
  const sb = useClient();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  // Missing until the period tracker migration adds profiles.hidden_tabs.
  const ready = Array.isArray(me.hidden_tabs);
  const hidden = me.hidden_tabs ?? [];

  async function toggle(key: string, show: boolean) {
    setError(null);
    const next = setTabHidden(hidden, key, !show);
    const prev = qc.getQueryData<Profile>(keys.profile);
    if (prev) qc.setQueryData<Profile>(keys.profile, { ...prev, hidden_tabs: next });
    try {
      await updateMyProfile(sb, me.id, { hidden_tabs: next });
    } catch (e) {
      if (prev) qc.setQueryData(keys.profile, prev);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      void qc.invalidateQueries({ queryKey: keys.profile });
    }
  }

  return (
    <section className="card space-y-3 p-4">
      <h2>Tabs</h2>
      <p className="text-sm text-ink-muted">Choose which tabs show in your top bar. This only changes your view; your family keeps theirs.</p>
      {!ready && (
        <p className="rounded-md bg-surface-muted p-2 text-sm text-ink-muted">
          Needs a one-time database update: run <code className="break-all font-mono">supabase/migrations/20261211220000_period_tracker.sql</code> in the Supabase SQL Editor.
        </p>
      )}
      {error && <p role="alert" className="rounded-md bg-red-50 p-2 text-sm text-red-700">{error}</p>}
      <ul className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
        {APP_TABS.map((t) => {
          const shown = t.required || !hidden.includes(t.key);
          return (
            <li key={t.key}>
              <label className={`flex items-start gap-2.5 rounded-md p-2 ${t.required || !ready ? "opacity-60" : "cursor-pointer hover:bg-surface-muted"}`}>
                <input type="checkbox" className="mt-0.5 h-4 w-4" checked={shown} disabled={t.required || !ready}
                  onChange={(e) => void toggle(t.key, e.target.checked)} />
                <span>
                  <span className="block text-sm font-medium">{t.label}</span>
                  <span className="block text-xs text-ink-muted">{t.required ? "Always shown" : t.blurb}</span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
