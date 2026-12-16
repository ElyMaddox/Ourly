/**
 * To-do lists: named lists ("Cleaning", "Yard work") that to-dos are filed
 * under. A to-do with no list is on the main "To-dos" list. Pure helpers only.
 */
import type { Calendar, Item, UUID } from "./types";

export interface TodoList {
  id: UUID;
  /** null = the owner's personal list; otherwise shared with that family. */
  family_id: UUID | null;
  owner_id: UUID;
  name: string;
  /** An emoji shown before the name. */
  icon: string | null;
  sort_order: number;
  created_at: string;
}

/** What the to-do panel shows: every list, the main list, or one list by id. */
export type ListFilter = "all" | "main" | UUID;
export const ALL_LISTS: ListFilter = "all";
export const MAIN_LIST: ListFilter = "main";
export const MAIN_LIST_NAME = "To-dos";

/** Starting points offered when making a new list. */
export const LIST_SUGGESTIONS: { name: string; icon: string }[] = [
  { name: "Cleaning", icon: "🧹" },
  { name: "Household", icon: "🏠" },
  { name: "Laundry", icon: "🧺" },
  { name: "Yard work", icon: "🌿" },
  { name: "Repairs", icon: "🛠️" },
  { name: "Errands", icon: "🚗" },
  { name: "Bills", icon: "🧾" },
  { name: "Pets", icon: "🐾" },
];

/** Emoji to pick from for a list's icon. */
export const LIST_ICONS = ["📋", "🧹", "🏠", "🧺", "🌿", "🛠️", "🚗", "🧾", "🐾", "🍳", "👶", "💼", "🎉", "💪", "📚", "🎁"];

/** A list name as it will be saved: trimmed, inner spaces collapsed, at most 60 characters. */
export function cleanListName(name: string): string {
  return name.trim().replace(/\s+/g, " ").slice(0, 60).trim();
}

/** True when another list the viewer can see already has this name (case-insensitive). */
export function listNameTaken(lists: Pick<TodoList, "id" | "name">[], name: string, exceptId?: UUID): boolean {
  const n = cleanListName(name).toLowerCase();
  return lists.some((l) => l.id !== exceptId && l.name.toLowerCase() === n);
}

/** Lists in the order they are shown: by sort order, then oldest first. */
export function sortLists<T extends Pick<TodoList, "sort_order" | "created_at">>(lists: T[]): T[] {
  return [...lists].sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at));
}

/**
 * Whether a to-do belongs in the view. A to-do filed under a list that no
 * longer exists (or that the viewer can't see) counts as on the main list.
 */
export function inListFilter(item: Pick<Item, "list_id">, filter: ListFilter, knownListIds?: ReadonlySet<UUID>): boolean {
  if (filter === ALL_LISTS) return true;
  const id = item.list_id ?? null;
  const onMain = !id || (knownListIds ? !knownListIds.has(id) : false);
  if (filter === MAIN_LIST) return onMain;
  return !onMain && id === filter;
}

/** The list id a new to-do gets when added while `filter` is showing. */
export function listIdForNew(filter: ListFilter): UUID | null {
  return filter === ALL_LISTS || filter === MAIN_LIST ? null : filter;
}

/**
 * Calendars a new to-do on `list` goes on: a family list's family calendar so
 * everyone in the family sees it, otherwise the personal calendar.
 */
export function calendarsForList(
  list: Pick<TodoList, "family_id"> | null | undefined,
  calendars: Pick<Calendar, "id" | "kind" | "family_id">[],
  personalCalendarId: UUID | undefined,
): UUID[] {
  if (list?.family_id) {
    const fam = calendars.find((c) => c.kind === "family" && c.family_id === list.family_id);
    if (fam) return [fam.id];
  }
  return personalCalendarId ? [personalCalendarId] : [];
}

/** Open (not done) top-level to-dos per list id; the main list counts under MAIN_LIST. */
export function openCountsByList(
  tasks: Pick<Item, "list_id" | "is_task" | "parent_id" | "completed_at">[],
  knownListIds: ReadonlySet<UUID>,
): Map<ListFilter, number> {
  const counts = new Map<ListFilter, number>();
  for (const t of tasks) {
    if (!t.is_task || t.parent_id || t.completed_at) continue;
    const key = t.list_id && knownListIds.has(t.list_id) ? t.list_id : MAIN_LIST;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

/** "🧹 Cleaning", or just the name when there is no icon. */
export function listLabel(list: Pick<TodoList, "name" | "icon"> | null | undefined): string {
  if (!list) return MAIN_LIST_NAME;
  return list.icon ? `${list.icon} ${list.name}` : list.name;
}
