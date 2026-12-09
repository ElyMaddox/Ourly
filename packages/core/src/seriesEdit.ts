/**
 * Plans edits to repeating items. The data layer executes the plan.
 *
 *  - "this":      one occurrence changes -> an override row
 *  - "all":       the whole series changes -> update the series row
 *  - "following": this and every later occurrence -> end the series before this
 *                 occurrence and start a new series here
 *  - "next":      the next N occurrences -> before / changed (N) / after series
 */
import { formatRule, occurrenceStarts, parseRule, type Rule } from "./recurrence";
import type { Item } from "./types";

export type EditMode = "this" | "next" | "following" | "all";

/** Fields that an edit may change on an item. */
export type ItemChanges = Partial<
  Pick<Item, "title" | "notes" | "type_id" | "is_task" | "urgency" | "all_day" | "rrule" | "time_zone" | "progress">
> & {
  /** New start for the edited occurrence (ISO). */
  start_at?: string;
  /** New end for the edited occurrence (ISO). */
  end_at?: string;
};

/** A new series to insert; copies calendars and assignees from `copyLinksFrom`. */
export interface NewSeries {
  copyLinksFrom: string;
  values: Omit<Item, "id" | "created_by" | "created_at" | "updated_at" | "completed_at">;
}

export interface SeriesEditPlan {
  /** Update to apply to the original series row (null = leave it). */
  updateOriginal: Partial<Item> | null;
  /** Remove the original row entirely (its first occurrence was edited with "following"). */
  deleteOriginal: boolean;
  inserts: NewSeries[];
  /** "this" mode: an override for one occurrence. */
  override: {
    item_id: string;
    original_start: string;
    title?: string | null;
    notes?: string | null;
    start_at?: string | null;
    end_at?: string | null;
  } | null;
}

function seriesValues(item: Item): NewSeries["values"] {
  const { id: _id, created_by: _c, created_at: _ca, updated_at: _u, completed_at: _co, ...rest } = item;
  return rest;
}

/** Shift `iso` by `deltaMs`. */
function shift(iso: string | null, deltaMs: number): string | null {
  return iso ? new Date(new Date(iso).getTime() + deltaMs).toISOString() : null;
}

/** Occurrences of the series from its start, up to and including index `upto`. */
function listStarts(item: Item, rule: Rule, upto: number): Date[] {
  const dtstart = new Date((item.start_at ?? item.due_at)!);
  const out: Date[] = [];
  for (const at of occurrenceStarts(dtstart, item.time_zone, rule)) {
    out.push(at);
    if (out.length > upto) break;
  }
  return out;
}

function indexOfOccurrence(item: Item, rule: Rule, originalStart: Date): number {
  const dtstart = new Date((item.start_at ?? item.due_at)!);
  let i = 0;
  for (const at of occurrenceStarts(dtstart, item.time_zone, rule)) {
    if (at.getTime() === originalStart.getTime()) return i;
    if (at.getTime() > originalStart.getTime()) break;
    i++;
  }
  throw new Error("Occurrence is not part of this series");
}

/** Apply field changes to a series whose occurrence at `at` is being edited. */
function applyChanges(item: Item, at: Date, changes: ItemChanges): NewSeries["values"] {
  const values = seriesValues(item);
  const hasBlock = !!(item.start_at && item.end_at);
  const duration = hasBlock ? new Date(item.end_at!).getTime() - new Date(item.start_at!).getTime() : 0;
  const newStart = changes.start_at ? new Date(changes.start_at) : at;
  const newEnd = changes.end_at ? new Date(changes.end_at) : new Date(newStart.getTime() + duration);
  if (hasBlock) {
    values.start_at = newStart.toISOString();
    values.end_at = newEnd.toISOString();
  } else {
    values.due_at = newStart.toISOString();
  }
  const { start_at: _s, end_at: _e, ...rest } = changes;
  return { ...values, ...rest };
}

