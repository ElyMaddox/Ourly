import { describe, expect, it } from "vitest";
import { parseQuickAdd } from "../src";

const tz = "America/New_York";
const now = new Date("2026-12-10T15:00:00Z"); // Thu Dec 10, 10:00 AM in New York
const iso = (s: string) => {
  const r = parseQuickAdd(s, now, tz);
  return [r.title, r.due?.toISOString() ?? null, r.allDay];
};

describe("parseQuickAdd", () => {
  it("leaves plain titles alone", () => {
    expect(iso("Buy milk")).toEqual(["Buy milk", null, false]);
    expect(iso("Plan Friday party")).toEqual(["Plan Friday party", null, false]);
    expect(iso("tomorrow")).toEqual(["tomorrow", null, false]);
    expect(iso("Read chapter 3")).toEqual(["Read chapter 3", null, false]);
  });
  it("reads a trailing day", () => {
    expect(iso("Call vet tomorrow")).toEqual(["Call vet", "2026-12-11T05:00:00.000Z", true]);
    expect(iso("Pay rent today")).toEqual(["Pay rent", "2026-12-10T05:00:00.000Z", true]);
    expect(iso("Taxes by fri")).toEqual(["Taxes", "2026-12-11T05:00:00.000Z", true]);
    expect(iso("Groceries on Monday")).toEqual(["Groceries", "2026-12-14T05:00:00.000Z", true]);
    expect(iso("Haircut next thursday")).toEqual(["Haircut", "2026-12-17T05:00:00.000Z", true]); // today is Thu -> next week
  });
  it("reads a trailing time", () => {
    expect(iso("Call vet tomorrow 3pm")).toEqual(["Call vet", "2026-12-11T20:00:00.000Z", false]);
    expect(iso("Call vet tomorrow at 3:30pm")).toEqual(["Call vet", "2026-12-11T20:30:00.000Z", false]);
    expect(iso("Call mom 5pm")).toEqual(["Call mom", "2026-12-10T22:00:00.000Z", false]);
    expect(iso("Standup sat 09:15")).toEqual(["Standup", "2026-12-12T14:15:00.000Z", false]);
    expect(iso("Lunch tomorrow 12pm")).toEqual(["Lunch", "2026-12-11T17:00:00.000Z", false]);
    expect(iso("Movie tonight")).toEqual(["Movie", "2026-12-11T01:00:00.000Z", false]);
  });
});
