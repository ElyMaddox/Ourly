"use client";
import {
  addDaysToKey,
  cycleLengths,
  cycleMarks,
  cycleNow,
  cycleStats,
  daysBetween,
  emptyPeriodDay,
  findPeriods,
  isBleeding,
  monthLabel,
  monthWeeks,
  PERIOD_FLOWS,
  PERIOD_MOODS,
  PERIOD_SYMPTOMS,
  shiftCycleMonth,
  shortDay,
  toInputDate,
  topSymptoms,
  type CycleNow,
  type DayMark,
  type PeriodDay,
  type PeriodFlow,
} from "@ourly/core";
import { PeriodNotSetUpError, usePeriodDays, usePeriodMutations, type PeriodEntry } from "@ourly/data";
import { useMemo, useState } from "react";
import { useAppData } from "@/lib/useAppData";

// Fixed across themes, like event type colors.
const ROSE = "#d9466f";
const TEAL = "#2a9187";
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const PHASE_LABEL: Record<CycleNow["phase"], string> = {
  period: "Period",
  follicular: "Before ovulation",
  fertile: "Fertile window",
  ovulation: "Likely ovulation day",
  luteal: "After ovulation",
  late: "Period is late",
};

function markStyle(mark: DayMark | undefined): React.CSSProperties {
  switch (mark) {
    case "period": return { background: ROSE, color: "#fff" };
    case "spotting": return { boxShadow: `inset 0 0 0 2px ${ROSE}` };
    case "predicted": return { background: `color-mix(in srgb, ${ROSE} 14%, transparent)`, outline: `1.5px dashed ${ROSE}`, outlineOffset: "-3px" };
    case "fertile": return { background: `color-mix(in srgb, ${TEAL} 16%, transparent)` };
    case "ovulation": return { background: `color-mix(in srgb, ${TEAL} 16%, transparent)`, boxShadow: `inset 0 0 0 2px ${TEAL}` };
    default: return {};
  }
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Private period tracker: log days, see the cycle and predictions. */
export default function PeriodPage() {
  const app = useAppData();
  const q = usePeriodDays(!!app.me);
  const notSetUp = q.error instanceof PeriodNotSetUpError;

  return (
    <div className="mx-auto h-full max-w-2xl space-y-4 overflow-y-auto p-4 pb-28">
      <div className="flex flex-wrap items-baseline gap-2">
        <h1 className="font-display text-2xl font-bold tracking-tight">Period</h1>
        <span className="text-sm text-ink-muted">🔒 Only you can see this. It isn't shared with your family.</span>
      </div>
      {notSetUp ? (
        <section className="card space-y-2 p-4 text-sm">
          <h2>Almost ready</h2>
          <p className="text-ink-muted">
            The period tracker needs a one-time database update. Run{" "}
            <code className="break-all font-mono">supabase/migrations/20261211230000_period_tracker.sql</code> in the Supabase SQL
            Editor, then reload this page.
          </p>
        </section>
      ) : q.error ? (
        <p className="rounded-md bg-red-50 p-2 text-sm text-red-700">{q.error.message}</p>
      ) : !app.me || q.isLoading ? (
        <p className="text-sm text-ink-muted">Loading…</p>
      ) : (
        <Tracker days={q.data ?? []} today={toInputDate(new Date(), app.tz)} weekStart={app.weekStart} />
      )}
    </div>
  );
}

function Tracker({ days, today, weekStart }: { days: PeriodDay[]; today: string; weekStart: number }) {
  const { save } = usePeriodMutations();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState(today);
  const [error, setError] = useState<string | null>(null);
  // Bumped when a day changes outside the editor, so the editor reloads it.
  const [rev, setRev] = useState(0);

  const byDay = useMemo(() => new Map(days.map((d) => [d.day, d])), [days]);
  const periods = useMemo(() => findPeriods(days), [days]);
  const stats = useMemo(() => cycleStats(periods), [periods]);
  const now = useMemo(() => cycleNow(periods, today, stats), [periods, today, stats]);
  const weeks = useMemo(() => monthWeeks(month, weekStart), [month, weekStart]);
  const marks = useMemo(
    () => cycleMarks(days, today, weeks[0]![0]!, weeks[weeks.length - 1]![6]!, stats),
    [days, today, weeks, stats],
  );

  const put = (entry: PeriodEntry) => {
    setError(null);
    save.mutate(entry, { onError: (e) => setError(e instanceof Error ? e.message : String(e)) });
  };
  const entryFor = (day: string): PeriodEntry => {
    const d = byDay.get(day);
    return d ? { day, flow: d.flow, symptoms: d.symptoms, mood: d.mood, notes: d.notes } : emptyPeriodDay(day);
  };
  const thisYear = today.slice(0, 4);
  const todayEntry = byDay.get(today);

  return (
    <>
      {error && <p role="alert" className="rounded-md bg-red-50 p-2 text-sm text-red-700">{error}</p>}
      <StatusCard now={now} today={today} thisYear={thisYear} cycleLength={stats.cycleLength}
        onPeriodToday={isBleeding(todayEntry?.flow) ? undefined : () => { put({ ...entryFor(today), flow: "medium" }); setRev((r) => r + 1); setSelected(today); setMonth(today.slice(0, 7)); }} />

      <section className="card p-3 sm:p-4">
        <div className="mx-auto mb-2 flex max-w-md items-center gap-2">
          <button className="btn-ghost" aria-label="Previous month" onClick={() => setMonth(shiftCycleMonth(month, -1))}>‹</button>
          <h2 className="min-w-36 text-center">{monthLabel(`${month}-01`)}</h2>
          <button className="btn-ghost" aria-label="Next month" onClick={() => setMonth(shiftCycleMonth(month, 1))}>›</button>
          {month !== today.slice(0, 7) && (
            <button className="btn-ghost ml-auto text-sm" onClick={() => { setMonth(today.slice(0, 7)); setSelected(today); }}>Today</button>
          )}
        </div>
        <div className="mx-auto grid max-w-md grid-cols-7 gap-1 text-center" role="grid" aria-label="Cycle calendar">
          {Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="pb-1 text-xs font-medium text-ink-muted" role="columnheader">{WEEKDAYS[(i + weekStart) % 7]}</div>
          ))}
          {weeks.flat().map((day) => {
            const mark = marks.get(day);
            const logged = byDay.get(day);
            const inMonth = day.startsWith(month);
            const hasNote = !!logged && (logged.symptoms.length > 0 || !!logged.mood || !!logged.notes);
            return (
              <button key={day} role="gridcell" onClick={() => setSelected(day)} aria-selected={day === selected}
                aria-label={`${shortDay(day, thisYear)}${mark ? `, ${mark}` : ""}${hasNote ? ", has notes" : ""}`}
                className={`relative flex aspect-square items-center justify-center rounded-full text-sm sm:text-base ${inMonth ? "" : "opacity-40"} ${day === selected ? "ring-2 ring-ink ring-offset-2 ring-offset-surface" : ""} ${day === today && mark !== "period" ? "font-bold text-accent" : ""}`}
                style={markStyle(mark)}>
                {Number(day.slice(8))}
                {hasNote && <span className="absolute bottom-1 h-1 w-1 rounded-full" style={{ background: mark === "period" ? "#fff" : "currentColor" }} />}
              </button>
            );
          })}
        </div>
        <Legend />
      </section>

      <DayEditor key={`${selected}:${rev}`} entry={entryFor(selected)} label={selected === today ? "Today" : shortDay(selected, thisYear)}
        future={selected > today} onSave={put} />

      <StatsCard days={days} today={today} thisYear={thisYear} />
    </>
  );
}

