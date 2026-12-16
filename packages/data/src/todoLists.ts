/**
 * To-do lists data access. A family list is shared with everyone in the
 * family; one with family_id null is personal (RLS enforces both). Until the
 * todo_lists migration has run, the lists query reports `notSetUp` and the app
 * keeps working with the single main list.
 */
import { channelName } from "./channel";
import { cleanListName, sortLists, type TodoList } from "@ourly/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import type { OurlyClient } from "./api";
import { keys, useClient } from "./hooks";

/** Thrown when the todo_lists table has not been created yet. */
export class TodoListsNotSetUpError extends Error {
  constructor() {
    super("To-do lists need a one-time database update before they can be used.");
    this.name = "TodoListsNotSetUpError";
  }
}

type PgError = { message: string; code?: string } | null;

function check<T>(res: { data: T | null; error: PgError }): T {
  if (res.error) {
    const { code, message } = res.error;
    if (code === "PGRST205" || code === "42P01" || (/todo_lists|list_id/.test(message) && /not find|does not exist/i.test(message))) {
      throw new TodoListsNotSetUpError();
    }
    throw new Error(message);
  }
  return res.data as T;
}

export const todoListKeys = {
  all: ["todo-lists"] as const,
};

export async function fetchTodoLists(sb: OurlyClient): Promise<TodoList[]> {
  return sortLists(check(await sb.from("todo_lists").select("*")) as TodoList[]);
}

export async function createTodoList(
  sb: OurlyClient,
  list: { name: string; icon?: string | null; family_id?: string | null; sort_order?: number },
): Promise<TodoList> {
  const name = cleanListName(list.name);
  if (!name) throw new Error("Give the list a name.");
  return check(
    await sb
      .from("todo_lists")
      .insert({ name, icon: list.icon ?? null, family_id: list.family_id ?? null, sort_order: list.sort_order ?? 0 })
      .select()
      .single(),
  ) as TodoList;
}

export async function updateTodoList(
  sb: OurlyClient,
  id: string,
  changes: Partial<Pick<TodoList, "name" | "icon" | "family_id" | "sort_order">>,
) {
  const patch = { ...changes };
  if (patch.name !== undefined) {
    patch.name = cleanListName(patch.name);
    if (!patch.name) throw new Error("Give the list a name.");
  }
  check(await sb.from("todo_lists").update(patch).eq("id", id));
}

/** Delete a list. Its to-dos move back to the main list (on delete set null). */
export async function deleteTodoList(sb: OurlyClient, id: string) {
  check(await sb.from("todo_lists").delete().eq("id", id));
}

/** File a to-do (and with it, its subtasks in the list view) under a list, or null for the main list. */
export async function setItemList(sb: OurlyClient, itemId: string, listId: string | null) {
  check(await sb.from("items").update({ list_id: listId }).eq("id", itemId));
}

export function subscribeToTodoLists(sb: OurlyClient, onChange: () => void): () => void {
  const channel = sb
    .channel(channelName("ourly-todo-lists"))
    .on("postgres_changes", { event: "*", schema: "public", table: "todo_lists" }, onChange)
    .subscribe();
  return () => {
    void sb.removeChannel(channel);
  };
}

/**
 * The viewer's to-do lists. `ready` is false until the migration has run;
 * screens then hide the list picker instead of showing an error.
 */
export function useTodoLists() {
  const sb = useClient();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: todoListKeys.all,
    queryFn: () => fetchTodoLists(sb),
    retry: (count, err) => !(err instanceof TodoListsNotSetUpError) && count < 2,
    staleTime: 60_000,
  });
  useEffect(() => {
    if (!q.isSuccess) return;
    return subscribeToTodoLists(sb, () => {
      void qc.invalidateQueries({ queryKey: todoListKeys.all });
      // Deleting a list moves its to-dos; refresh them too.
      void qc.invalidateQueries({ queryKey: keys.tasks });
    });
  }, [sb, qc, q.isSuccess]);
  return {
    ...q,
    lists: q.data ?? EMPTY,
    ready: q.isSuccess,
    notSetUp: q.error instanceof TodoListsNotSetUpError,
  };
}
const EMPTY: TodoList[] = [];
