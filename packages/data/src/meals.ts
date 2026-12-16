/**
 * Meal ideas data access. Same sharing as the shopping list: a family's meals
 * are shared with everyone in it, family_id null is personal (RLS enforces both).
 * Sending ingredients to the shopping list writes shopping_items rows.
 */
import { channelName } from "./channel";
import { cleanNutrition, mealNote, type Meal, type MealShoppingLine } from "@ourly/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import type { OurlyClient } from "./api";
import { useClient } from "./hooks";
import { PERSONAL_LIST, shoppingKeys, type ShoppingListId } from "./shopping";

/** Thrown when the meals table has not been created yet. */
export class MealsNotSetUpError extends Error {
  constructor() {
    super("Meal ideas need a one-time database update before they can be used.");
    this.name = "MealsNotSetUpError";
  }
}

type PgError = { message: string; code?: string } | null;

function check<T>(res: { data: T | null; error: PgError }): T {
  if (res.error) {
    const { code, message } = res.error;
    if (code === "PGRST205" || code === "42P01" || (/\bmeals\b/.test(message) && /not find|does not exist/i.test(message))) {
      throw new MealsNotSetUpError();
    }
    if (/\b(nutrition|servings)\b/.test(message) && /column|schema cache/i.test(message)) {
      throw new Error("Nutrition needs a one-time database update (supabase/migrations/20261211220000_meal_nutrition.sql) before it can be saved.");
    }
    throw new Error(message);
  }
  return res.data as T;
}

export const mealKeys = {
  all: ["meals"] as const,
  list: (listId: ShoppingListId) => ["meals", listId] as const,
};

const familyOf = (listId: ShoppingListId) => (listId === PERSONAL_LIST ? null : listId);

export async function fetchMeals(sb: OurlyClient, listId: ShoppingListId): Promise<Meal[]> {
  const q = sb.from("meals").select("*").order("name");
  const rows = check(await (listId === PERSONAL_LIST ? q.is("family_id", null) : q.eq("family_id", listId))) as Meal[];
  // Older rows (or a database without the nutrition migration) have no nutrition yet.
  return rows.map((m) => ({ ...m, servings: m.servings ?? null, nutrition: cleanNutrition(m.nutrition) }));
}

export type MealFields = Pick<Meal, "name" | "ingredients" | "instructions" | "source_url" | "notes"> &
  Partial<Pick<Meal, "servings" | "nutrition">>;
export type MealChanges = Partial<MealFields & Pick<Meal, "favorite">>;

export async function createMeal(sb: OurlyClient, listId: ShoppingListId, fields: MealFields): Promise<Meal> {
  const m = check(await sb.from("meals").insert({ ...fields, family_id: familyOf(listId) }).select().single()) as Meal;
  return { ...m, servings: m.servings ?? null, nutrition: cleanNutrition(m.nutrition) };
}

export async function updateMeal(sb: OurlyClient, id: string, changes: MealChanges) {
  check(await sb.from("meals").update(changes).eq("id", id));
}

export async function deleteMeal(sb: OurlyClient, id: string) {
  check(await sb.from("meals").delete().eq("id", id));
}

/**
 * Add the chosen ingredient lines to a shopping list, each noting which meals
 * it is for, and stamp the meals as shopped for.
 */
export async function sendMealsToShopping(
  sb: OurlyClient,
  shoppingListId: ShoppingListId,
  lines: MealShoppingLine[],
  mealIds: string[],
): Promise<number> {
  if (lines.length) {
    const family_id = familyOf(shoppingListId);
    const rows = lines.map((l) => ({ ...l.draft, notes: mealNote(l.meals), family_id }));
    const res = await sb.from("shopping_items").insert(rows);
    if (res.error) throw new Error(res.error.message);
  }
  if (mealIds.length) {
    check(await sb.from("meals").update({ last_shopped_at: new Date().toISOString() }).in("id", mealIds));
  }
  return lines.length;
}

export function subscribeToMeals(sb: OurlyClient, onChange: () => void): () => void {
  const channel = sb
    .channel(channelName("ourly-meals"))
    .on("postgres_changes", { event: "*", schema: "public", table: "meals" }, onChange)
    .subscribe();
  return () => {
    void sb.removeChannel(channel);
  };
}

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------
export function useMeals(listId: ShoppingListId | undefined) {
  const sb = useClient();
  return useQuery({
    queryKey: mealKeys.list(listId ?? ""),
    queryFn: () => fetchMeals(sb, listId!),
    enabled: !!listId,
    retry: (count, err) => !(err instanceof MealsNotSetUpError) && count < 2,
  });
}

/** Refetch meals whenever anyone in the family changes one. */
export function useRealtimeMeals(enabled = true) {
  const sb = useClient();
  const qc = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    return subscribeToMeals(sb, () => void qc.invalidateQueries({ queryKey: mealKeys.all }));
  }, [sb, qc, enabled]);
}

export function useMealMutations(listId: ShoppingListId) {
  const sb = useClient();
  const qc = useQueryClient();
  const key = mealKeys.list(listId);
  const settle = () => qc.invalidateQueries({ queryKey: key });

  const create = useMutation({
    mutationFn: (fields: MealFields) => createMeal(sb, listId, fields),
    onSuccess: (m) => qc.setQueryData<Meal[]>(key, (prev) => (prev ? [...prev, m] : prev)),
    onSettled: settle,
  });

  const update = useMutation({
    mutationFn: ({ id, changes }: { id: string; changes: MealChanges }) => updateMeal(sb, id, changes),
    onMutate: async ({ id, changes }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<Meal[]>(key);
      if (prev) qc.setQueryData(key, prev.map((m) => (m.id === id ? { ...m, ...changes } : m)));
      return { prev };
    },
    onError: (_e, _a, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
    },
    onSettled: settle,
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteMeal(sb, id),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<Meal[]>(key);
      if (prev) qc.setQueryData(key, prev.filter((m) => m.id !== id));
      return { prev };
    },
    onError: (_e, _a, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
    },
    onSettled: settle,
  });

  const toShopping = useMutation({
    mutationFn: ({ shoppingListId, lines, mealIds }: { shoppingListId: ShoppingListId; lines: MealShoppingLine[]; mealIds: string[] }) =>
      sendMealsToShopping(sb, shoppingListId, lines, mealIds),
    onSettled: (_n, _e, { shoppingListId }) => {
      void qc.invalidateQueries({ queryKey: shoppingKeys.list(shoppingListId) });
      void settle();
    },
  });

  return { create, update, remove, toShopping };
}
