/**
 * Period tracker: turn logged days into periods, learn cycle and period
 * length, and predict the next period and fertile window.
 *
 * Every date here is a YYYY-MM-DD key in the person's own time zone; the app
 * works out "today" with toInputDate(now, tz). Predictions are estimates from
 * the person's own history (calendar method), not medical advice.
 */
import { addDaysToKey } from "./budget";
import { daysBetween } from "./travel";

export type PeriodFlow = "spotting" | "light" | "medium" | "heavy";

export interface PeriodDay {
  id: string;
  user_id: string;
  /** YYYY-MM-DD */
  day: string;
  /** null = no bleeding (symptoms or a note only). */
  flow: PeriodFlow | null;
  symptoms: string[];
  mood: string | null;
  notes: string | null;
}

export const PERIOD_FLOWS: readonly { value: PeriodFlow; label: string }[] = [
  { value: "spotting", label: "Spotting" },
  { value: "light", label: "Light" },
  { value: "medium", label: "Medium" },
  { value: "heavy", label: "Heavy" },
];

export const PERIOD_SYMPTOMS: readonly string[] = [
  "Cramps",
  "Headache",
  "Bloating",
  "Tender breasts",
  "Back pain",
  "Acne",
  "Tired",
  "Nausea",
  "Cravings",
  "Bad sleep",
];

export const PERIOD_MOODS: readonly { value: string; emoji: string; label: string }[] = [
  { value: "good", emoji: "😊", label: "Good" },
  { value: "calm", emoji: "😌", label: "Calm" },
  { value: "sad", emoji: "😢", label: "Sad" },
  { value: "irritable", emoji: "😤", label: "Irritable" },
  { value: "anxious", emoji: "😰", label: "Anxious" },
  { value: "low-energy", emoji: "😴", label: "Low energy" },
];

/** Used until someone has logged enough to learn their own numbers. */
export const DEFAULT_CYCLE_LENGTH = 28;
export const DEFAULT_PERIOD_LENGTH = 5;
/** Ovulation is about this many days before the next period. */
export const LUTEAL_DAYS = 14;
/** Cycles outside this range are treated as a missed log, not a real cycle. */
export const CYCLE_RANGE = { min: 15, max: 60 } as const;
/** Learn from this many recent cycles. */
const RECENT = 6;
/** Days without bleeding that can sit inside one period (a forgotten log). */
const MAX_GAP = 1;

export const isBleeding = (flow: PeriodFlow | null | undefined) => flow === "light" || flow === "medium" || flow === "heavy";

export interface Period {
  start: string;
  end: string;
  /** Days from start to end, inclusive. */
  length: number;
}

/** Group bleeding days into periods, oldest first. Spotting alone doesn't start one. */
export function findPeriods(days: readonly Pick<PeriodDay, "day" | "flow">[]): Period[] {
  const bleeding = [...new Set(days.filter((d) => isBleeding(d.flow)).map((d) => d.day))].sort();
  const out: Period[] = [];
  for (const day of bleeding) {
    const last = out[out.length - 1];
    const gap = last ? daysBetween(last.end, day) : null;
    if (last && gap !== null && gap <= MAX_GAP + 1) {
      last.end = day;
      last.length = daysBetween(last.start, day)! + 1;
    } else {
      out.push({ start: day, end: day, length: 1 });
    }
  }
  return out;
}

export interface CycleStats {
  cycleLength: number;
  periodLength: number;
  /** Real cycles the numbers came from (0 = defaults). */
  cycles: number;
  shortest: number | null;
  longest: number | null;
  /** Shortest and longest of the recent cycles are within 7 days. */
  regular: boolean | null;
}

/** Lengths of complete cycles (start to next start), oldest first, implausible ones dropped. */
export function cycleLengths(periods: readonly Period[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < periods.length; i++) {
    const len = daysBetween(periods[i - 1]!.start, periods[i]!.start)!;
    if (len >= CYCLE_RANGE.min && len <= CYCLE_RANGE.max) out.push(len);
  }
  return out;
}

export function cycleStats(periods: readonly Period[]): CycleStats {
  const lengths = cycleLengths(periods).slice(-RECENT);
  // The newest period may still be going, so only finished ones count for length.
  const finished = periods.slice(0, -1).slice(-RECENT).map((p) => p.length);
  const lastLen = periods[periods.length - 1]?.length;
  const periodSample = finished.length ? finished : lastLen && lastLen >= 3 ? [lastLen] : [];
  const mean = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);
  return {
    cycleLength: lengths.length ? mean(lengths) : DEFAULT_CYCLE_LENGTH,
    periodLength: periodSample.length ? Math.min(10, mean(periodSample)) : DEFAULT_PERIOD_LENGTH,
    cycles: lengths.length,
    shortest: lengths.length ? Math.min(...lengths) : null,
    longest: lengths.length ? Math.max(...lengths) : null,
    regular: lengths.length >= 3 ? Math.max(...lengths) - Math.min(...lengths) <= 7 : null,
  };
}

export type CyclePhase = "period" | "follicular" | "fertile" | "ovulation" | "luteal" | "late";

export interface CycleNow {
  /** Start of the current cycle (the latest period that has begun). */
  cycleStart: string;
  /** 1 on the first day of the period. */
  cycleDay: number;
  phase: CyclePhase;
  /** Expected start of the next period. */
  nextStart: string;
  /** Days until nextStart (0 = today); negative means late. */
  daysUntilNext: number;
  ovulation: string;
  fertileStart: string;
  fertileEnd: string;
}

