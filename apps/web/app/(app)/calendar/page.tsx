"use client";
import {
  daysFrom,
  formatDate,
  formatTime,
  localTimeZone,
  isOnShownCalendars,
  monthGrid,
  startOfWeek,
  stepAnchor,
  viewRange,
  type CalendarView,
  type ItemWithLinks,
  type Occurrence,
} from "@ourly/core";
import { editSeries, keys, setCompleted, updateItem, updateMyProfile, useClient, useOccurrences } from "@ourly/data";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ItemEditor, type EditorTarget } from "@/components/ItemEditor";
import { MonthGrid } from "@/components/MonthGrid";
import { TimeGrid } from "@/components/TimeGrid";
import { SearchDialog } from "@/components/SearchDialog";
import { TodoPanel } from "@/components/TodoPanel";
import { useToast } from "@/components/Toast";
import { useAppData } from "@/lib/useAppData";

/** Calendar and to-dos on one page: the calendar on the left, the to-do list beside it. */
export default function PlannerPage() {
  const app = useAppData();
  const sb = useClient();
  const qc = useQueryClient();
  const toast = useToast();
  const [view, setView] = useState<CalendarView>("week");
  const [anchor, setAnchor] = useState(() => new Date());
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  // Remember which calendars are switched off on this device.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("ourly.hiddenCalendars") ?? "[]");
      if (Array.isArray(saved)) setHidden(new Set(saved.filter((x) => typeof x === "string")));
    } catch {}
  }, []);
  const toggleCalendar = (id: string) =>
    setHidden((h) => {
      const n = new Set(h);
      if (n.has(id)) n.delete(id); else n.add(id);
      localStorage.setItem("ourly.hiddenCalendars", JSON.stringify([...n]));
      return n;
    });
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [searching, setSearching] = useState(false);
  // Phones show one at a time (calendar or to-dos); wider screens show both side by side.
  const [showTodos, setShowTodos] = useState(true);

  // Phones start on the day view; the week grid is too narrow there.
  useEffect(() => {
    if (window.matchMedia("(max-width: 640px)").matches) {
      setView("day");
      setShowTodos(false);
    }
  }, []);

  const { tz, weekStart } = app;
  const range = useMemo(() => viewRange(view, anchor, weekStart, tz), [view, anchor, weekStart, tz]);
  const { occurrences, isLoading } = useOccurrences(range);

  const visible = useMemo(
    () =>
      occurrences.filter((o) => {
        if (o.item.parent_id) return false; // subtasks live under their parent
        return isOnShownCalendars(o.item.calendar_ids, hidden, app.personalCalendar?.id);
      }),
    [occurrences, hidden, app.personalCalendar],
  );
  const showTask = useCallback(
    (item: ItemWithLinks) => isOnShownCalendars(item.calendar_ids, hidden, app.personalCalendar?.id),
    [hidden, app.personalCalendar],
  );

  const unknownTypes = useMemo(() => {
    const names = new Set<string>();
    for (const o of visible) {
      const c = app.colorFor(o.item.type_id);
      if (c.unknown) names.add(c.type?.name ?? "an unknown type");
    }
    return [...names];
  }, [visible, app]);

  const title = useMemo(() => {
    if (view === "month") return formatDate(anchor, tz, { month: "long", year: "numeric" });
    if (view === "day") return formatDate(anchor, tz, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
    const start = startOfWeek(anchor, weekStart, tz);
    const end = daysFrom(start, 7, tz)[6]!;
    const sameMonth = formatDate(start, tz, { month: "short" }) === formatDate(end, tz, { month: "short" });
    const left = formatDate(start, tz, { month: "short", day: "numeric" });
    const right = sameMonth ? formatDate(end, tz, { day: "numeric" }) : formatDate(end, tz, { month: "short", day: "numeric" });
    return `${left} – ${right}, ${formatDate(end, tz, { year: "numeric" })}`;
  }, [view, anchor, tz, weekStart]);

  const toggleDone = async (occ: Occurrence) => {
    try {
      await setCompleted(sb, occ.item, !occ.completedAt, occ.recurring ? occ.originalStart : undefined);
    } catch (e) {
      toast.fail(occ.completedAt ? "un-check it" : "check it off", e);
    } finally {
      await qc.invalidateQueries({ queryKey: ["items"] });
    }
  };
  // Dragging a block: a one-off item just moves; a repeating one moves only that occurrence.
  const move = async (occ: Occurrence, start: Date, end: Date) => {
    try {
      const times = { start_at: start.toISOString(), end_at: end.toISOString() };
      if (occ.recurring) await editSeries(sb, { item: occ.item, originalStart: occ.originalStart, mode: "this", changes: times });
      else await updateItem(sb, occ.item.id, times);
    } catch (e) {
      toast.fail("move it", e);
      throw e; // lets the grid put the block back
    } finally {
      await qc.invalidateQueries({ queryKey: ["items"] });
    }
  };
  // Keyboard: T today, ←/→ (or J/K) previous/next, D/W/M view, N new item, / search.
  useEffect(() => {
    if (editor || searching) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.getAttribute("role") === "slider")) return;
      const key = e.key.toLowerCase();
      if (key === "t") setAnchor(new Date());
      else if (key === "arrowleft" || key === "j") setAnchor((a) => stepAnchor(view, a, -1, tz));
      else if (key === "arrowright" || key === "k") setAnchor((a) => stepAnchor(view, a, 1, tz));
      else if (key === "d") setView("day");
      else if (key === "w") setView("week");
      else if (key === "m") setView("month");
      else if (key === "n") setEditor({ mode: "create" });
      else if (key === "/") setSearching(true);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editor, searching, view, tz]);

  // A search result: show its day on the calendar, then open it.
  const pickResult = (item: ItemWithLinks) => {
    setSearching(false);
    const at = item.start_at ?? item.due_at;
    if (at) setAnchor(new Date(at));
    setEditor({ mode: "edit", item });
  };

  const open = (occ: Occurrence) => setEditor({ mode: "edit", item: occ.item, occurrence: occ });
  const create = (start: Date, end: Date, allDay: boolean) => setEditor({ mode: "create", start, end, allDay });

  const days =
    view === "week" ? daysFrom(startOfWeek(anchor, weekStart, tz), 7, tz) : view === "day" ? daysFrom(anchor, 1, tz) : [];

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <button className="btn" title="Today (T)" onClick={() => setAnchor(new Date())}>Today</button>
        <div className="flex">
          <button className="btn-ghost" aria-label="Previous" title="Previous (←)" onClick={() => setAnchor(stepAnchor(view, anchor, -1, tz))}>‹</button>
          <button className="btn-ghost" aria-label="Next" title="Next (→)" onClick={() => setAnchor(stepAnchor(view, anchor, 1, tz))}>›</button>
        </div>
        <h1 className="text-base font-semibold sm:text-lg" aria-live="polite">{title}</h1>
        {isLoading && <span className="text-xs text-ink-muted">Loading…</span>}
        <div className="ml-auto flex items-center gap-2">
          <div className="inline-flex rounded-md border border-line-strong p-0.5 text-sm">
            {(["day", "week", "month"] as const).map((v) => (
              <button key={v} onClick={() => setView(v)} aria-pressed={view === v} title={`${v[0]!.toUpperCase()}${v.slice(1)} view (${v[0]!.toUpperCase()})`}
                className={`rounded px-2.5 py-1 capitalize ${view === v ? "bg-accent text-on-accent" : "text-ink-muted"}`}>{v}</button>
            ))}
          </div>
          <button className={showTodos ? "btn border-accent bg-accent-soft text-accent" : "btn"} aria-pressed={showTodos}
            onClick={() => setShowTodos((v) => !v)}>To-dos</button>
          <button className="btn" title="Search (/)" aria-label="Search" onClick={() => setSearching(true)}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
              <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
            </svg>
          </button>
          <button className="btn-primary" title="New item (N)" onClick={() => setEditor({ mode: "create" })}>+ New</button>
        </div>
      </div>

      {app.calendars.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-3 py-1.5 text-xs">
          <span className="text-ink-muted">Show:</span>
          {app.calendars.map((c) => {
            const on = !hidden.has(c.id);
            return (
              <button key={c.id}
                onClick={() => toggleCalendar(c.id)} aria-pressed={on}
                className={`rounded-full border px-2 py-0.5 ${on ? "border-accent bg-accent-soft text-accent" : "border-line-strong text-ink-muted"}`}>
                {c.kind === "family" ? "👪 " : ""}{c.name}
              </button>
            );
          })}
        </div>
      )}

      <TimeZoneNotice app={app} />

      {unknownTypes.length > 0 && (
        <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-900">
          <span>⚠ Some items use event types you don&apos;t have ({unknownTypes.join(", ")}), so they show grey.</span>
          <Link href="/settings" className="font-medium underline">Pick colors</Link>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <div className={`min-w-0 flex-1 ${showTodos ? "max-sm:hidden" : ""}`}>
        {view === "month" ? (
          <MonthGrid grid={monthGrid(anchor, weekStart, tz)} anchor={anchor} occurrences={visible} app={app}
            onPickDay={(d) => { setAnchor(d); setView(window.matchMedia("(max-width: 640px)").matches ? "day" : "week"); }}
            onOpen={open} onToggleDone={toggleDone} />
        ) : (
          <TimeGrid key={view} days={days} occurrences={visible} app={app} detailed={view === "day"}
            onCreate={create} onOpen={open} onToggleDone={toggleDone} onMove={move} />
        )}
        </div>
        {showTodos && (
          <aside className="w-full shrink-0 border-l border-line bg-surface-muted/40 sm:w-80 lg:w-96" aria-label="To-dos">
            <TodoPanel app={app} onEdit={setEditor} show={showTask} />
          </aside>
        )}
      </div>

      {searching && <SearchDialog app={app} onPick={pickResult} onClose={() => setSearching(false)} />}
      {editor && <ItemEditor target={editor} app={app} onClose={() => setEditor(null)} />}
    </div>
  );
}

