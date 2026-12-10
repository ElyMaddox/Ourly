/**
 * Quick-add shorthand for the to-do box: a date (and optional time) at the end
 * of the text becomes the due date. "Call vet tomorrow 3pm" -> "Call vet",
 * due tomorrow at 3:00 PM. Only words at the very end count, so titles like
 * "Plan Friday party" stay as typed.
 */
import { addWallDays, fromWall, toWall } from "./tz";

export interface QuickAdd {
  title: string;
  /** Due instant, or null when no date was found. */
  due: Date | null;
  /** True when only a date was given (an all-day due date). */
  allDay: boolean;
}

const DAYS: Record<string, number> = {
  sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6,
};

/** "3pm", "3:30pm", "15:00", "9am" -> minutes after midnight. */
function parseTime(word: string): number | null {
  const m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)?$/i.exec(word);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  const ap = m[3]?.toLowerCase();
  if (min > 59) return null;
  if (ap) {
    if (h < 1 || h > 12) return null;
    if (ap.startsWith("p") && h !== 12) h += 12;
    if (ap.startsWith("a") && h === 12) h = 0;
  } else {
    // A bare number is a time only in 24-hour form ("15:00"); "3" alone is ambiguous.
    if (!m[2] || h > 23) return null;
  }
  return h * 60 + min;
}

export function parseQuickAdd(text: string, now: Date, tz: string): QuickAdd {
  const plain = { title: text.trim(), due: null, allDay: false };
  let words = text.trim().split(/\s+/);
  if (words.length < 2) return plain;

  // Optional trailing time: "... 3pm" or "... at 3pm".
  let minutes: number | null = null;
  const t = parseTime(words.at(-1)!);
  if (t !== null) {
    minutes = t;
    words = words.slice(0, -1);
    if (words.at(-1)?.toLowerCase() === "at") words = words.slice(0, -1);
  }

  // The date word, optionally with "on", "by", "due" or "next" before it.
  const today = toWall(now, tz);
  const word = words.at(-1)?.toLowerCase() ?? "";
  let offset: number | null = null;
  if (word === "today" || word === "tonight") offset = 0;
  else if (word === "tomorrow" || word === "tmr" || word === "tmrw") offset = 1;
  else if (word in DAYS) {
    offset = (DAYS[word]! - today.weekday + 7) % 7 || 7; // "fri" on a Friday means next Friday
  }
  if (offset === null) {
    // A time with no date means today ("call mom 5pm").
    if (minutes === null || words.length < 1) return plain;
    offset = 0;
  } else {
    words = words.slice(0, -1);
    if (words.at(-1)?.toLowerCase() === "next" && word in DAYS) words = words.slice(0, -1);
    if (["on", "by", "due"].includes(words.at(-1)?.toLowerCase() ?? "")) words = words.slice(0, -1);
  }
  if (word === "tonight" && minutes === null) minutes = 20 * 60;

  const title = words.join(" ").trim();
  if (!title) return plain;
  const day = addWallDays({ ...today, hour: 0, minute: 0, second: 0 }, offset);
  const due = fromWall({ ...day, hour: Math.floor((minutes ?? 0) / 60), minute: (minutes ?? 0) % 60, second: 0 }, tz);
  return { title, due, allDay: minutes === null };
}