/** Where today sits in the cycle. null until a period has been logged. */
export function cycleNow(periods: readonly Period[], today: string, stats: CycleStats): CycleNow | null {
  const started = periods.filter((p) => p.start <= today);
  const last = started[started.length - 1];
  if (!last) return null;
  const nextStart = addDaysToKey(last.start, stats.cycleLength);
  const ovulation = addDaysToKey(nextStart, -LUTEAL_DAYS);
  const fertileStart = addDaysToKey(ovulation, -5);
  const fertileEnd = addDaysToKey(ovulation, 1);
  const daysUntilNext = daysBetween(today, nextStart)!;
  // A period that ended a day ago still counts if today might be a skipped log.
  const onPeriod = today <= last.end || (daysBetween(last.end, today)! <= MAX_GAP && last.length < stats.periodLength);
  const phase: CyclePhase = onPeriod
    ? "period"
    : daysUntilNext < 0
      ? "late"
      : today === ovulation
        ? "ovulation"
        : today >= fertileStart && today <= fertileEnd
          ? "fertile"
          : today < fertileStart
            ? "follicular"
            : "luteal";
  return {
    cycleStart: last.start,
    cycleDay: daysBetween(last.start, today)! + 1,
    phase,
    nextStart,
    daysUntilNext,
    ovulation,
    fertileStart,
    fertileEnd,
  };
}

export type DayMark = "period" | "spotting" | "predicted" | "fertile" | "ovulation";

/**
 * What to shade on each day from `from` to `to` (inclusive): logged days as
 * they were logged, then predicted periods, fertile windows and ovulation for
 * the current cycle and the ones after it. Predictions only fill days after
 * today. A late period is predicted to start tomorrow.
 */
export function cycleMarks(
  days: readonly Pick<PeriodDay, "day" | "flow">[],
  today: string,
  from: string,
  to: string,
  stats: CycleStats = cycleStats(findPeriods(days)),
): Map<string, DayMark> {
  const marks = new Map<string, DayMark>();
  const set = (day: string, m: DayMark) => {
    if (day >= from && day <= to && !marks.has(day)) marks.set(day, m);
  };
  const periods = findPeriods(days);
  for (const d of days) {
    if (isBleeding(d.flow)) set(d.day, "period");
    else if (d.flow === "spotting") set(d.day, "spotting");
  }
  const now = cycleNow(periods, today, stats);
  if (!now) return marks;

  // Cycle starts from the current one forward, until past the range.
  let start = now.cycleStart;
  for (let guard = 0; guard < 60 && start <= to; guard++) {
    let next = addDaysToKey(start, stats.cycleLength);
    if (next <= today) next = addDaysToKey(today, 1); // late: assume it starts tomorrow
    const ovulation = addDaysToKey(next, -LUTEAL_DAYS);
    const future = (day: string) => day > today;
    if (start !== now.cycleStart) {
      for (let i = 0; i < stats.periodLength; i++) {
        const day = addDaysToKey(start, i);
        if (future(day)) set(day, "predicted");
      }
    }
    if (ovulation > start) {
      if (future(ovulation) || ovulation === today) set(ovulation, "ovulation");
      for (let i = -5; i <= 1; i++) {
        const day = addDaysToKey(ovulation, i);
        if (day > start && (future(day) || day === today)) set(day, "fertile");
      }
    }
    start = next;
  }
  return marks;
}

/** Weeks (rows of 7 YYYY-MM-DD keys) covering a month, given as YYYY-MM. */
export function monthWeeks(month: string, weekStart: number): string[][] {
  const first = `${month}-01`;
  const [y, m] = month.split("-").map(Number) as [number, number];
  const dow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  let cursor = addDaysToKey(first, -((dow - weekStart + 7) % 7));
  const last = `${month}-${String(lastDay).padStart(2, "0")}`;
  const weeks: string[][] = [];
  while (cursor <= last) {
    const week: string[] = [];
    for (let i = 0; i < 7; i++) {
      week.push(cursor);
      cursor = addDaysToKey(cursor, 1);
    }
    weeks.push(week);
  }
  return weeks;
}

/** Move a YYYY-MM month by `delta` months. */
export function shiftCycleMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const t = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** "Dec 28" style label for a YYYY-MM-DD key (adds the year when it isn't `thisYear`). */
export function shortDay(day: string, thisYear?: string): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const label = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
    ...(thisYear && String(y) !== thisYear ? { year: "numeric" } : {}),
  });
  return label;
}

/** Most logged symptoms since `since` (inclusive), most common first. */
export function topSymptoms(days: readonly Pick<PeriodDay, "day" | "symptoms">[], since: string, limit = 3) {
  const counts = new Map<string, number>();
  for (const d of days) if (d.day >= since) for (const s of d.symptoms) counts.set(s, (counts.get(s) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit).map(([name, count]) => ({ name, count }));
}

/** A blank entry for a day, for the editor. */
export function emptyPeriodDay(day: string): Omit<PeriodDay, "id" | "user_id"> {
  return { day, flow: null, symptoms: [], mood: null, notes: null };
}

/** True when an entry has nothing in it (saving it should delete the row). */
export function isEmptyPeriodDay(d: Pick<PeriodDay, "flow" | "symptoms" | "mood" | "notes">): boolean {
  return !d.flow && d.symptoms.length === 0 && !d.mood && !(d.notes ?? "").trim();
}
