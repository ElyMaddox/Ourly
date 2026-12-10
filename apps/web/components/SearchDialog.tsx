"use client";
/** Find any item by words in its title or notes, then jump to it. */
import { formatDate, formatTime, type ItemWithLinks } from "@ourly/core";
import { searchItems, useClient } from "@ourly/data";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { AppData } from "@/lib/useAppData";

export function SearchDialog({ app, onPick, onClose }: {
  app: AppData;
  onPick: (item: ItemWithLinks) => void;
  onClose: () => void;
}) {
  const sb = useClient();
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  // Search once typing pauses.
  useEffect(() => {
    const t = setTimeout(() => setQuery(text.trim()), 250);
    return () => clearTimeout(t);
  }, [text]);

  const results = useQuery({
    queryKey: ["items", "search", query],
    queryFn: () => searchItems(sb, query),
    enabled: query.length >= 2,
    staleTime: 10_000,
  });
  const list = query.length >= 2 ? results.data ?? [] : [];
  useEffect(() => setActive(0), [query]);

  const when = (i: ItemWithLinks) => {
    const at = i.start_at ?? i.due_at;
    if (!at) return i.is_task ? "To-do, no date" : "No date";
    const d = new Date(at);
    const day = formatDate(d, app.tz, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
    return `${i.start_at ? "" : "Due "}${day}${i.all_day ? "" : ` ${formatTime(d, app.tz)}`}`;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-ink/30 p-4 pt-[10vh]" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Search" className="w-full max-w-lg overflow-hidden rounded-xl bg-surface shadow-xl" onClick={(e) => e.stopPropagation()}>
        <input autoFocus className="w-full border-b border-line bg-transparent px-4 py-3 text-base outline-none" placeholder="Search titles and notes…"
          aria-label="Search" role="combobox" aria-expanded={list.length > 0} aria-controls="search-results"
          aria-activedescendant={list[active] ? `search-${list[active]!.id}` : undefined}
          value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") { e.preventDefault(); onClose(); }
            else if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, list.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
            else if (e.key === "Enter" && list[active]) { e.preventDefault(); onPick(list[active]!); }
          }} />
        <ul id="search-results" role="listbox" className="max-h-[60vh] overflow-y-auto">
          {list.map((i, n) => {
            const { color } = app.colorFor(i.type_id);
            return (
              <li key={i.id} id={`search-${i.id}`} role="option" aria-selected={n === active}
                className={`flex cursor-pointer items-center gap-2 px-4 py-2 text-sm ${n === active ? "bg-accent-soft" : "hover:bg-surface-muted"}`}
                onMouseEnter={() => setActive(n)} onClick={() => onPick(i)}>
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} />
                <span className={`min-w-0 flex-1 truncate font-medium ${i.completed_at ? "text-ink-muted line-through" : ""}`}>{i.title}</span>
                {i.rrule && <span className="text-ink-muted" title="Repeats">↻</span>}
                <span className="shrink-0 text-xs text-ink-muted">{when(i)}</span>
              </li>
            );
          })}
        </ul>
        <p className="border-t border-line px-4 py-2 text-xs text-ink-muted">
          {query.length < 2
            ? "Type at least two letters."
            : results.isError
              ? `Search failed: ${results.error instanceof Error ? results.error.message : "try again"}`
              : results.isFetching && !list.length
                ? "Searching…"
                : list.length === 0
                  ? "Nothing found."
                  : "↑↓ to choose, Enter to open"}
        </p>
      </div>
    </div>
  );
}
