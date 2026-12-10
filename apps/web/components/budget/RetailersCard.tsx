"use client";
import { formatMoney, type MerchantTotal } from "@ourly/core";
import { useState } from "react";

/** Top retailers with an expand arrow and a search box. Tapping one selects it. */
export function RetailersCard({ merchants, selected, onSelect, collapsedCount = 5, action, title = "Top retailers" }: {
  merchants: MerchantTotal[];
  title?: string;
  selected?: string;
  onSelect: (key: string) => void;
  collapsedCount?: number;
  action?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();
  const matches = query ? merchants.filter((m) => m.name.toLowerCase().includes(query) || m.key.includes(query)) : merchants;
  const shown = open || query ? matches : matches.slice(0, collapsedCount);
  const matchTotal = matches.reduce((s, m) => s + m.cents, 0);
  const canExpand = !query && merchants.length > collapsedCount;

  return (
    <section className="card p-3">
      <div className="flex items-center gap-2">
        <h2 className="flex-1">{title}</h2>
        {action}
        {canExpand && (
          <button className="btn-ghost text-xs" onClick={() => setOpen(!open)} aria-expanded={open}
            aria-label={open ? "Show fewer retailers" : `Show all ${merchants.length} retailers`}>
            {open ? "Fewer" : `All ${merchants.length}`}
            <svg viewBox="0 0 20 20" className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden>
              <path d="M5 8l5 5 5-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
      </div>
      <input className="input mt-2" type="search" placeholder="Search retailers (e.g. Target)" value={q} onChange={(e) => setQ(e.target.value)} />
      {query && (
        <p className="mt-1.5 text-xs text-ink-muted">
          {matches.length} match{matches.length === 1 ? "" : "es"} · {formatMoney(matchTotal, "USD")} spent this period
        </p>
      )}
      <ul className={`mt-1 divide-y divide-line ${open ? "max-h-96 overflow-y-auto" : ""}`}>
        {shown.map((m) => (
          <li key={m.key}>
            <button className={`flex w-full items-center gap-2 py-1.5 text-left text-sm ${selected === m.key ? "font-semibold text-accent" : ""}`}
              onClick={() => onSelect(m.key)} aria-pressed={selected === m.key}>
              {m.logo_url ? <img src={m.logo_url} alt="" className="h-5 w-5 rounded-full object-cover" /> : <span className="h-5 w-5 rounded-full bg-surface-muted" />}
              <span className="min-w-0 flex-1 truncate">{m.name}</span>
              <span className="text-xs text-ink-muted">{m.count}×</span>
              <span className="w-20 text-right tabular-nums">{formatMoney(m.cents, "USD", { whole: true })}</span>
            </button>
          </li>
        ))}
        {shown.length === 0 && <li className="py-1.5 text-sm text-ink-muted">{query ? "No retailer matches that." : "No spending in this period."}</li>}
      </ul>
    </section>
  );
}
