import { DEFAULT_URGENCY, URGENCY_LEVELS, type UrgencyInfo } from "./urgency";
import type { Item } from "./types";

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
