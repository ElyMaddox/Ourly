/**
 * Shopping list data access. Family lists are shared with every member of the
 * family; a list with family_id null is personal (RLS enforces both).
 * Mutations update the cache straight away so checking things off in the store
 * feels instant, and a realtime channel keeps family members' phones in step.
 */
import { channelName } from "./channel";
import type { ShoppingDraft, ShoppingItem } from "@ourly/core";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import type { OurlyClient } from "./api";
import { useClient } from "./hooks";

/** Thrown when the shopping_items table has not been created yet. */
export class ShoppingNotSetUpError extends Error {
  constructor() {
    super("The shopping list needs a one-time database update before it can be used.");
    this.name = "ShoppingNotSetUpError";
  }
}

type PgError = { message: string; code?: string } | null;

function check<T>(res: { data: T | null; error: PgError }): T {
  if (res.error) {
    const { code, message } = res.error;
    if (code === "PGRST205" || code === "42P01" || /shopping_items/.test(message) && /not find|does not exist/i.test(message)) {
      throw new ShoppingNotSetUpError();
    }
    throw new Error(message);
  }
  return res.data as T;
}

/** "personal" or a family id. */
export type ShoppingListId = string;
export const PERSONAL_LIST = "personal";

export const shoppingKeys = {
  all: ["shopping"] as const,
  list: (listId: ShoppingListId) => ["shopping", listId] as const,
};

function scope<Q extends { eq: (c: string, v: string) => Q; is: (c: string, v: null) => Q }>(q: Q, listId: ShoppingListId): Q {
  return listId === PERSONAL_LIST ? q.is("family_id", null) : q.eq("family_id", listId);
}

export async function fetchShoppingItems(sb: OurlyClient, listId: ShoppingListId): Promise<ShoppingItem[]> {
  const q = sb.from("shopping_items").select("*").order("created_at");
  return check(await scope(q, listId)) as ShoppingItem[];
}

export async function addShoppingItems(sb: OurlyClient, listId: ShoppingListId, drafts: ShoppingDraft[]): Promise<ShoppingItem[]> {
  if (!drafts.length) return [];
  const family_id = listId === PERSONAL_LIST ? null : listId;
  return check(
    await sb.from("shopping_items").insert(drafts.map((d) => ({ ...d, family_id }))).select(),
  ) as ShoppingItem[];
}

export type ShoppingChanges = Partial<Pick<ShoppingItem, "name" | "quantity" | "category" | "notes" | "checked">>;

export async function updateShoppingItem(sb: OurlyClient, id: string, changes: ShoppingChanges) {
  check(await sb.from("shopping_items").update(changes).eq("id", id));
}

export async function deleteShoppingItems(sb: OurlyClient, ids: string[]) {
  if (!ids.length) return;
  check(await sb.from("shopping_items").delete().in("id", ids));
}

export function subscribeToShopping(sb: OurlyClient, onChange: () => void): () => void {
  const channel = sb
    .channel(channelName("ourly-shopping"))
    .on("postgres_changes", { event: "*", schema: "public", table: "shopping_items" }, onChange)
    .subscribe();
  return () => {
    void sb.removeChannel(channel);
  };
}

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------
export function useShoppingList(listId: ShoppingListId | undefined) {
  const sb = useClient();
  return useQuery({
    queryKey: shoppingKeys.list(listId ?? ""),
    queryFn: () => fetchShoppingItems(sb, listId!),
    enabled: !!listId,
    retry: (count, err) => !(err instanceof ShoppingNotSetUpError) && count < 2,
  });
}

/** Refetch shopping lists whenever anyone in the family changes one. */
export function useRealtimeShopping(enabled = true) {
  const sb = useClient();
  const qc = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    return subscribeToShopping(sb, () => void qc.invalidateQueries({ queryKey: shoppingKeys.all }));
  }, [sb, qc, enabled]);
}

/** Apply a change to the cached list now; roll back if the server refuses it. */
function optimistic<A>(
  qc: QueryClient,
  listId: ShoppingListId,
  mutationFn: (args: A) => Promise<unknown>,
  apply: (items: ShoppingItem[], args: A) => ShoppingItem[],
) {
  const key = shoppingKeys.list(listId);
  return {
    mutationFn,
    onMutate: async (args: A) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<ShoppingItem[]>(key);
      if (prev) qc.setQueryData(key, apply(prev, args));
      return { prev };
    },
    onError: (_e: unknown, _a: A, ctx: { prev?: ShoppingItem[] } | undefined) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  };
}

export function useShoppingMutations(listId: ShoppingListId) {
  const sb = useClient();
  const qc = useQueryClient();

  const add = useMutation(
    optimistic(qc, listId, (drafts: ShoppingDraft[]) => addShoppingItems(sb, listId, drafts), (items, drafts) => {
      const now = new Date().toISOString();
      return [
        ...items,
        ...drafts.map((d, i) => ({
          id: `pending-${now}-${i}`,
          family_id: listId === PERSONAL_LIST ? null : listId,
          user_id: "",
          notes: null,
          checked: false,
          checked_at: null,
          checked_by: null,
          created_at: now,
          updated_at: now,
          ...d,
        })),
      ];
    }),
  );

  const update = useMutation(
    optimistic(
      qc,
      listId,
      ({ id, changes }: { id: string; changes: ShoppingChanges }) => updateShoppingItem(sb, id, changes),
      (items, { id, changes }) =>
        items.map((i) =>
          i.id === id
            ? { ...i, ...changes, ...(changes.checked !== undefined ? { checked_at: changes.checked ? new Date().toISOString() : null } : {}) }
            : i,
        ),
    ),
  );

  const remove = useMutation(
    optimistic(qc, listId, (ids: string[]) => deleteShoppingItems(sb, ids), (items, ids) => items.filter((i) => !ids.includes(i.id))),
  );

  return { add, update, remove };
}
