/**
 * Travel ideas: pure helpers for rough prices, searching and sorting the
 * places the family wants to go. No I/O here.
 */
import { dayAfter, fromInputs } from "./itemForm";
import { normalizeShoppingName } from "./shopping";
import type { Item, UUID } from "./types";

export type TravelStatus = "idea" | "planning" | "booked" | "been";
export type TravelCostPer = "trip" | "person" | "night";

/** One line of a trip's to-do/packing list. */
export interface TravelCheck {
  text: string;
  done: boolean;
}

export interface TravelIdea {
  id: UUID;
  /** null = the creator's personal ideas. */
  family_id: UUID | null;
  user_id: UUID;
  /** Where: "Lisbon, Portugal". */
  destination: string;
  status: TravelStatus;
  /** Rough price in whole dollars; either end may be missing. */
  cost_low: number | null;
  cost_high: number | null;
  cost_per: TravelCostPer;
  /** Free text: "Spring", "October 2027". */
  best_time: string | null;
  nights: number | null;
  link: string | null;
  notes: string | null;
  favorite: boolean;
  /** "YYYY-MM-DD" trip dates, once it's real. */
  start_date: string | null;
  end_date: string | null;
  /** The all-day Planner event made from this trip, if any. */
  item_id: UUID | null;
  /** Profile ids of people who said "I'm in". */
  interested: UUID[];
  checklist: TravelCheck[];
  created_at: string;
  updated_at: string;
}

export const TRAVEL_LIMITS = {
  destination: 120, bestTime: 80, link: 2000, notes: 4000, cost: 10_000_000, nights: 365, checklist: 200, checkText: 200,
} as const;

export const TRAVEL_STATUSES: { value: TravelStatus; label: string; icon: string }[] = [
  { value: "idea", label: "Idea", icon: "💭" },
  { value: "planning", label: "Planning", icon: "🗺️" },
  { value: "booked", label: "Booked", icon: "🎟️" },
  { value: "been", label: "Been there", icon: "✅" },
];

export const TRAVEL_COST_PER: { value: TravelCostPer; label: string }[] = [
  { value: "trip", label: "for the trip" },
  { value: "person", label: "per person" },
  { value: "night", label: "per night" },
];

/**
 * Read a typed price into whole dollars: "1500", "$1,500", "1.5k", "2K".
 * Returns null for blank or unreadable input.
 */
export function parseMoney(text: string | null | undefined): number | null {
  const t = (text ?? "").trim().toLowerCase().replace(/[$,\s]|usd/g, "");
  if (!t) return null;
  const m = /^(\d+(?:\.\d+)?|\.\d+)(k|m)?$/.exec(t);
  if (!m) return null;
  const n = parseFloat(m[1]!) * (m[2] === "k" ? 1_000 : m[2] === "m" ? 1_000_000 : 1);
  if (!Number.isFinite(n)) return null;
  return Math.min(TRAVEL_LIMITS.cost, Math.round(n));
}

/**
 * A typed price or range ("1500", "$1,200-2k", "800 to 1,000") as low/high.
 * A single number fills low only. Reversed ranges are swapped.
 */
export function parseCostRange(text: string | null | undefined): { low: number | null; high: number | null } | null {
  const t = (text ?? "").trim();
  if (!t) return { low: null, high: null };
  const parts = t.split(/\s*(?:-|–|—|to)\s*/i).filter(Boolean);
  if (parts.length === 1) {
    const n = parseMoney(parts[0]);
    return n === null ? null : { low: n, high: null };
  }
  if (parts.length !== 2) return null;
  let a = parseMoney(parts[0]);
  let b = parseMoney(parts[1]);
  if (a === null || b === null) return null;
  if (b < a) [a, b] = [b, a];
  return { low: a, high: a === b ? null : b };
}

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;

/** The range as typed back into the editor: "1,500–2,000" style, no unit. */
export function costRangeInput(low: number | null, high: number | null): string {
  if (low === null && high === null) return "";
  if (low === null) return usd(high!);
  if (high === null || high === low) return usd(low);
  return `${usd(low)}–${high.toLocaleString("en-US")}`;
}

/** "$1,500–2,000 per person", "about $800", "up to $3,000 for the trip", or null. */
export function formatCost(idea: Pick<TravelIdea, "cost_low" | "cost_high" | "cost_per">): string | null {
  const { cost_low: low, cost_high: high } = idea;
  const per = idea.cost_per === "person" ? " per person" : idea.cost_per === "night" ? " a night" : "";
  if (low === null && high === null) return null;
  if (low === null) return `up to ${usd(high!)}${per}`;
  if (high === null || high === low) return `about ${usd(low)}${per}`;
  return `${usd(low)}–${high.toLocaleString("en-US")}${per}`;
}

