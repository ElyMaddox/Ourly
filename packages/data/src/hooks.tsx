/** React Query hooks over api.ts. Works in Next.js and React Native alike. */
import {
  colorMap,
  expandItems,
  groupTodos,
  todosForDay,
  type DateRange,
  type Item,
  type ItemType,
  type ItemWithLinks,
  type OccurrenceOverride,
} from "@ourly/core";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import * as api from "./api";
import type { OurlyClient } from "./api";

const ClientContext = createContext<OurlyClient | null>(null);

export function OurlyProvider({ client, children }: { client: OurlyClient; children: ReactNode }) {
  return <ClientContext.Provider value={client}>{children}</ClientContext.Provider>;
}

export function useClient(): OurlyClient {
  const c = useContext(ClientContext);
  if (!c) throw new Error("useClient must be used inside <OurlyProvider>");
  return c;
}

export const keys = {
  profile: ["profile"] as const,
  families: ["families"] as const,
  calendars: ["calendars"] as const,
  types: ["types"] as const,
  colors: (uid: string) => ["colors", uid] as const,
  items: ["items"] as const,
  range: (r: DateRange) => ["items", "range", r.start.toISOString(), r.end.toISOString()] as const,
  tasks: ["items", "tasks"] as const,
  taskOverrides: ["items", "task-overrides"] as const,
};

export function useProfile() {
  const sb = useClient();
  return useQuery({ queryKey: keys.profile, queryFn: () => api.fetchMyProfile(sb) });
}

export function useFamilies() {
  const sb = useClient();
  return useQuery({ queryKey: keys.families, queryFn: () => api.fetchFamilies(sb) });
}

export function useCalendars() {
  const sb = useClient();
  return useQuery({ queryKey: keys.calendars, queryFn: () => api.fetchCalendars(sb) });
}

export function useTypes() {
  const sb = useClient();
  return useQuery({ queryKey: keys.types, queryFn: () => api.fetchTypes(sb) });
}

export function useMyColors(userId: string | undefined) {
  const sb = useClient();
  return useQuery({
    queryKey: keys.colors(userId ?? ""),
    queryFn: () => api.fetchMyColors(sb, userId!),
    enabled: !!userId,
  });
}

/** Types by id plus the viewer's colors, ready for resolveTypeColor. */
export function useTypeLookup(userId: string | undefined) {
  const types = useTypes();
  const colors = useMyColors(userId);
  return useMemo(
    () => ({
      types: new Map<string, ItemType>((types.data ?? []).map((t) => [t.id, t])),
      colors: colorMap(colors.data ?? [], userId ?? ""),
      list: types.data ?? [],
      loading: types.isLoading || colors.isLoading,
    }),
    [types.data, colors.data, userId, types.isLoading, colors.isLoading],
  );
}

/** Occurrences for a calendar view. */
export function useOccurrences(range: DateRange) {
  const sb = useClient();
  const q = useQuery({ queryKey: keys.range(range), queryFn: () => api.fetchItemsInRange(sb, range) });
  const occurrences = useMemo(
    () => (q.data ? expandItems(q.data.items, q.data.overrides, range) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [q.data, range.start.getTime(), range.end.getTime()],
  );
  return { ...q, occurrences };
}

export function useTodos(archiveAfterDays: number, show?: (item: ItemWithLinks) => boolean) {
  const sb = useClient();
  const q = useQuery({ queryKey: keys.tasks, queryFn: () => api.fetchTasks(sb) });
  const grouped = useMemo(() => {
    const all = q.data ?? [];
    if (!show) return groupTodos(all, new Date(), archiveAfterDays);
    // Filter top-level tasks; subtasks follow their top-level ancestor.
    const byId = new Map(all.map((t) => [t.id, t]));
    const rootOf = (t: ItemWithLinks) => {
      let r = t;
      for (let i = 0; r.parent_id && byId.has(r.parent_id) && i < 50; i++) r = byId.get(r.parent_id)!;
      return r;
    };
    return groupTodos(all.filter((t) => show(rootOf(t))), new Date(), archiveAfterDays);
  }, [q.data, archiveAfterDays, show]);
  return { ...q, ...grouped };
}

/** To-dos due or scheduled today (the Today view and, later, the phone widget). */
export function useTodayTodos(tz: string, show?: (item: ItemWithLinks) => boolean) {
  const sb = useClient();
  const q = useQuery({ queryKey: keys.tasks, queryFn: () => api.fetchTasks(sb) });
  const today = useMemo(() => {
    const list = todosForDay(q.data ?? [], new Date(), tz);
    return show ? list.filter((n) => show(n.item)) : list;
  }, [q.data, tz, show]);
  return { ...q, today };
}

/**
 * Check-offs and other per-occurrence edits for the repeating tasks in the
 * to-do list, so a row can show and tick off today's (or the next) occurrence
 * instead of the whole series.
 */
export function useTaskOverrides() {
  const sb = useClient();
  const tasks = useQuery({ queryKey: keys.tasks, queryFn: () => api.fetchTasks(sb) });
  const ids = useMemo(() => (tasks.data ?? []).filter((t) => t.rrule).map((t) => t.id).sort(), [tasks.data]);
  const q = useQuery({
    queryKey: [...keys.taskOverrides, ids.join(",")],
    queryFn: () => api.fetchOverrides(sb, ids),
    enabled: ids.length > 0,
  });
  return ids.length ? q.data ?? EMPTY_OVERRIDES : EMPTY_OVERRIDES;
}
const EMPTY_OVERRIDES: OccurrenceOverride[] = [];

/** Show one occurrence as checked off (or not) right away, before the save and refetch finish. */
export async function setCachedOccurrenceDone(qc: QueryClient, itemId: string, originalStart: Date, done: boolean) {
  const filter = { queryKey: keys.taskOverrides };
  await qc.cancelQueries(filter);
  const completed_at = done ? new Date().toISOString() : null;
  const at = originalStart.getTime();
  qc.setQueriesData<OccurrenceOverride[]>(filter, (old) => {
    if (!old) return old;
    const same = (o: OccurrenceOverride) => o.item_id === itemId && new Date(o.original_start).getTime() === at;
    if (old.some(same)) return old.map((o) => (same(o) ? { ...o, completed_at } : o));
    return [
      ...old,
      { item_id: itemId, original_start: originalStart.toISOString(), cancelled: false, title: null, notes: null, start_at: null, end_at: null, completed_at },
    ];
  });
}

/**
 * Refetch item queries whenever anything changes in the database. One save
 * touches several tables (the item, its calendars, its people), so changes
 * that arrive close together cause a single refetch.
 */
export function useRealtimeItems(debounceMs = 300) {
  const sb = useClient();
  const qc = useQueryClient();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = api.subscribeToItems(sb, () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        void qc.invalidateQueries({ queryKey: keys.items });
      }, debounceMs);
    });
    return () => {
      if (timer) clearTimeout(timer);
      unsubscribe();
    };
  }, [sb, qc, debounceMs]);
}

/** Wrap an api call as a mutation that refreshes the given query keys. */
export function useOurlyMutation<A, R>(
  fn: (sb: OurlyClient, args: A) => Promise<R>,
  invalidate: readonly (readonly unknown[])[] = [keys.items],
) {
  const sb = useClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: A) => fn(sb, args),
    onSuccess: () => Promise.all(invalidate.map((k) => qc.invalidateQueries({ queryKey: k }))),
  });
}

export type { Item };