function ruleEndingBefore(rule: Rule, index: number, at: Date): Rule {
  const r: Rule = { ...rule };
  if (r.count) r.count = index;
  else r.until = new Date(at.getTime() - 1000);
  return r;
}

export function planSeriesEdit(args: {
  item: Item;
  originalStart: Date;
  mode: EditMode;
  changes: ItemChanges;
  /** For mode "next": how many occurrences, starting with this one. */
  n?: number;
}): SeriesEditPlan {
  const { item, originalStart, mode, changes } = args;
  const plan: SeriesEditPlan = { updateOriginal: null, deleteOriginal: false, inserts: [], override: null };

  if (!item.rrule || mode === "all") {
    const update: Partial<Item> = { ...changes };
    // Moving one occurrence of the whole series moves the series by the same amount.
    if (item.rrule && (changes.start_at || changes.end_at)) {
      const delta = changes.start_at ? new Date(changes.start_at).getTime() - originalStart.getTime() : 0;
      const hasBlock = !!(item.start_at && item.end_at);
      if (hasBlock) {
        update.start_at = shift(item.start_at, delta);
        update.end_at = changes.end_at
          ? new Date(new Date(update.start_at!).getTime() + (new Date(changes.end_at).getTime() - new Date(changes.start_at ?? originalStart).getTime())).toISOString()
          : shift(item.end_at, delta);
      } else {
        update.due_at = shift(item.due_at, delta);
        delete update.start_at;
        delete update.end_at;
      }
    }
    plan.updateOriginal = update;
    return plan;
  }

  if (mode === "this") {
    plan.override = {
      item_id: item.id,
      original_start: originalStart.toISOString(),
      ...(changes.title !== undefined && { title: changes.title }),
      ...(changes.notes !== undefined && { notes: changes.notes }),
      ...(changes.start_at !== undefined && { start_at: changes.start_at }),
      ...(changes.end_at !== undefined && { end_at: changes.end_at }),
    };
    return plan;
  }

  const rule = parseRule(item.rrule);
  const index = indexOfOccurrence(item, rule, originalStart);

  // Part 1: the original series stops before this occurrence.
  if (index === 0) plan.deleteOriginal = true;
  else plan.updateOriginal = { rrule: formatRule(ruleEndingBefore(rule, index, originalStart)) };

  const remaining = rule.count ? rule.count - index : undefined;

  if (mode === "following") {
    const changed = applyChanges(item, originalStart, changes);
    const newRule: Rule = changes.rrule ? parseRule(changes.rrule) : { ...rule, count: remaining };
    plan.inserts.push({ copyLinksFrom: item.id, values: { ...changed, rrule: formatRule(newRule) } });
    return plan;
  }

  // mode === "next"
  const n = Math.max(1, args.n ?? 1);
  const changedCount = remaining !== undefined ? Math.min(n, remaining) : n;
  const changed = applyChanges(item, originalStart, changes);
  plan.inserts.push({
    copyLinksFrom: item.id,
    values: { ...changed, rrule: formatRule({ ...rule, count: changedCount, until: undefined }) },
  });

  // Part 3: the rest of the original series resumes after the N changed ones.
  if (remaining === undefined || remaining > changedCount) {
    const starts = listStarts(item, rule, index + changedCount);
    const resumeAt = starts[index + changedCount];
    if (resumeAt && (!rule.until || resumeAt.getTime() <= rule.until.getTime())) {
      const after = seriesValues(item);
      if (item.start_at && item.end_at) {
        const duration = new Date(item.end_at).getTime() - new Date(item.start_at).getTime();
        after.start_at = resumeAt.toISOString();
        after.end_at = new Date(resumeAt.getTime() + duration).toISOString();
      } else {
        after.due_at = resumeAt.toISOString();
      }
      after.rrule = formatRule({ ...rule, count: remaining !== undefined ? remaining - changedCount : undefined });
      plan.inserts.push({ copyLinksFrom: item.id, values: after });
    }
  }
  return plan;
}