/**
 * A rough total for the trip when the price is per night and the nights are
 * known, or for the whole family when it is per person. Null otherwise.
 */
export function estimateTotal(
  idea: Pick<TravelIdea, "cost_low" | "cost_high" | "cost_per" | "nights" | "start_date" | "end_date">,
  people = 1,
): { low: number; high: number } | null {
  const low = idea.cost_low ?? idea.cost_high;
  const high = idea.cost_high ?? idea.cost_low;
  if (low === null || high === null) return null;
  const times = idea.cost_per === "night" ? tripNights(idea) : idea.cost_per === "person" ? people : null;
  if (!times || times <= 0) return null;
  return { low: low * times, high: high * times };
}

/** Midpoint price used for "cheapest first" sorting; null when no price. */
function midCost(i: Pick<TravelIdea, "cost_low" | "cost_high">): number | null {
  if (i.cost_low === null && i.cost_high === null) return null;
  return ((i.cost_low ?? i.cost_high!) + (i.cost_high ?? i.cost_low!)) / 2;
}

/** Ideas whose destination, notes or timing contain every word of the query. */
export function searchTravel<T extends Pick<TravelIdea, "destination" | "notes" | "best_time">>(ideas: T[], query: string): T[] {
  const words = normalizeShoppingName(query).split(" ").filter(Boolean);
  if (!words.length) return ideas;
  return ideas.filter((i) => {
    const hay = normalizeShoppingName([i.destination, i.notes ?? "", i.best_time ?? ""].join(" "));
    return words.every((w) => hay.includes(w));
  });
}

export type TravelSort = "name" | "recent" | "cheapest" | "soonest";

/**
 * Favorites first, places already visited last, then by the chosen order.
 * "cheapest" puts ideas without a price after priced ones; "soonest" puts
 * dated trips first by start date.
 */
export function sortTravel<T extends Pick<TravelIdea, "destination" | "favorite" | "status" | "created_at" | "cost_low" | "cost_high" | "start_date">>(
  ideas: T[],
  sort: TravelSort = "name",
): T[] {
  return [...ideas].sort((a, b) => {
    const beenA = a.status === "been";
    const beenB = b.status === "been";
    if (beenA !== beenB) return beenA ? 1 : -1;
    if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
    if (sort === "recent") return b.created_at.localeCompare(a.created_at);
    if (sort === "soonest") {
      const x = a.start_date ?? "9999";
      const y = b.start_date ?? "9999";
      if (x !== y) return x.localeCompare(y);
    }
    if (sort === "cheapest") {
      const x = midCost(a);
      const y = midCost(b);
      if (x !== y) {
        if (x === null) return 1;
        if (y === null) return -1;
        return x - y;
      }
    }
    return a.destination.localeCompare(b.destination, undefined, { sensitivity: "base" });
  });
}

// ---------------------------------------------------------------------------
// Trip dates
// ---------------------------------------------------------------------------
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Whole days from date a to date b ("YYYY-MM-DD"); calendar days, no time zones. */
export function daysBetween(a: string, b: string): number | null {
  const x = DATE_RE.exec(a);
  const y = DATE_RE.exec(b);
  if (!x || !y) return null;
  const ms = Date.UTC(+y[1]!, +y[2]! - 1, +y[3]!) - Date.UTC(+x[1]!, +x[2]! - 1, +x[3]!);
  return Math.round(ms / 86_400_000);
}

/** Nights from trip dates, or the typed nights when there are no dates. */
export function tripNights(idea: Pick<TravelIdea, "start_date" | "end_date" | "nights">): number | null {
  if (idea.start_date && idea.end_date) {
    const d = daysBetween(idea.start_date, idea.end_date);
    if (d !== null && d >= 0) return d;
  }
  return idea.nights;
}

/** "Jun 3 – 8, 2027", "Jun 28 – Jul 2, 2027", "Dec 30, 2026 – Jan 3, 2027", or "Jun 3, 2027". */
export function formatTripDates(start: string | null, end: string | null): string | null {
  const s = start ? DATE_RE.exec(start) : null;
  const e = end ? DATE_RE.exec(end) : null;
  if (!s) return null;
  const sm = MONTHS[+s[2]! - 1];
  const sd = +s[3]!;
  if (!e || end === start) return `${sm} ${sd}, ${s[1]}`;
  const em = MONTHS[+e[2]! - 1];
  const ed = +e[3]!;
  if (s[1] !== e[1]) return `${sm} ${sd}, ${s[1]} – ${em} ${ed}, ${e[1]}`;
  if (s[2] !== e[2]) return `${sm} ${sd} – ${em} ${ed}, ${e[1]}`;
  return `${sm} ${sd} – ${ed}, ${e[1]}`;
}

