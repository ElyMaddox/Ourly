"use client";
import { useMemo, useRef, useState } from "react";

export interface ChartPoint {
  t: number;
  y: number;
  label: string;
  value: string;
}

const W = 640;
const H = 220;
const PAD = { top: 16, right: 16, bottom: 28, left: 44 };

/** Nice round tick values covering [min, max]. */
function ticks(min: number, max: number, count = 4): number[] {
  if (min === max) { min = min * 0.9; max = max * 1.1 || 1; }
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.floor(min / step) * step; v <= max + step * 0.001; v += step) out.push(Math.round(v * 100) / 100);
  if (out[out.length - 1]! < max) out.push(out[out.length - 1]! + step);
  return out;
}

/**
 * Single-series progress line with a crosshair + tooltip on hover/touch.
 * Thin 2px line, 8px markers, recessive grid; the table under it is the
 * accessible view of the same numbers.
 */
export function LineChart({ points, unitLabel }: { points: ChartPoint[]; unitLabel: string }) {
  const svg = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);

  const geo = useMemo(() => {
    const ys = points.map((p) => p.y);
    const yTicks = ticks(Math.min(...ys), Math.max(...ys));
    const y0 = yTicks[0]!, y1 = yTicks[yTicks.length - 1]!;
    const t0 = points[0]!.t, t1 = points[points.length - 1]!.t;
    const x = (t: number) => PAD.left + (t1 === t0 ? 0.5 : (t - t0) / (t1 - t0)) * (W - PAD.left - PAD.right);
    const y = (v: number) => PAD.top + (1 - (v - y0) / (y1 - y0 || 1)) * (H - PAD.top - PAD.bottom);
    return { yTicks, x, y };
  }, [points]);

  if (!points.length) return null;
  const { yTicks, x, y } = geo;
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.y).toFixed(1)}`).join(" ");
  const first = points[0]!, last = points[points.length - 1]!;
  const h = hover == null ? null : points[hover]!;

  function onMove(clientX: number) {
    const r = svg.current?.getBoundingClientRect();
    if (!r) return;
    const px = ((clientX - r.left) / r.width) * W;
    let best = 0;
    points.forEach((p, i) => { if (Math.abs(x(p.t) - px) < Math.abs(x(points[best]!.t) - px)) best = i; });
    setHover(best);
  }

  return (
    <div className="relative">
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full touch-pan-y select-none" role="img"
        aria-label={`Progress chart, ${points.length} sessions, from ${first.value} to ${last.value}`}
        onMouseMove={(e) => onMove(e.clientX)} onMouseLeave={() => setHover(null)}
        onTouchStart={(e) => onMove(e.touches[0]!.clientX)} onTouchMove={(e) => onMove(e.touches[0]!.clientX)}>
        {yTicks.map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke="var(--color-line)" strokeWidth={1} />
            <text x={PAD.left - 8} y={y(v)} dy="0.32em" textAnchor="end" className="fill-ink-muted text-[11px] tabular-nums">{v}</text>
          </g>
        ))}
        <text x={PAD.left - 8} y={PAD.top - 6} textAnchor="end" className="fill-ink-muted text-[10px]">{unitLabel}</text>
        <text x={x(first.t)} y={H - 8} textAnchor={points.length > 1 ? "start" : "middle"} className="fill-ink-muted text-[11px]">{first.label}</text>
        {points.length > 1 && <text x={x(last.t)} y={H - 8} textAnchor="end" className="fill-ink-muted text-[11px]">{last.label}</text>}
        {h && <line x1={x(h.t)} x2={x(h.t)} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--color-line-strong)" strokeWidth={1} strokeDasharray="3 3" />}
        <path d={path} fill="none" stroke="var(--color-accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p, i) => (
          <circle key={i} cx={x(p.t)} cy={y(p.y)} r={hover === i ? 5 : 4} fill="var(--color-accent)" stroke="var(--color-surface)" strokeWidth={2} />
        ))}
      </svg>
      {h && (
        <div className="pointer-events-none absolute top-0 whitespace-nowrap rounded-md border border-line bg-surface px-2 py-1 text-xs shadow-sm"
          style={{ left: `${(x(h.t) / W) * 100}%`, transform: `translateX(${x(h.t) > W / 2 ? "-110%" : "10%"})` }}>
          <div className="text-ink-muted">{h.label}</div>
          <div className="font-semibold tabular-nums">{h.value}</div>
        </div>
      )}
    </div>
  );
}
