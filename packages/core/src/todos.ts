import { DEFAULT_URGENCY, URGENCY_LEVELS, type UrgencyInfo } from "./urgency";
import { expandItems } from "./expand";
import { addDays, startOfDay } from "./tz";
import type { Item, ItemWithLinks, Occurrence, OccurrenceOverride } from "./types";

export interface TodoNode<T extends Item = Item> {
  item: T;
  children: TodoNode<T>[];
}

export interface UrgencyGroup<T extends Item = Item> {
  urgency: UrgencyInfo;
  todos: TodoNode<T>[];
}

/** Completed tasks stay visible (crossed out) for `days`, then archive. */
export function isArchived(item: Pick<Item, "completed_at">, now: Date, days: number): boolean {
  if (!item.completed_at) return false;
  return now.getTime() - new Date(item.completed_at).getTime() >= days * 864e5;
}

function dueSortKey(item: Item): number {
  const due = item.due_at ?? item.start_at;
  return due ? new Date(due).getTime() : Number.MAX_SAFE_INTEGER;
}

function compareTodos(a: Item, b: Item): number {
  // Open before done, then by due date, then newest first.
  const doneA = a.completed_at ? 1 : 0;
  const doneB = b.completed_at ? 1 : 0;
  return (
    doneA - doneB ||
    dueSortKey(a) - dueSortKey(b) ||
    new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
}

/** Nest subtasks under their parents. Orphans (parent not in list) become roots. */
export function buildTree<T extends Item>(items: T[]): TodoNode<T>[] {
  const nodes = new Map(items.map((i) => [i.id, { item: i, children: [] as TodoNode<T>[] }]));
  const roots: TodoNode<T>[] = [];
  for (const node of nodes.values()) {
    const parent = node.item.parent_id ? nodes.get(node.item.parent_id) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  const sort = (list: TodoNode<T>[]) => {
    list.sort((a, b) => compareTodos(a.item, b.item));
    for (const n of list) sort(n.children);
  };
  sort(roots);
  return roots;
}

/**
 * The to-do list: tasks grouped by urgency, subtasks nested, archived tasks
 * split out. A subtask is archived with its parent, not on its own.
 */
export function groupTodos<T extends Item>(
  tasks: T[],
  now: Date,
  archiveAfterDays: number,
): { groups: UrgencyGroup<T>[]; archived: TodoNode<T>[] } {
  const roots = buildTree(tasks.filter((t) => t.is_task));
  const active = roots.filter((r) => !isArchived(r.item, now, archiveAfterDays));
  const archived = roots.filter((r) => isArchived(r.item, now, archiveAfterDays));
  const groups = URGENCY_LEVELS.map((urgency) => ({
    urgency,
    todos: active.filter((r) => (r.item.urgency ?? DEFAULT_URGENCY) === urgency.level),
  }));
  archived.sort(
    (a, b) => new Date(b.item.completed_at!).getTime() - new Date(a.item.completed_at!).getTime(),
  );
  return { groups, archived };
}

/** Progress snaps to steps of 5 so a tap or drag lands on a clean number. */
export const PROGRESS_STEP = 5;

/** Clamp to 0-100 and snap to the nearest step. */
export function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const snapped = Math.round(value / PROGRESS_STEP) * PROGRESS_STEP;
  return Math.min(100, Math.max(0, snapped));
}

/** Progress from where a pointer sits along a bar: `offset` px from its left edge. */
export function progressAt(offset: number, width: number): number {
  return width > 0 ? clampProgress((offset / width) * 100) : 0;
}

/** What the bar shows: a finished to-do is always full. */
export function shownProgress(item: Pick<Item, "progress" | "completed_at">): number {
  return item.completed_at ? 100 : clampProgress(item.progress ?? 0);
}

/**
 * The "Today" list (also what the phone widget shows): top-level to-dos due or
 * scheduled on `now`'s calendar day in `tz`, repeating ones included. Subtasks
 * stay nested; open before done, then most urgent, then earliest.
 */
export function todosForDay<T extends ItemWithLinks>(tasks: T[], now: Date, tz: string): TodoNode<T>[] {
  const start = startOfDay(now, tz);
  const range = { start, end: addDays(start, 1, tz) };
  const tree = buildTree(tasks.filter((t) => t.is_task));
  const at = new Map<string, number>();
  for (const o of expandItems(tree.map((n) => n.item), [], range)) {
    const t = o.start.getTime();
    if (!at.has(o.item.id) || t < at.get(o.item.id)!) at.set(o.item.id, t);
  }
  return tree
    .filter((n) => at.has(n.item.id))
    .sort((a, b) =>
      (a.item.completed_at ? 1 : 0) - (b.item.completed_at ? 1 : 0) ||
      (a.item.urgency ?? DEFAULT_URGENCY) - (b.item.urgency ?? DEFAULT_URGENCY) ||
      at.get(a.item.id)! - at.get(b.item.id)!,
    );
}

/** When an open to-do was due: its due date, else the end of its time block. */
function dueInstant(item: Item): number | null {
  const at = item.due_at ?? item.end_at ?? item.start_at;
  return at ? new Date(at).getTime() : null;
}

/**
 * Open, one-off top-level to-dos whose due date (or time block) fell before
 * `now`'s calendar day in `tz`, oldest first. Repeating to-dos never pile up
 * here; each day's occurrence simply comes and goes.
 */
export function overdueTodos<T extends Item>(tasks: T[], now: Date, tz: string): TodoNode<T>[] {
  const cutoff = startOfDay(now, tz).getTime();
  return buildTree(tasks.filter((t) => t.is_task))
    .filter((n) => {
      const at = dueInstant(n.item);
      return !n.item.completed_at && !n.item.rrule && at !== null && at < cutoff;
    })
    .sort((a, b) => dueInstant(a.item)! - dueInstant(b.item)!);
}

/**
 * The occurrence of a repeating to-do that the list should show and check
 * off: the first one from `now`'s calendar day onward, done or not. A ticked
 * one stays put, crossed out, until its day has passed, so the check mark
 * sticks and can be undone; skipping ahead to the next open one made every
 * tick look ignored while quietly finishing future repeats. Null for one-off
 * items, or when nothing is left within `horizonDays`.
 */
export function upcomingOccurrence(
  item: ItemWithLinks,
  overrides: OccurrenceOverride[],
  now: Date,
  tz: string,
  horizonDays = 400,
): Occurrence | null {
  if (!item.rrule) return null;
  const start = startOfDay(now, tz);
  const own = overrides.filter((o) => o.item_id === item.id);
  return expandItems([item], own, { start, end: addDays(start, horizonDays, tz) })[0] ?? null;
}

/** Today's occurrence of a repeating to-do (done or not), or null. */
export function occurrenceOnDay(
  item: ItemWithLinks,
  overrides: OccurrenceOverride[],
  now: Date,
  tz: string,
): Occurrence | null {
  if (!item.rrule) return null;
  const start = startOfDay(now, tz);
  const own = overrides.filter((o) => o.item_id === item.id);
  return expandItems([item], own, { start, end: addDays(start, 1, tz) })[0] ?? null;
}