/**
 * How far off the trip is, from today's date in the viewer's time zone:
 * "tomorrow", "in 12 days", "in 3 months", "happening now", or null once it's over
 * or when there are no dates.
 */
export function tripCountdown(start: string | null, end: string | null, today: string): string | null {
  if (!start) return null;
  const until = daysBetween(today, start);
  if (until === null) return null;
  if (until > 0) {
    if (until === 1) return "tomorrow";
    if (until < 60) return `in ${until} days`;
    return `in ${Math.round(until / 30.4)} months`;
  }
  const left = daysBetween(today, end ?? start);
  if (left !== null && left >= 0) return until === 0 ? "starts today" : "happening now";
  return null;
}

/** An all-day Planner event covering the trip dates, in the viewer's time zone. */
export function tripCalendarDraft(
  idea: Pick<TravelIdea, "destination" | "start_date" | "end_date" | "notes">,
  tz: string,
  typeId: UUID | null,
): Pick<Item, "title" | "notes" | "type_id" | "is_task" | "all_day" | "start_at" | "end_at" | "time_zone"> | null {
  if (!idea.start_date || !DATE_RE.test(idea.start_date)) return null;
  const end = idea.end_date && idea.end_date >= idea.start_date ? idea.end_date : idea.start_date;
  return {
    title: `✈️ ${idea.destination}`.slice(0, 200),
    notes: idea.notes,
    type_id: typeId,
    is_task: false,
    all_day: true,
    start_at: fromInputs(idea.start_date, "00:00", tz).toISOString(),
    end_at: dayAfter(end, tz).toISOString(),
    time_zone: tz,
  };
}

// ---------------------------------------------------------------------------
// Who's in, checklist, maps
// ---------------------------------------------------------------------------
/** Add or remove someone from the "I'm in" list. */
export function toggleInterest(ids: UUID[], who: UUID): UUID[] {
  return ids.includes(who) ? ids.filter((x) => x !== who) : [...ids, who];
}

/** Checklist from stored JSON, tolerating anything malformed. */
export function readChecklist(raw: unknown): TravelCheck[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((c) =>
    c && typeof c === "object" && typeof (c as TravelCheck).text === "string" && (c as TravelCheck).text.trim()
      ? [{ text: (c as TravelCheck).text.trim().slice(0, TRAVEL_LIMITS.checkText), done: !!(c as TravelCheck).done }]
      : [],
  ).slice(0, TRAVEL_LIMITS.checklist);
}

/** Add typed or pasted lines to a checklist (one item per line, bullets dropped, no exact repeats). */
export function addChecklistLines(list: TravelCheck[], text: string): TravelCheck[] {
  const have = new Set(list.map((c) => c.text.toLowerCase()));
  const out = [...list];
  for (const raw of text.split(/\r?\n/)) {
    const t = raw.replace(/^\s*(?:[-*•·]|\[[ x]?\]|\d+[.)])\s*/i, "").trim().slice(0, TRAVEL_LIMITS.checkText);
    if (!t || have.has(t.toLowerCase())) continue;
    have.add(t.toLowerCase());
    out.push({ text: t, done: false });
  }
  return out.slice(0, TRAVEL_LIMITS.checklist);
}

/** A Google Maps search link for the destination. */
export function mapsUrl(destination: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destination.trim())}`;
}

/**
 * Sum of rough prices for the given ideas (midpoint of each range), skipping
 * unpriced ones. Nightly prices count every night; per-person prices count
 * everyone who said "I'm in" (at least one).
 */
export function roughTotal(
  ideas: Pick<TravelIdea, "cost_low" | "cost_high" | "cost_per" | "nights" | "start_date" | "end_date" | "interested">[],
): number {
  let sum = 0;
  for (const i of ideas) {
    const mid = midCost(i);
    if (mid === null) continue;
    if (i.cost_per === "night") {
      const n = tripNights(i);
      if (n) sum += mid * n;
    } else if (i.cost_per === "person") sum += mid * Math.max(1, i.interested.length);
    else sum += mid;
  }
  return Math.round(sum);
}