function StatusCard({ now, today, thisYear, cycleLength, onPeriodToday }: {
  now: CycleNow | null; today: string; thisYear: string; cycleLength: number; onPeriodToday?: () => void;
}) {
  return (
    <section className="card flex flex-wrap items-center gap-4 p-4">
      {now ? (
        <>
          <div className="flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-full text-center"
            style={{ background: `conic-gradient(${now.phase === "period" || now.phase === "late" ? ROSE : TEAL} ${Math.min(1, now.cycleDay / cycleLength) * 360}deg, color-mix(in srgb, var(--color-ink) 8%, transparent) 0)` }}>
            <div className="flex h-16 w-16 flex-col items-center justify-center rounded-full bg-surface">
              <span className="text-[10px] uppercase tracking-wide text-ink-muted">Day</span>
              <span className="font-display text-2xl font-bold leading-none">{now.cycleDay}</span>
            </div>
          </div>
          <div className="min-w-[11rem] flex-1 space-y-0.5">
            <p className="font-semibold" style={{ color: now.phase === "late" || now.phase === "period" ? ROSE : undefined }}>{PHASE_LABEL[now.phase]}</p>
            <p className="text-sm text-ink-muted">
              {now.daysUntilNext < 0
                ? `Expected ${shortDay(now.nextStart, thisYear)}, ${plural(-now.daysUntilNext, "day")} ago.`
                : now.daysUntilNext === 0
                  ? "Next period expected today."
                  : `Next period in about ${plural(now.daysUntilNext, "day")} (${shortDay(now.nextStart, thisYear)}).`}
            </p>
            {now.phase !== "late" && now.fertileEnd >= today && (
              <p className="text-sm text-ink-muted">Fertile window {shortDay(now.fertileStart, thisYear)} – {shortDay(now.fertileEnd, thisYear)}.</p>
            )}
          </div>
        </>
      ) : (
        <p className="min-w-0 flex-1 text-sm text-ink-muted">
          Log the days of your last period to see your cycle day and when the next one is due. Predictions get better with each period you log.
        </p>
      )}
      {onPeriodToday && <button className="btn-primary max-sm:w-full" style={{ background: ROSE }} onClick={onPeriodToday}>Period started today</button>}
    </section>
  );
}

