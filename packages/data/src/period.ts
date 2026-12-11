/**
 * Period tracker data access. Strictly private: RLS lets only the owner read
 * or write their own rows, and nothing here touches families.
 */
import { isEmptyPeriodDay, type PeriodDay } from "@ourly/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { OurlyClient } from "./api";
import { useClient } from "./hooks";

/** Thrown when the period_days table has not been created yet. */
export class PeriodNotSetUpError extends Error {
  constructor() {
    super("The period tracker needs a one-time database update before it can be used.");
    this.name = "PeriodNotSetUpError";
  }
}

type PgError = { message: string; code?: string } | null;

function check<T>(res: { data: T | null; error: PgError }): T {
  if (res.error) {
    const { code, message } = res.error;
    if (code === "PGRST205" || code === "42P01" || (/\bperiod_days\b/.test(message) && /not find|does not exist/i.test(message))) {
      throw new PeriodNotSetUpError();
    }
    throw new Error(message);
  }
  return res.data as T;
}

export const periodKeys = { days: ["period", "days"] as const };

/** Everything this person has logged, oldest first. A few rows a month, so no paging. */
export async function fetchPeriodDays(sb: OurlyClient): Promise<PeriodDay[]> {
  const rows = check(await sb.from("period_days").select("id, user_id, day, flow, symptoms, mood, notes").order("day"));
  return rows as PeriodDay[];
}

export type PeriodEntry = Omit<PeriodDay, "id" | "user_id">;

/** Save one day; an entry with nothing in it deletes that day instead. */
export async function savePeriodDay(sb: OurlyClient, entry: PeriodEntry): Promise<PeriodDay | null> {
  if (isEmptyPeriodDay(entry)) {
    await deletePeriodDay(sb, entry.day);
    return null;
  }
  const notes = entry.notes?.trim() || null;
  const row = check(
    await sb
      .from("period_days")
      .upsert({ ...entry, notes }, { onConflict: "user_id,day" })
      .select("id, user_id, day, flow, symptoms, mood, notes")
      .single(),
  );
  return row as unknown as PeriodDay;
}

export async function deletePeriodDay(sb: OurlyClient, day: string) {
  // RLS limits this to the caller's own rows.
  check(await sb.from("period_days").delete().eq("day", day));
}

export function usePeriodDays(enabled = true) {
  const sb = useClient();
  return useQuery({
    queryKey: periodKeys.days,
    queryFn: () => fetchPeriodDays(sb),
    enabled,
    retry: (count, err) => !(err instanceof PeriodNotSetUpError) && count < 2,
  });
}

export function usePeriodMutations() {
  const sb = useClient();
  const qc = useQueryClient();
  const key = periodKeys.days;

  const save = useMutation({
    mutationFn: (entry: PeriodEntry) => savePeriodDay(sb, entry),
    onMutate: async (entry) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<PeriodDay[]>(key);
      if (prev) {
        const rest = prev.filter((d) => d.day !== entry.day);
        const next = isEmptyPeriodDay(entry)
          ? rest
          : [...rest, { id: `pending-${entry.day}`, user_id: "", ...entry }].sort((a, b) => a.day.localeCompare(b.day));
        qc.setQueryData(key, next);
      }
      return { prev };
    },
    onError: (_e, _a, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });

  return { save };
}
