import { localTimeZone, resolveTypeColor, type Calendar, type Profile } from "@ourly/core";
import { useCalendars, useFamilies, useProfile, useTypeLookup } from "@ourly/data";
import { useCallback, useMemo } from "react";

/** Everything most screens need: me, my families, calendars, people, type colors. */
export function useAppData() {
  const profile = useProfile();
  const families = useFamilies();
  const calendars = useCalendars();
  const me = profile.data;
  const lookup = useTypeLookup(me?.id);

  const people = useMemo(() => {
    const map = new Map<string, Profile>();
    if (me) map.set(me.id, me);
    for (const f of families.data ?? []) for (const m of f.members) map.set(m.user_id, m.profile);
    return map;
  }, [me, families.data]);

  const calendarList: Calendar[] = useMemo(() => calendars.data ?? [], [calendars.data]);
  const personalCalendar = calendarList.find((c) => c.kind === "personal" && c.owner_id === me?.id);
  const familyCalendars = useMemo(() => calendarList.filter((c) => c.kind === "family"), [calendarList]);
  const familyCalendarIds = useMemo(() => new Set(familyCalendars.map((c) => c.id)), [familyCalendars]);

  const colorFor = useCallback(
    (typeId: string | null) => resolveTypeColor(typeId, me?.id ?? "", lookup.types, lookup.colors),
    [me?.id, lookup.types, lookup.colors],
  );

  return {
    me,
    tz: me?.time_zone || localTimeZone(),
    weekStart: me?.week_start ?? 0,
    archiveAfterDays: me?.archive_after_days ?? 3,
    families: families.data ?? [],
    calendars: calendarList,
    personalCalendar,
    familyCalendars,
    familyCalendarIds,
    people,
    types: lookup.list,
    typeMap: lookup.types,
    colorFor,
    loading: profile.isLoading || families.isLoading || calendars.isLoading || lookup.loading,
    error: profile.error ?? families.error ?? calendars.error ?? null,
    refetch: () => Promise.all([profile.refetch(), families.refetch(), calendars.refetch()]),
  };
}

export type AppData = ReturnType<typeof useAppData>;