function Legend() {
  const items: [DayMark, string][] = [["period", "Period"], ["spotting", "Spotting"], ["predicted", "Predicted"], ["fertile", "Fertile"], ["ovulation", "Ovulation"]];
  return (
    <div className="mx-auto mt-3 flex max-w-md flex-wrap justify-center gap-x-3 gap-y-1 text-xs text-ink-muted">
      {items.map(([m, label]) => (
        <span key={m} className="flex items-center gap-1.5"><span className="inline-block h-3.5 w-3.5 rounded-full" style={markStyle(m)} />{label}</span>
      ))}
    </div>
  );
}

function Chip({ on, onClick, children, color }: { on: boolean; onClick: () => void; children: React.ReactNode; color?: string }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={`rounded-full border px-3 py-1 text-sm ${on ? "font-semibold" : "border-line-strong text-ink-muted hover:bg-surface-muted"}`}
      style={on ? { borderColor: color ?? "var(--color-accent)", background: `color-mix(in srgb, ${color ?? "var(--color-accent)"} 14%, transparent)`, color: "var(--color-ink)" } : undefined}>
      {children}
    </button>
  );
}

function DayEditor({ entry, label, future, onSave }: { entry: PeriodEntry; label: string; future: boolean; onSave: (e: PeriodEntry) => void }) {
  // Local copy so quick taps build on each other before the save lands.
  const [draft, setDraft] = useState(entry);
  const change = (patch: Partial<PeriodEntry>) => {
    const next = { ...draft, ...patch, notes: (patch.notes !== undefined ? patch.notes : draft.notes)?.trim() || null };
    setDraft({ ...draft, ...patch });
    onSave(next);
  };
  const toggleSymptom = (s: string) =>
    change({ symptoms: draft.symptoms.includes(s) ? draft.symptoms.filter((x) => x !== s) : [...draft.symptoms, s] });
  const empty = !draft.flow && !draft.symptoms.length && !draft.mood && !draft.notes?.trim();

  return (
    <section className="card space-y-3 p-4" aria-label={`Log for ${label}`}>
      <div className="flex items-center gap-2">
        <h2>{label}</h2>
        {future && <span className="text-xs text-ink-muted">in the future</span>}
        {!empty && <button className="btn-ghost ml-auto text-xs text-ink-muted" onClick={() => change({ flow: null, symptoms: [], mood: null, notes: null })}>Clear day</button>}
      </div>
      <div>
        <p className="label">Flow</p>
        <div className="flex flex-wrap gap-1.5">
          <Chip on={!draft.flow} onClick={() => change({ flow: null })}>None</Chip>
          {PERIOD_FLOWS.map((f) => (
            <Chip key={f.value} color={ROSE} on={draft.flow === f.value} onClick={() => change({ flow: draft.flow === f.value ? null : (f.value as PeriodFlow) })}>
              {f.label}
            </Chip>
          ))}
        </div>
      </div>
      <div>
        <p className="label">Symptoms</p>
        <div className="flex flex-wrap gap-1.5">
          {PERIOD_SYMPTOMS.map((s) => <Chip key={s} on={draft.symptoms.includes(s)} onClick={() => toggleSymptom(s)}>{s}</Chip>)}
        </div>
      </div>
      <div>
        <p className="label">Mood</p>
        <div className="flex flex-wrap gap-1.5">
          {PERIOD_MOODS.map((m) => (
            <Chip key={m.value} on={draft.mood === m.value} onClick={() => change({ mood: draft.mood === m.value ? null : m.value })}>{m.emoji} {m.label}</Chip>
          ))}
        </div>
      </div>
      <div>
        <label className="label" htmlFor="period-notes">Notes</label>
        <textarea id="period-notes" className="input min-h-16" maxLength={2000} value={draft.notes ?? ""} placeholder="Anything worth remembering"
          onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
          onBlur={() => { if ((draft.notes?.trim() || null) !== (entry.notes ?? null)) change({}); }} />
      </div>
    </section>
  );
}

