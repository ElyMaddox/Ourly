/**
 * Travel ideas data access. Same sharing as meals: a family's ideas are shared
 * with everyone in it, family_id null is personal (RLS enforces both).
 */
import { channelName } from "./channel";
import { readChecklist, type TravelIdea, type tripCalendarDraft } from "@ourly/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { createItem, type OurlyClient } from "./api";
import type { Json } from "./database.types";
import { useClient } from "./hooks";
import { PERSONAL_LIST, type ShoppingListId } from "./shopping";

/** Which ideas: a family's id, or PERSONAL_LIST for "Just me". */
export type TravelListId = ShoppingListId;

/** Thrown when the travel_ideas table has not been created yet. */
export class TravelNotSetUpError extends Error {
  constructor() {
    super("Travel ideas need a one-time database update before they can be used.");
    this.name = "TravelNotSetUpError";
  }
}

type PgError = { message: string; code?: string } | null;

function check<T>(res: { data: T | null; error: PgError }): T {
  if (res.error) {
    const { code, message } = res.error;
    if (code === "PGRST205" || code === "42P01" || (/\btravel_ideas\b/.test(message) && /not find|does not exist/i.test(message))) {
      throw new TravelNotSetUpError();
    }
    throw new Error(message);
  }
  return res.data as T;
}

export const travelKeys = {
  all: ["travel"] as const,
  list: (listId: TravelListId) => ["travel", listId] as const,
};

export async function fetchTravelIdeas(sb: OurlyClient, listId: TravelListId): Promise<TravelIdea[]> {
  const q = sb.from("travel_ideas").select("*").order("destination");
  const rows = check(await (listId === PERSONAL_LIST ? q.is("family_id", null) : q.eq("family_id", listId)));
  return rows.map((r) => ({ ...r, checklist: readChecklist(r.checklist) }) as TravelIdea);
}

export type TravelFields = Pick<
  TravelIdea,
  "destination" | "status" | "cost_low" | "cost_high" | "cost_per" | "best_time" | "nights" | "link" | "notes" | "start_date" | "end_date"
>;
export type TravelChanges = Partial<TravelFields & Pick<TravelIdea, "favorite" | "interested" | "checklist" | "item_id">>;

export async function createTravelIdea(sb: OurlyClient, listId: TravelListId, fields: TravelFields): Promise<TravelIdea> {
  const family_id = listId === PERSONAL_LIST ? null : listId;
  const row = check(await sb.from("travel_ideas").insert({ ...fields, family_id }).select().single()) as unknown as TravelIdea;
  return { ...row, checklist: readChecklist(row.checklist) };
}

export async function updateTravelIdea(sb: OurlyClient, id: string, changes: TravelChanges) {
  const { checklist, ...rest } = changes;
  check(await sb.from("travel_ideas").update(checklist ? { ...rest, checklist: checklist as unknown as Json } : rest).eq("id", id));
}

/**
 * Put the trip on the Planner as an all-day event (on the family's calendar,
 * or the personal one for "Just me"), and remember which event it is.
 */
export async function addTripToCalendar(
  sb: OurlyClient,
  idea: TravelIdea,
  draft: NonNullable<ReturnType<typeof tripCalendarDraft>>,
  calendarId: string,
): Promise<string> {
  const item = await createItem(sb, draft, [calendarId]);
  check(await sb.from("travel_ideas").update({ item_id: item.id }).eq("id", idea.id));
  return item.id;
}

export async function deleteTravelIdea(sb: OurlyClient, id: string) {
  check(await sb.from("travel_ideas").delete().eq("id", id));
}

export function subscribeToTravel(sb: OurlyClient, onChange: () => void): () => void {
  const channel = sb
    .channel(channelName("ourly-travel"))
    .on("postgres_changes", { event: "*", schema: "public", table: "travel_ideas" }, onChange)
    .subscribe();
  return () => {
    void sb.removeChannel(channel);
  };
}

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------
export function useTravelIdeas(listId: TravelListId | undefined) {
  const sb = useClient();
  return useQuery({
    queryKey: travelKeys.list(listId ?? ""),
    queryFn: () => fetchTravelIdeas(sb, listId!),
    enabled: !!listId,
    retry: (count, err) => !(err instanceof TravelNotSetUpError) && count < 2,
  });
}

/** Refetch travel ideas whenever anyone in the family changes one. */
export function useRealtimeTravel(enabled = true) {
  const sb = useClient();
  const qc = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    return subscribeToTravel(sb, () => void qc.invalidateQueries({ queryKey: travelKeys.all }));
  }, [sb, qc, enabled]);
}

export function useTravelMutations(listId: TravelListId) {
  const sb = useClient();
  const qc = useQueryClient();
  const key = travelKeys.list(listId);
  const settle = () => qc.invalidateQueries({ queryKey: key });

  const create = useMutation({
    mutationFn: (fields: TravelFields) => createTravelIdea(sb, listId, fields),
    onSuccess: (t) => qc.setQueryData<TravelIdea[]>(key, (prev) => (prev ? [...prev, t] : prev)),
    onSettled: settle,
  });

  const update = useMutation({
    mutationFn: ({ id, changes }: { id: string; changes: TravelChanges }) => updateTravelIdea(sb, id, changes),
    onMutate: async ({ id, changes }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<TravelIdea[]>(key);
      if (prev) qc.setQueryData(key, prev.map((t) => (t.id === id ? { ...t, ...changes } : t)));
      return { prev };
    },
    onError: (_e, _a, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
    },
    onSettled: settle,
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteTravelIdea(sb, id),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<TravelIdea[]>(key);
      if (prev) qc.setQueryData(key, prev.filter((t) => t.id !== id));
      return { prev };
    },
    onError: (_e, _a, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
    },
    onSettled: settle,
  });

  const toCalendar = useMutation({
    mutationFn: ({ idea, draft, calendarId }: { idea: TravelIdea; draft: NonNullable<ReturnType<typeof tripCalendarDraft>>; calendarId: string }) =>
      addTripToCalendar(sb, idea, draft, calendarId),
    onSettled: () => {
      void settle();
      void qc.invalidateQueries({ queryKey: ["items"] });
    },
  });

  return { create, update, remove, toCalendar };
}
