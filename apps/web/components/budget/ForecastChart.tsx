"use client";
import { formatMoney, type ForecastPoint } from "@ourly/core";
import { useMemo, useRef, useState } from "react";

const W = 720;
const H = 260;
const PAD = { top: 18, right: 14, bottom: 30, left: 56 };

/** Distinct, theme-independent line colors for goals. */
export const GOAL_COLORS = ["#4f46e5", "#059669", "#d97706", "#0284c7", "#db2777", "#7c3aed", "#65a30d", "#dc2626"];

export interface ForecastSeries {
  id: string;
  name: string;
  color: string;
  kind: "save" | "payoff";
  points: ForecastPoint[];
  /** Save goals: the target, drawn as a dashed line. */
  target?: number;
}

/** A round grid step for about 4 lines up to v. */
function niceStep(v: number): number {
  if (v <= 0) return 2500;
  const raw = v / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
}

const short = (cents: number) => {
  const d = cents / 100;
  return Math.abs(d) >= 1000 ? `$${(d / 1000).toFixed(d >= 10000 ? 0 : 1).replace(/\.0$/, "")}k` : `$${Math.round(d)}`;
};

/** "Jan" / "Jan 2027", or "Jan 15, 2027" in the tooltip for a date that isn't the 1st. */
const monthShort = (key: string, withYear = false, withDay = false) => {
  const [y, m, d] = key.split("-").map(Number) as [number, number, number];
  const showDay = withDay && d !== 1;
  return new Date(Date.UTC(y, m - 1, showDay ? d : 15)).toLocaleDateString("en-US", {
    month: "short", ...(showDay ? { day: "numeric" } : {}), ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC",
  });
};

/** Projected balances (savings) and amounts owed (loans) per month, one line per goal. */
export function ForecastChart({ series, highlight, owedLabel = true }: { series: ForecastSeries[]; highlight?: string | null; owedLabel?: boolean }) {
  const svg = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const n = series[0]?.points.length ?? 0;
  const { max, step } = useMemo(() => {
    const top = Math.max(0, ...series.flatMap((s) => [...s.points.map((p) => p.cents), s.target ?? 0]));
    const step = niceStep(top);
    return { step, max: Math.max(step, Math.ceil(top / step) * step) };
  }, [series]);
  if (!n) return null;
  const innerW = W - PAD.left - PAD.right;
  const x = (i: number) => PAD.left + (n === 1 ? innerW / 2 : (innerW * i) / (n - 1));
  const y = (v: number) => PAD.top + (1 - Math.max(0, v) / max) * (H - PAD.top - PAD.bottom);
  const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step);
  const months = series[0]!.points.map((p) => p.month);
  const labelEvery = Math.ceil(n / 7);

  function onMove(clientX: number) {
    const r = svg.current?.getBoundingClientRect();
    if (!r) return;
    const px = ((clientX - r.left) / r.width) * W;
    setHover(Math.max(0, Math.min(n - 1, Math.round(((px - PAD.left) / innerW) * (n - 1)))));
  }

  return (
    <div className="relative">
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full touch-pan-y select-none" role="img"
        aria-label="Forecast of savings and loan balances by month"
        onMouseMove={(e) => onMove(e.clientX)} onMouseLeave={() => setHover(null)}
        onTouchStart={(e) => onMove(e.touches[0]!.clientX)} onTouchMove={(e) => onMove(e.touches[0]!.clientX)}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke="currentColor" strokeOpacity={0.1} />
            <text x={PAD.left - 6} y={y(v) + 4} textAnchor="end" fontSize={11} fill="currentColor" fillOpacity={0.55}>{short(v)}</text>
          </g>
        ))}
        {months.map((m, i) => (i % labelEvery === 0 || i === n - 1) && (i === n - 1 || n - 1 - i >= labelEvery / 2) ? (
          <text key={m} x={x(i)} y={H - 10} textAnchor="middle" fontSize={11} fill="currentColor" fillOpacity={0.55}>
            {monthShort(m, i === 0 || m.slice(5, 7) === "01")}
          </text>
        ) : null)}
        {series.map((s) => {
          const dim = highlight && highlight !== s.id;
          return (
            <g key={s.id} opacity={dim ? 0.25 : 1}>
              {s.target != null && (
                <line x1={PAD.left} x2={W - PAD.right} y1={y(s.target)} y2={y(s.target)} stroke={s.color} strokeDasharray="5 4" strokeOpacity={0.6} />
              )}
              <polyline fill="none" stroke={s.color} strokeWidth={highlight === s.id ? 3 : 2} strokeLinejoin="round"
                points={s.points.map((p, i) => `${x(i)},${y(p.cents)}`).join(" ")} />
            </g>
          );
        })}
        {hover != null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={H - PAD.bottom} stroke="currentColor" strokeOpacity={0.25} />
            {series.map((s) => <circle key={s.id} cx={x(hover)} cy={y(s.points[hover]!.cents)} r={3.5} fill={s.color} />)}
          </g>
        )}
      </svg>
      {hover != null && (
        <div className="pointer-events-none absolute top-1 rounded-md border border-line bg-surface px-2 py-1 text-xs shadow-sm"
          style={{ left: `${(x(hover) / W) * 100}%`, transform: hover > n / 2 ? "translateX(calc(-100% - 8px))" : "translateX(8px)" }}>
          <div className="font-medium">{monthShort(months[hover]!, true, true)}</div>
          {series.map((s) => (
            <div key={s.id} className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: s.color }} />
              <span className="text-ink-muted">{s.name}</span>
              <span className="ml-auto pl-2 tabular-nums">
                {formatMoney(s.points[hover]!.cents, "USD", { whole: true })}{s.kind === "payoff" && owedLabel ? " owed" : ""}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
