import { fromWall, toWall } from "@ourly/core";

const pad = (n: number) => String(n).padStart(2, "0");

/** "YYYY-MM-DD" for a date input, in tz. */
export function toInputDate(d: Date, tz: string): string {
  const w = toWall(d, tz);
  return `${w.year}-${pad(w.month)}-${pad(w.day)}`;
}

/** "HH:MM" for a time input, in tz. */
export function toInputTime(d: Date, tz: string): string {
  const w = toWall(d, tz);
  return `${pad(w.hour)}:${pad(w.minute)}`;
}

/** Instant from date + time inputs, read in tz. */
export function fromInputs(date: string, time: string, tz: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = (time || "00:00").split(":").map(Number);
  return fromWall({ year: y!, month: m!, day: d!, hour: hh ?? 0, minute: mm ?? 0, second: 0 }, tz);
}

/** Midnight after the given date input, in tz. */
export function dayAfter(date: string, tz: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const next = new Date(Date.UTC(y!, m! - 1, d! + 1));
  return fromWall({ year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: next.getUTCDate(), hour: 0, minute: 0, second: 0 }, tz);
}
