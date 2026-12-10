/**
 * Single-series line chart with a crosshair and tooltip while touching, the
 * same chart as the website's (Gym progress, Budget net worth).
 */
import { useMemo, useState } from "react";
import { View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Svg, { Circle, Line, Path, Text as SvgText } from "react-native-svg";
import { fonts, useColors } from "@/lib/theme";
import { Text } from "./ui";

export interface ChartPoint {
  t: number;
  y: number;
  label: string;
  value: string;
}

const H = 220;
const PAD = { top: 18, right: 14, bottom: 28, left: 46 };

/** Nice round tick values covering [min, max]. */
function ticks(min: number, max: number, count = 4): number[] {
  if (min === max) {
    min = min * 0.9;
    max = max * 1.1 || 1;
  }
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.floor(min / step) * step; v <= max + step * 0.001; v += step) out.push(Math.round(v * 100) / 100);
  if (out[out.length - 1]! < max) out.push(out[out.length - 1]! + step);
  return out;
}

export function LineChart({ points, unitLabel, formatTick }: { points: ChartPoint[]; unitLabel: string; formatTick?: (v: number) => string }) {
  const c = useColors();
  const [W, setW] = useState(320);
  const [hover, setHover] = useState<number | null>(null);

  const geo = useMemo(() => {
    const ys = points.map((p) => p.y);
    const yTicks = ticks(Math.min(...ys), Math.max(...ys));
    const y0 = yTicks[0]!;
    const y1 = yTicks[yTicks.length - 1]!;
    const t0 = points[0]?.t ?? 0;
    const t1 = points[points.length - 1]?.t ?? 0;
    const x = (t: number) => PAD.left + (t1 === t0 ? 0.5 : (t - t0) / (t1 - t0)) * (W - PAD.left - PAD.right);
    const y = (v: number) => PAD.top + (1 - (v - y0) / (y1 - y0 || 1)) * (H - PAD.top - PAD.bottom);
    return { yTicks, x, y };
  }, [points, W]);

  if (!points.length) return null;
  const { yTicks, x, y } = geo;
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.y).toFixed(1)}`).join(" ");
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const h = hover == null ? null : points[hover];

  const nearest = (px: number) => {
    let best = 0;
    points.forEach((p, i) => {
      if (Math.abs(x(p.t) - px) < Math.abs(x(points[best]!.t) - px)) best = i;
    });
    setHover(best);
  };
  const touch = Gesture.Pan()
    .minDistance(0)
    .activeOffsetX([-4, 4])
    .failOffsetY([-12, 12])
    .runOnJS(true)
    .onBegin((e) => nearest(e.x))
    .onUpdate((e) => nearest(e.x))
    .onFinalize(() => setHover(null));
  const label = { fontSize: 11, fill: c.inkMuted, fontFamily: fonts.regular };

  return (
    <GestureDetector gesture={touch}>
      <View
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Chart, ${points.length} points, from ${first.value} to ${last.value}`}
      >
        <Svg width={W} height={H}>
          {yTicks.map((v) => (
            <Line key={`l${v}`} x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke={c.line} strokeWidth={1} />
          ))}
          {yTicks.map((v) => (
            <SvgText key={`t${v}`} x={PAD.left - 6} y={y(v) + 4} textAnchor="end" {...label}>
              {formatTick ? formatTick(v) : String(v)}
            </SvgText>
          ))}
          <SvgText x={PAD.left - 6} y={PAD.top - 7} textAnchor="end" {...label} fontSize={10}>
            {unitLabel}
          </SvgText>
          <SvgText x={x(first.t)} y={H - 8} textAnchor={points.length > 1 ? "start" : "middle"} {...label}>
            {first.label}
          </SvgText>
          {points.length > 1 && (
            <SvgText x={x(last.t)} y={H - 8} textAnchor="end" {...label}>
              {last.label}
            </SvgText>
          )}
          {h && <Line x1={x(h.t)} x2={x(h.t)} y1={PAD.top} y2={H - PAD.bottom} stroke={c.lineStrong} strokeWidth={1} strokeDasharray="3 3" />}
          <Path d={path} fill="none" stroke={c.accent} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {points.map((p, i) => (
            <Circle key={i} cx={x(p.t)} cy={y(p.y)} r={hover === i ? 5 : points.length > 40 ? 2 : 4} fill={c.accent} stroke={c.surface} strokeWidth={2} />
          ))}
        </Svg>
        {h && (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              top: 0,
              left: x(h.t) > W / 2 ? undefined : x(h.t) + 8,
              right: x(h.t) > W / 2 ? W - x(h.t) + 8 : undefined,
              backgroundColor: c.surface,
              borderColor: c.line,
              borderWidth: 1,
              borderRadius: 6,
              paddingHorizontal: 8,
              paddingVertical: 4,
            }}
          >
            <Text tone="muted" size={11}>
              {h.label}
            </Text>
            <Text weight="semibold" size={12} style={{ fontVariant: ["tabular-nums"] }}>
              {h.value}
            </Text>
          </View>
        )}
      </View>
    </GestureDetector>
  );
}