/** Offers to switch the profile's time zone when this device is somewhere else. */
function TimeZoneNotice({ app }: { app: ReturnType<typeof useAppData> }) {
  const sb = useClient();
  const qc = useQueryClient();
  const toast = useToast();
  const [device, setDevice] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    const tz = localTimeZone();
    setDevice(tz);
    setDismissed(localStorage.getItem("ourly.tzDismissed") === tz);
  }, []);
  const me = app.me;
  if (!me || !device || dismissed || device === me.time_zone) return null;
  // Compare offsets: zones with the same clock right now (e.g. two names for one place) aren't worth a prompt.
  const now = new Date();
  if (formatTime(now, device) === formatTime(now, me.time_zone)) return null;
  const city = (tz: string) => tz.split("/").pop()!.replace(/_/g, " ");
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-sky-200 bg-sky-50 px-3 py-1.5 text-xs text-sky-900">
      <span>
        Ourly shows {city(me.time_zone)} time ({formatTime(now, me.time_zone)}), but this device is on {city(device)} time ({formatTime(now, device)}).
      </span>
      <button className="font-medium underline" onClick={async () => {
        try {
          await updateMyProfile(sb, me.id, { time_zone: device });
          await qc.invalidateQueries({ queryKey: keys.profile });
        } catch (e) {
          toast.fail("change your time zone", e);
        }
      }}>Use {city(device)} time</button>
      <button className="text-sky-700" onClick={() => { localStorage.setItem("ourly.tzDismissed", device); setDismissed(true); }}>Keep</button>
    </div>
  );
}
