/**
 * Data access for every frontend. Plain async functions that take a Supabase
 * client, so web, iPhone and scripts all share them. React hooks wrap these in
 * hooks.ts.
 */
import {
  formatRule,
  parseRule,
  planSeriesEdit,
  type Calendar,
  type DateRange,
  type EditMode,
  type Family,
  type FamilyMember,
  type Item,
  type ItemChanges,
  type ItemType,
  type ItemWithLinks,
  type OccurrenceOverride,
  type Profile,
  type UserTypeColor,
} from "@ourly/core";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

export type OurlyClient = SupabaseClient<Database>;

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------
export async function fetchMyProfile(sb: OurlyClient): Promise<Profile> {
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) throw new Error("Not signed in");
  return check(await sb.from("profiles").select("*").eq("id", auth.user.id).single()) as Profile;
}

export async function updateMyProfile(sb: OurlyClient, id: string, changes: Partial<Omit<Profile, "id">>) {
  check(await sb.from("profiles").update(changes).eq("id", id));
}

// ---------------------------------------------------------------------------
// Families
// ---------------------------------------------------------------------------
export interface FamilyWithMembers extends Family {
  members: (FamilyMember & { profile: Profile })[];
}

export async function fetchFamilies(sb: OurlyClient): Promise<FamilyWithMembers[]> {
  const families = check(await sb.from("families").select("*").order("created_at")) as Family[];
  if (!families.length) return [];
  const members = check(
    await sb.from("family_members").select("*").in("family_id", families.map((f) => f.id)),
  ) as FamilyMember[];
  const profiles = check(
    await sb.from("profiles").select("*").in("id", [...new Set(members.map((m) => m.user_id))]),
  ) as Profile[];
  const byId = new Map(profiles.map((p) => [p.id, p]));
  return families.map((f) => ({
    ...f,
    members: members
      .filter((m) => m.family_id === f.id && byId.has(m.user_id))
      .map((m) => ({ ...m, profile: byId.get(m.user_id)! })),
  }));
}

export async function createFamily(sb: OurlyClient, name: string): Promise<string> {
  return check(await sb.rpc("create_family", { family_name: name }));
}

export async function createFamilyInvite(sb: OurlyClient, familyId: string): Promise<string> {
  return check(await sb.rpc("create_family_invite", { fid: familyId }));
}

export async function joinFamily(sb: OurlyClient, code: string): Promise<string> {
  return check(await sb.rpc("join_family", { invite_code: code }));
}

export async function leaveFamily(sb: OurlyClient, familyId: string, userId: string) {
  check(await sb.from("family_members").delete().eq("family_id", familyId).eq("user_id", userId));
}

// ---------------------------------------------------------------------------
// Calendars, types, colors
// ---------------------------------------------------------------------------
export async function fetchCalendars(sb: OurlyClient): Promise<Calendar[]> {
  return check(await sb.from("calendars").select("*").order("kind").order("created_at")) as Calendar[];
}

export async function fetchTypes(sb: OurlyClient): Promise<ItemType[]> {
  return check(await sb.from("item_types").select("*").order("sort_order").order("name")) as ItemType[];
}

export async function fetchMyColors(sb: OurlyClient, userId: string): Promise<UserTypeColor[]> {
  return check(await sb.from("user_type_colors").select("*").eq("user_id", userId)) as UserTypeColor[];
}

/** Set the viewer's color for a type. Also how an unknown type is "added". */
export async function setTypeColor(sb: OurlyClient, userId: string, typeId: string, color: string) {
  check(
    await sb.from("user_type_colors").upsert({ user_id: userId, type_id: typeId, color }, { onConflict: "user_id,type_id" }),
  );
}

export async function createCustomType(sb: OurlyClient, userId: string, name: string, color: string): Promise<ItemType> {
  const type = check(
    await sb.from("item_types").insert({ name, default_color: color, owner_id: userId }).select().single(),
  ) as ItemType;
  await setTypeColor(sb, userId, type.id, color);
  return type;
}

export async function deleteCustomType(sb: OurlyClient, typeId: string) {
  check(await sb.from("item_types").delete().eq("id", typeId));
}