function StatsCard({ days, today, thisYear }: { days: PeriodDay[]; today: string; thisYear: string }) {
  const periods = findPeriods(days);
  const stats = cycleStats(periods);
  const lengths = cycleLengths(periods);
  const symptoms = topSymptoms(days, addDaysToKey(today, -90));
  if (!periods.length) return null;
  const history = [...periods].reverse().slice(0, 12);

  return (
    <section className="card space-y-3 p-4">
      <h2>Your cycle</h2>
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <Stat label="Cycle length" value={stats.cycles ? `${stats.cycleLength} days` : "—"} hint={stats.cycles ? `avg of ${plural(stats.cycles, "cycle")}` : "using 28 days for now"} />
        <Stat label="Period length" value={`${stats.periodLength} days`} hint="average" />
        <Stat label="Range" value={stats.shortest !== null ? `${stats.shortest}–${stats.longest} days` : "—"} hint="shortest to longest" />
        <Stat label="Regular" value={stats.regular === null ? "—" : stats.regular ? "Yes" : "Varies"} hint={stats.regular === null ? "needs 3 cycles" : "within 7 days"} />
      </dl>
      {symptoms.length > 0 && (
        <p className="text-sm text-ink-muted">Most logged in the last 90 days: {symptoms.map((s) => `${s.name} (${s.count})`).join(", ")}.</p>
      )}
      <div>
        <h3 className="label">Past periods</h3>
        <ul className="divide-y divide-line text-sm">
          {history.map((p) => {
            const i = periods.indexOf(p);
            const next = periods[i + 1];
            const cycle = next ? daysBetween(p.start, next.start) : null;
            return (
              <li key={p.start} className="flex flex-wrap items-center gap-x-3 py-1.5">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: ROSE }} />
                <span className="font-medium">{shortDay(p.start, thisYear)}{p.end !== p.start && ` – ${shortDay(p.end, thisYear)}`}</span>
                <span className="text-ink-muted">{plural(p.length, "day")}</span>
                {cycle !== null && <span className="ml-auto text-ink-muted">{cycle}-day cycle{lengths.includes(cycle) ? "" : " (not counted)"}</span>}
              </li>
            );
          })}
        </ul>
      </div>
      <p className="text-xs text-ink-muted">Predictions are estimates from your own history. They aren't medical advice and shouldn't be used as birth control.</p>
    </section>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div>
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="font-display text-lg font-semibold">{value}</dd>
      <dd className="text-xs text-ink-muted">{hint}</dd>
    </div>
  );
}
