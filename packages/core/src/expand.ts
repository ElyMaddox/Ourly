import { occurrenceStarts, parseRule } from "./recurrence";
import type { ItemWithLinks, Occurrence, OccurrenceOverride } from "./types";

export interface DateRange {
  start: Date;
  end: Date;
}

function overlaps(start: Date, end: Date, range: DateRange): boolean {
  // Zero-length items (due markers) count when their instant is inside the range.
  if (start.getTime() === end.getTime()) {
    return start.getTime() >= range.start.getTime() && start.getTime() < range.end.getTime();
  }
  return start.getTime() < range.end.getTime() && end.getTime() > range.start.getTime();
}

/** Anchor of an item on the calendar: its time block, else its due date. */
function anchor(item: ItemWithLinks): { start: Date; end: Date; kind: "block" | "due" } | null {
  if (item.start_at && item.end_at) {
    return { start: new Date(item.start_at), end: new Date(item.end_at), kind: "block" };
  }
  if (item.due_at) {
    const d = new Date(item.due_at);
    return { start: d, end: d, kind: "due" };
  }
  return null;
}

/**
 * Expand items into the occurrences that fall inside `range`, applying
 * per-occurrence overrides. Undated items produce nothing.
 */
export function expandItems(
  items: ItemWithLinks[],
  overrides: OccurrenceOverride[],
  range: DateRange,
): Occurrence[] {
  const byItem = new Map<string, Map<number, OccurrenceOverride>>();
  for (const o of overrides) {
    let m = byItem.get(o.item_id);
    if (!m) byItem.set(o.item_id, (m = new Map()));
    m.set(new Date(o.original_start).getTime(), o);
  }

  const out: Occurrence[] = [];
  for (const item of items) {
    const base = anchor(item);
    if (!base) continue;
    const duration = base.end.getTime() - base.start.getTime();
    const itemOverrides = byItem.get(item.id);

    const push = (originalStart: Date) => {
      const o = itemOverrides?.get(originalStart.getTime());
      if (o?.cancelled) return;
      const start = o?.start_at ? new Date(o.start_at) : originalStart;
      const end = o?.end_at ? new Date(o.end_at) : new Date(start.getTime() + duration);
      if (!overlaps(start, end, range)) return;
      const completed = item.rrule ? o?.completed_at : item.completed_at;
      out.push({
        key: `${item.id}:${originalStart.toISOString()}`,
        item,
        title: o?.title ?? item.title,
        start,
        end,
        originalStart,
        kind: base.kind,
        allDay: item.all_day,
        completedAt: completed ? new Date(completed) : null,
        recurring: !!item.rrule,
      });
    };

    if (!item.rrule) {
      push(base.start);
      continue;
    }

    let rule;
    try {
      rule = parseRule(item.rrule);
    } catch {
      push(base.start);
      continue;
    }
    // Look back by the duration so blocks that started before the range still show.
    const searchEnd = new Date(range.end.getTime());
    const earliest = range.start.getTime() - duration - 7 * 864e5; // slack for moved occurrences
    for (const at of occurrenceStarts(base.start, item.time_zone, rule, searchEnd)) {
      if (at.getTime() < earliest) continue;
      push(at);
    }
    // Occurrences moved into the range from outside it.
    if (itemOverrides) {
      for (const o of itemOverrides.values()) {
        const os = new Date(o.original_start);
        if (o.start_at && (os.getTime() < earliest || os.getTime() >= searchEnd.getTime())) push(os);
      }
    }
  }
  out.sort((a, b) => a.start.getTime() - b.start.getTime() || b.end.getTime() - a.end.getTime());
  return out;
}