// ---------------------------------------------------------------------------
// Items
// ---------------------------------------------------------------------------
async function attachLinks(sb: OurlyClient, items: Item[]): Promise<ItemWithLinks[]> {
  if (!items.length) return [];
  const ids = items.map((i) => i.id);
  const [cals, assignees] = await Promise.all([
    sb.from("item_calendars").select("*").in("item_id", ids),
    sb.from("item_assignees").select("*").in("item_id", ids),
  ]);
  const calRows = check(cals);
  const asRows = check(assignees);
  return items.map((i) => ({
    ...i,
    calendar_ids: calRows.filter((r) => r.item_id === i.id).map((r) => r.calendar_id),
    assignee_ids: asRows.filter((r) => r.item_id === i.id).map((r) => r.user_id),
  }));
}

export interface ItemsInRange {
  items: ItemWithLinks[];
  overrides: OccurrenceOverride[];
}

/** Items that can appear between range.start and range.end (repeating series included). */
export async function fetchItemsInRange(sb: OurlyClient, range: DateRange): Promise<ItemsInRange> {
  const s = range.start.toISOString();
  const e = range.end.toISOString();
  const items = check(
    await sb
      .from("items")
      .select("*")
      .or(
        `and(rrule.not.is.null,or(start_at.lt.${e},due_at.lt.${e})),and(start_at.lt.${e},end_at.gt.${s}),and(due_at.gte.${s},due_at.lt.${e})`,
      ),
  ) as Item[];
  const withLinks = await attachLinks(sb, items);
  const recurringIds = items.filter((i) => i.rrule).map((i) => i.id);
  const overrides = recurringIds.length
    ? (check(await sb.from("item_occurrences").select("*").in("item_id", recurringIds)) as OccurrenceOverride[])
    : [];
  return { items: withLinks, overrides };
}

/** Every task (dated or not) for the to-do list. */
export async function fetchTasks(sb: OurlyClient): Promise<ItemWithLinks[]> {
  const items = check(await sb.from("items").select("*").eq("is_task", true)) as Item[];
  return attachLinks(sb, items);
}

export type ItemDraft = Omit<Item, "id" | "created_by" | "created_at" | "updated_at">;

async function setLinks(sb: OurlyClient, itemId: string, calendarIds?: string[], assigneeIds?: string[]) {
  if (calendarIds) {
    check(await sb.from("item_calendars").delete().eq("item_id", itemId).not("calendar_id", "in", `(${calendarIds.join(",") || "00000000-0000-0000-0000-000000000000"})`));
    if (calendarIds.length) {
      check(
        await sb
          .from("item_calendars")
          .upsert(calendarIds.map((calendar_id) => ({ item_id: itemId, calendar_id })), { ignoreDuplicates: true }),
      );
    }
  }
  if (assigneeIds) {
    check(await sb.from("item_assignees").delete().eq("item_id", itemId).not("user_id", "in", `(${assigneeIds.join(",") || "00000000-0000-0000-0000-000000000000"})`));
    if (assigneeIds.length) {
      check(
        await sb
          .from("item_assignees")
          .upsert(assigneeIds.map((user_id) => ({ item_id: itemId, user_id })), { ignoreDuplicates: true }),
      );
    }
  }
}

export async function createItem(
  sb: OurlyClient,
  draft: Partial<ItemDraft> & Pick<ItemDraft, "title">,
  calendarIds: string[],
  assigneeIds: string[] = [],
): Promise<Item> {
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) throw new Error("Not signed in");
  const item = check(
    await sb.from("items").insert({ ...draft, created_by: auth.user.id }).select().single(),
  ) as Item;
  await setLinks(sb, item.id, calendarIds, assigneeIds);
  return item;
}

export async function updateItem(
  sb: OurlyClient,
  id: string,
  changes: Partial<ItemDraft>,
  calendarIds?: string[],
  assigneeIds?: string[],
) {
  if (Object.keys(changes).length) check(await sb.from("items").update(changes).eq("id", id));
  await setLinks(sb, id, calendarIds, assigneeIds);
}

export async function deleteItem(sb: OurlyClient, id: string) {
  check(await sb.from("items").delete().eq("id", id));
}

