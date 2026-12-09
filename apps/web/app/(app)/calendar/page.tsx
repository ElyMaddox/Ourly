"use client";
import {
  daysFrom,
  formatDate,
  monthGrid,
  startOfWeek,
  stepAnchor,
  viewRange,
  type CalendarView,
  type Occurrence,
} from "@ourly/core";
import { setCompleted, useClient, useOccurrences } from "@ourly/data";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ItemEditor, type EditorTarget } from "@/components/ItemEditor";
import { MonthGrid } from "@/components/MonthGrid";
import { TimeGrid } from "@/components/TimeGrid";
import { TodoPanel } from "@/components/TodoPanel";
import { useAppData } from "@/lib/useAppData";

export default function CalendarPage() {
  const app = useAppData();
  const sb = useClient();
  const qc = useQueryClient();
  const [view, setView] = useState<CalendarView>("week");
  const [anchor, setAnchor] = useState(() => new Date());
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  // Phones show one pane at a time; wide screens show both side by side.
  const [pane, setPane] = useState<"calendar" | "todos">("calendar");
  const [showTodos, setShowTodos] = useState(true);

  // Phones start on the day view; the week grid is too narrow there.
  useEffect(() => {
    if (window.matchMedia("(max-width: 640px)").matches) setView("day");
    if (new URLSearchParams(window.location.search).get("panel") === "todos") setPane("todos");
  }, []);

  const { tz, weekStart } = app;
  const range = useMemo(() => viewRange(view, anchor, weekStart, tz), [view, anchor, weekStart, tz]);
  const { occurrences, isLoading } = useOccurrences(range);

  const visible = useMemo(
    () =>
      occurrences.filter((o) => {
        if (o.item.parent_id) return false; // subtasks live under their parent
        const cals = o.item.calendar_ids.length ? o.item.calendar_ids : app.personalCalendar ? [app.personalCalendar.id] : [];
        return cals.some((id) => !hidden.has(id));
      }),
    [occurrences, hidden, app.personalCalendar],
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
    await setCompleted(sb, occ.item, !occ.completedAt, occ.recurring ? occ.originalStart : undefined);
    await qc.invalidateQueries({ queryKey: ["items"] });
  };
  const open = (occ: Occurrence) => setEditor({ mode: "edit", item: occ.item, occurrence: occ });
  const create = (start: Date, end: Date, allDay: boolean) => setEditor({ mode: "create", start, end, allDay });

  const days =
    view === "week" ? daysFrom(startOfWeek(anchor, weekStart, tz), 7, tz) : view === "day" ? daysFrom(anchor, 1, tz) : [];

  return (
    <div className="flex h-full flex-col">
      {/* Phones: switch between the calendar and the to-do list */}
      <div className="flex border-b border-line lg:hidden">
        {(["calendar", "todos"] as const).map((p) => (
          <button key={p} onClick={() => setPane(p)}
            className={`flex-1 py-2 text-sm font-medium ${pane === p ? "border-b-2 border-accent text-accent" : "text-ink-muted"}`}>
            {p === "calendar" ? "Calendar" : "To-dos"}
          </button>
        ))}
      </div>
      <div className="flex min-h-0 flex-1">
      <div className={`min-w-0 flex-1 flex-col ${pane === "calendar" ? "flex" : "hidden lg:flex"}`}>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <button className="btn" onClick={() => setAnchor(new Date())}>Today</button>
        <div className="flex">
          <button className="btn-ghost" aria-label="Previous" onClick={() => setAnchor(stepAnchor(view, anchor, -1, tz))}>‹</button>
          <button className="btn-ghost" aria-label="Next" onClick={() => setAnchor(stepAnchor(view, anchor, 1, tz))}>›</button>
        </div>
        <h1 className="text-base font-semibold sm:text-lg">{title}</h1>
        {isLoading && <span className="text-xs text-ink-muted">Loading…</span>}
        <div className="ml-auto flex items-center gap-2">
          <div className="inline-flex rounded-md border border-line-strong p-0.5 text-sm">
            {(["day", "week", "month"] as const).map((v) => (
              <button key={v} onClick={() => setView(v)}
                className={`rounded px-2.5 py-1 capitalize ${view === v ? "bg-accent text-white" : "text-ink-muted"}`}>{v}</button>
            ))}
          </div>
          <button className="btn-primary" onClick={() => setEditor({ mode: "create" })}>+ New</button>
          <button className="btn max-lg:hidden" onClick={() => setShowTodos(!showTodos)} aria-pressed={showTodos}>
            {showTodos ? "Hide to-dos" : "Show to-dos"}
          </button>
        </div>
      </div>

      {app.calendars.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-3 py-1.5 text-xs">
          <span className="text-ink-muted">Show:</span>
          {app.calendars.map((c) => {
            const on = !hidden.has(c.id);
            return (
              <button key={c.id}
                onClick={() => setHidden((h) => { const n = new Set(h); if (on) n.add(c.id); else n.delete(c.id); return n; })}
                className={`rounded-full border px-2 py-0.5 ${on ? "border-accent bg-accent-soft text-accent" : "border-line-strong text-ink-muted"}`}>
                {c.kind === "family" ? "👪 " : ""}{c.name}
              </button>
            );
          })}
        </div>
      )}

      {unknownTypes.length > 0 && (
        <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-900">
          <span>⚠ Some items use event types you don&apos;t have ({unknownTypes.join(", ")}), so they show grey.</span>
          <Link href="/settings" className="font-medium underline">Pick colors</Link>
        </div>
      )}

      <div className="min-h-0 flex-1">
        {view === "month" ? (
          <MonthGrid grid={monthGrid(anchor, weekStart, tz)} anchor={anchor} occurrences={visible} app={app}
            onPickDay={(d) => { setAnchor(d); setView(window.matchMedia("(max-width: 640px)").matches ? "day" : "week"); }}
            onOpen={open} onToggleDone={toggleDone} />
        ) : (
          <TimeGrid key={view} days={days} occurrences={visible} app={app} detailed={view === "day"}
            onCreate={create} onOpen={open} onToggleDone={toggleDone} />
        )}
      </div>

      </div>

      {/* To-do list beside the calendar */}
      <aside className={`min-h-0 flex-col border-line bg-surface-muted/40 lg:w-[400px] lg:shrink-0 lg:border-l ${pane === "todos" ? "flex w-full" : "hidden"} ${showTodos ? "lg:flex" : "lg:hidden"}`}>
        <div className="flex items-center border-b border-line px-3 py-2 max-lg:hidden">
          <h2 className="text-base font-semibold">To-dos</h2>
        </div>
        <div className="min-h-0 flex-1">
          <TodoPanel app={app} onEdit={setEditor} />
        </div>
      </aside>
      </div>

      {editor && <ItemEditor target={editor} app={app} onClose={() => setEditor(null)} />}
    </div>
  );
}
