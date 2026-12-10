"use client";
import { formatMoney, type SeriesPoint } from "@ourly/core";
import { useMemo, useRef, useState } from "react";

const W = 720;
const H = 260;
const PAD = { top: 18, right: 12, bottom: 30, left: 52 };
const INCOME = "#059669";
/** Fixed across themes so spending never reads like income (some theme accents are green). */
const SPEND = "#4f46e5";

function niceMax(v: number): number {
  if (v <= 0) return 100;
  const mag = 10 ** Math.floor(Math.log10(v));
  return ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((m) => m * mag).find((s) => s >= v) ?? v);
}

const short = (cents: number) => {
  const d = cents / 100;
  return Math.abs(d) >= 1000 ? `$${(d / 1000).toFixed(d >= 10000 ? 0 : 1)}k` : `$${Math.round(d)}`;
};

/**
 * Spending (accent) and, optionally, income (green) per bucket, with a dashed
 * line at the average spending per bucket. Hover or touch shows the values.
 */
export function SpendChart({ points, showIncome = true, label }: { points: SeriesPoint[]; showIncome?: boolean; label: string }) {
  const svg = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const geo = useMemo(() => {
    const max = niceMax(Math.max(...points.map((p) => Math.max(p.spent, showIncome ? p.income : 0)), 0));
    const innerW = W - PAD.left - PAD.right;
    const slot = innerW / Math.max(1, points.length);
    const groups = showIncome ? 2 : 1;
    const barW = Math.max(2, Math.min(28, (slot * 0.76) / groups));
    const y = (v: number) => PAD.top + (1 - Math.max(0, v) / max) * (H - PAD.top - PAD.bottom);
    const avg = points.length ? points.reduce((s, p) => s + p.spent, 0) / points.length : 0;
    return { max, slot, barW, y, avg, groups };
  }, [points, showIncome]);

  if (!points.length) return null;
  const { max, slot, barW, y, avg, groups } = geo;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(max * f));
  const labelEvery = Math.ceil(points.length / 8);
  const h = hover == null ? null : points[hover]!;
  const xOf = (i: number) => PAD.left + slot * i + slot / 2;

  function onMove(clientX: number) {
    const r = svg.current?.getBoundingClientRect();
    if (!r) return;
    const px = ((clientX - r.left) / r.width) * W;
    setHover(Math.max(0, Math.min(points.length - 1, Math.floor((px - PAD.left) / slot))));
  }

  return (
    <div className="relative">
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full touch-pan-y select-none" role="img" aria-label={label}
        onMouseMove={(e) => onMove(e.clientX)} onMouseLeave={() => setHover(null)}
        onTouchStart={(e) => onMove(e.touches[0]!.clientX)} onTouchMove={(e) => onMove(e.touches[0]!.clientX)}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke="var(--color-line)" strokeWidth={1} />
            <text x={PAD.left - 8} y={y(v)} dy="0.32em" textAnchor="end" className="fill-ink-muted text-[11px] tabular-nums">{short(v)}</text>
          </g>
        ))}
        {hover != null && <rect x={PAD.left + slot * hover} y={PAD.top} width={slot} height={H - PAD.top - PAD.bottom} fill="var(--color-surface-muted)" />}
        {points.map((p, i) => {
          const cx = xOf(i);
          const x0 = cx - (barW * groups) / 2 - (groups > 1 ? 1 : 0);
          return (
            <g key={p.start}>
              {p.spent > 0 && <rect x={x0} y={y(p.spent)} width={barW} height={y(0) - y(p.spent)} rx={Math.min(3, barW / 3)} fill={SPEND} />}
              {showIncome && p.income > 0 && <rect x={x0 + barW + 2} y={y(p.income)} width={barW} height={y(0) - y(p.income)} rx={Math.min(3, barW / 3)} fill={INCOME} />}
              {i % labelEvery === 0 && (
                <text x={cx} y={H - 10} textAnchor="middle" className="fill-ink-muted text-[11px]">{p.label}</text>
              )}
            </g>
          );
        })}
        {avg > 0 && (
          <g>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(avg)} y2={y(avg)} stroke="var(--color-ink)" strokeOpacity={0.55} strokeWidth={1.5} strokeDasharray="5 4" />
            <text x={W - PAD.right} y={y(avg) - 5} textAnchor="end" className="fill-ink-muted text-[11px]">avg {short(avg)}</text>
          </g>
        )}
      </svg>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: SPEND }} />Spending</span>
        {showIncome && <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: INCOME }} />Income</span>}
        <span className="flex items-center gap-1.5"><span className="w-3 border-t-2 border-dashed border-ink/50" />Average spending per bar</span>
      </div>
      {h && (
        <div className="pointer-events-none absolute top-0 whitespace-nowrap rounded-md border border-line bg-surface px-2 py-1 text-xs shadow-sm"
          style={{ left: `${(xOf(hover!) / W) * 100}%`, transform: `translateX(${xOf(hover!) > W / 2 ? "-105%" : "5%"})` }}>
          <div className="font-medium">{h.start === h.end ? h.label : `${h.label}`}</div>
          <div className="tabular-nums">Spent {formatMoney(h.spent, "USD")}{h.count ? ` · ${h.count} purchase${h.count === 1 ? "" : "s"}` : ""}</div>
          {showIncome && <div className="tabular-nums" style={{ color: INCOME }}>Income {formatMoney(h.income, "USD")}</div>}
        </div>
      )}
    </div>
  );
}

/** A KPI plaque. */
export function Kpi({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-lg border border-line bg-surface-muted/50 px-3 py-2">
      <div className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">{label}</div>
      <div className={`font-display text-lg font-semibold tabular-nums ${tone === "good" ? "text-emerald-700" : tone === "bad" ? "text-red-700" : ""}`}>{value}</div>
      {note && <div className="text-[11px] text-ink-muted">{note}</div>}
    </div>
  );
}