/** Edit a repeating item in one of the four modes. */
export async function editSeries(
  sb: OurlyClient,
  args: {
    item: ItemWithLinks;
    originalStart: Date;
    mode: EditMode;
    changes: ItemChanges;
    n?: number;
    calendarIds?: string[];
    assigneeIds?: string[];
  },
) {
  const plan = planSeriesEdit(args);
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) throw new Error("Not signed in");

  if (plan.override) {
    check(await sb.from("item_occurrences").upsert(plan.override, { onConflict: "item_id,original_start" }));
    return;
  }
  for (const ins of plan.inserts) {
    const created = check(
      await sb.from("items").insert({ ...ins.values, created_by: auth.user.id }).select().single(),
    ) as Item;
    await setLinks(sb, created.id, args.calendarIds ?? args.item.calendar_ids, args.assigneeIds ?? args.item.assignee_ids);
  }
  if (plan.deleteOriginal) {
    check(await sb.from("items").delete().eq("id", args.item.id));
  } else if (plan.updateOriginal) {
    const { calendar_ids: _c, assignee_ids: _a, ...update } = plan.updateOriginal as Partial<ItemWithLinks>;
    check(await sb.from("items").update(update).eq("id", args.item.id));
    if (args.mode === "all" || !args.item.rrule) await setLinks(sb, args.item.id, args.calendarIds, args.assigneeIds);
  }
}

/** Delete one occurrence, this and following, or the whole series. */
export async function deleteOccurrence(
  sb: OurlyClient,
  item: Item,
  originalStart: Date,
  mode: "this" | "following" | "all",
) {
  if (!item.rrule || mode === "all") return deleteItem(sb, item.id);
  if (mode === "this") {
    check(
      await sb
        .from("item_occurrences")
        .upsert({ item_id: item.id, original_start: originalStart.toISOString(), cancelled: true }, { onConflict: "item_id,original_start" }),
    );
    return;
  }
  const plan = planSeriesEdit({ item, originalStart, mode: "following", changes: {} });
  if (plan.deleteOriginal) return deleteItem(sb, item.id);
  check(await sb.from("items").update(plan.updateOriginal!).eq("id", item.id));
}

/** Check off (or un-check) a task, or one occurrence of a repeating task. */
export async function setCompleted(sb: OurlyClient, item: Item, done: boolean, originalStart?: Date) {
  const completed_at = done ? new Date().toISOString() : null;
  if (item.rrule && originalStart) {
    check(
      await sb
        .from("item_occurrences")
        .upsert({ item_id: item.id, original_start: originalStart.toISOString(), completed_at }, { onConflict: "item_id,original_start" }),
    );
    return;
  }
  const progress = done ? 100 : item.progress >= 100 ? 0 : item.progress;
  check(await sb.from("items").update({ completed_at, progress }).eq("id", item.id));
}

/** Set how far along a task is (0-100). Reaching 100 checks it off; dropping below un-checks it. */
export async function setProgress(sb: OurlyClient, item: Item, progress: number) {
  const value = Math.max(0, Math.min(100, Math.round(progress)));
  const completed_at = value >= 100 ? (item.completed_at ?? new Date().toISOString()) : null;
  check(await sb.from("items").update({ progress: value, completed_at }).eq("id", item.id));
}

/** Turn a to-do into a calendar block, or back into an undated to-do. */
export async function scheduleItem(sb: OurlyClient, id: string, start: Date | null, end: Date | null) {
  check(
    await sb
      .from("items")
      .update({ start_at: start?.toISOString() ?? null, end_at: end?.toISOString() ?? null, ...(start ? {} : { rrule: null }) })
      .eq("id", id),
  );
}

/** Build an RRULE string from editor fields. */
export function buildRule(fields: {
  freq: "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
  interval: number;
  byDay?: number[];
  ends: { kind: "never" } | { kind: "on"; date: Date } | { kind: "after"; count: number };
}): string {
  return formatRule({
    freq: fields.freq,
    interval: Math.max(1, fields.interval),
    byDay: fields.freq === "WEEKLY" || fields.freq === "DAILY" ? fields.byDay : undefined,
    count: fields.ends.kind === "after" ? fields.ends.count : undefined,
    until: fields.ends.kind === "on" ? fields.ends.date : undefined,
  });
}

export { parseRule };

// ---------------------------------------------------------------------------
// Realtime
// ---------------------------------------------------------------------------
/** Call `onChange` whenever an item the viewer can see changes. Returns unsubscribe. */
export function subscribeToItems(sb: OurlyClient, onChange: () => void): () => void {
  const channel = sb
    .channel("ourly-items")
    .on("postgres_changes", { event: "*", schema: "public", table: "items" }, onChange)
    .on("postgres_changes", { event: "*", schema: "public", table: "item_calendars" }, onChange)
    .on("postgres_changes", { event: "*", schema: "public", table: "item_assignees" }, onChange)
    .on("postgres_changes", { event: "*", schema: "public", table: "item_occurrences" }, onChange)
    .subscribe();
  return () => {
    void sb.removeChannel(channel);
  };
}
