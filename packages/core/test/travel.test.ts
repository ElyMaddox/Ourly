import { describe, expect, it } from "vitest";
import {
  costRangeInput,
  estimateTotal,
  formatCost,
  parseCostRange,
  parseMoney,
  addChecklistLines,
  daysBetween,
  formatTripDates,
  mapsUrl,
  readChecklist,
  roughTotal,
  toggleInterest,
  tripCalendarDraft,
  tripCountdown,
  tripNights,
  searchTravel,
  sortTravel,
  type TravelIdea,
} from "../src";

let n = 0;
function idea(over: Partial<TravelIdea> = {}): TravelIdea {
  n++;
  return {
    id: `t${n}`,
    family_id: "f1",
    user_id: "u1",
    destination: `Place ${n}`,
    status: "idea",
    cost_low: null,
    cost_high: null,
    cost_per: "trip",
    best_time: null,
    nights: null,
    link: null,
    notes: null,
    favorite: false,
    start_date: null,
    end_date: null,
    item_id: null,
    interested: [],
    checklist: [],
    created_at: `2026-12-10T00:00:${String(n % 60).padStart(2, "0")}Z`,
    updated_at: "2026-12-10T00:00:00Z",
    ...over,
  };
}

describe("parseMoney", () => {
  it("reads plain, formatted and shorthand prices", () => {
    expect(parseMoney("1500")).toBe(1500);
    expect(parseMoney("$1,500")).toBe(1500);
    expect(parseMoney("1.5k")).toBe(1500);
    expect(parseMoney("2K")).toBe(2000);
    expect(parseMoney("$99.60")).toBe(100);
    expect(parseMoney(" 300 usd ")).toBe(300);
  });
  it("returns null for blank or unreadable input", () => {
    expect(parseMoney("")).toBeNull();
    expect(parseMoney("cheap")).toBeNull();
    expect(parseMoney("-5")).toBeNull();
  });
});

describe("parseCostRange", () => {
  it("treats a single number as a rough price", () => {
    expect(parseCostRange("$800")).toEqual({ low: 800, high: null });
  });
  it("reads ranges with dashes or 'to', swapping reversed ends", () => {
    expect(parseCostRange("1,200-2k")).toEqual({ low: 1200, high: 2000 });
    expect(parseCostRange("$1,200 – $2,000")).toEqual({ low: 1200, high: 2000 });
    expect(parseCostRange("3000 to 2000")).toEqual({ low: 2000, high: 3000 });
    expect(parseCostRange("500-500")).toEqual({ low: 500, high: null });
  });
  it("is empty for blank and null for nonsense", () => {
    expect(parseCostRange("  ")).toEqual({ low: null, high: null });
    expect(parseCostRange("about a grand")).toBeNull();
    expect(parseCostRange("1-2-3")).toBeNull();
  });
  it("round-trips with costRangeInput", () => {
    for (const [low, high] of [[1500, 2500], [800, null], [null, null]] as const) {
      expect(parseCostRange(costRangeInput(low, high))).toEqual({ low, high });
    }
  });
});

describe("formatCost", () => {
  it("describes ranges, single prices and caps", () => {
    expect(formatCost({ cost_low: 1500, cost_high: 2000, cost_per: "person" })).toBe("$1,500–2,000 per person");
    expect(formatCost({ cost_low: 800, cost_high: null, cost_per: "trip" })).toBe("about $800");
    expect(formatCost({ cost_low: null, cost_high: 3000, cost_per: "trip" })).toBe("up to $3,000");
    expect(formatCost({ cost_low: 150, cost_high: null, cost_per: "night" })).toBe("about $150 a night");
    expect(formatCost({ cost_low: null, cost_high: null, cost_per: "trip" })).toBeNull();
  });
});

describe("estimateTotal", () => {
  it("multiplies nightly prices by nights", () => {
    expect(estimateTotal(idea({ cost_low: 150, cost_high: 200, cost_per: "night", nights: 4 }))).toEqual({ low: 600, high: 800 });
    expect(estimateTotal(idea({ cost_low: 150, cost_per: "night", nights: 2 }))).toEqual({ low: 300, high: 300 });
  });
  it("is null without nights, price, or for whole-trip prices", () => {
    expect(estimateTotal(idea({ cost_low: 150, cost_per: "night" }))).toBeNull();
    expect(estimateTotal(idea({ cost_per: "night", nights: 3 }))).toBeNull();
    expect(estimateTotal(idea({ cost_low: 2000, nights: 3 }))).toBeNull();
  });
});

describe("searchTravel", () => {
  const list = [
    idea({ destination: "Lisbon, Portugal", notes: "Pastéis de nata" }),
    idea({ destination: "Smoky Mountains", best_time: "October" }),
  ];
  it("matches destination, notes and timing", () => {
    expect(searchTravel(list, "lisbon").map((i) => i.destination)).toEqual(["Lisbon, Portugal"]);
    expect(searchTravel(list, "october")).toHaveLength(1);
    expect(searchTravel(list, "")).toHaveLength(2);
    expect(searchTravel(list, "paris")).toHaveLength(0);
  });
});

describe("sortTravel", () => {
  it("puts favorites first and places already visited last", () => {
    const list = [
      idea({ destination: "Austin", status: "been", favorite: true }),
      idea({ destination: "Boston" }),
      idea({ destination: "Chicago", favorite: true }),
    ];
    expect(sortTravel(list).map((i) => i.destination)).toEqual(["Chicago", "Boston", "Austin"]);
  });
  it("sorts by rough price with unpriced ideas last", () => {
    const list = [
      idea({ destination: "A" }),
      idea({ destination: "B", cost_low: 3000 }),
      idea({ destination: "C", cost_low: 500, cost_high: 1500 }),
      idea({ destination: "D", cost_high: 900 }),
    ];
    expect(sortTravel(list, "cheapest").map((i) => i.destination)).toEqual(["D", "C", "B", "A"]);
  });
  it("sorts newest first", () => {
    const list = [idea({ destination: "Old" }), idea({ destination: "New" })];
    expect(sortTravel(list, "recent").map((i) => i.destination)).toEqual(["New", "Old"]);
  });
});

describe("trip dates", () => {
  it("counts calendar days and nights", () => {
    expect(daysBetween("2026-12-30", "2027-01-02")).toBe(3);
    expect(daysBetween("2027-03-07", "2027-03-14")).toBe(7); // across a DST change
    expect(daysBetween("bad", "2027-01-01")).toBeNull();
    expect(tripNights(idea({ start_date: "2027-06-03", end_date: "2027-06-08", nights: 2 }))).toBe(5);
    expect(tripNights(idea({ nights: 4 }))).toBe(4);
  });
  it("formats date ranges", () => {
    expect(formatTripDates("2027-06-03", "2027-06-08")).toBe("Jun 3 – 8, 2027");
    expect(formatTripDates("2027-06-28", "2027-07-02")).toBe("Jun 28 – Jul 2, 2027");
    expect(formatTripDates("2026-12-30", "2027-01-03")).toBe("Dec 30, 2026 – Jan 3, 2027");
    expect(formatTripDates("2027-06-03", null)).toBe("Jun 3, 2027");
    expect(formatTripDates(null, null)).toBeNull();
  });
  it("counts down to the trip", () => {
    expect(tripCountdown("2026-12-11", "2026-12-14", "2026-12-10")).toBe("tomorrow");
    expect(tripCountdown("2027-01-01", null, "2026-12-10")).toBe("in 22 days");
    expect(tripCountdown("2027-06-01", null, "2026-12-10")).toBe("in 6 months");
    expect(tripCountdown("2026-12-10", "2026-12-12", "2026-12-10")).toBe("starts today");
    expect(tripCountdown("2026-12-08", "2026-12-12", "2026-12-10")).toBe("happening now");
    expect(tripCountdown("2026-12-01", "2026-12-05", "2026-12-10")).toBeNull();
    expect(tripCountdown(null, null, "2026-12-10")).toBeNull();
  });
  it("makes an all-day calendar event covering the trip in the given zone", () => {
    const d = tripCalendarDraft({ destination: "Lisbon", start_date: "2027-06-03", end_date: "2027-06-08", notes: null }, "America/New_York", "type1")!;
    expect(d.all_day).toBe(true);
    expect(d.title).toBe("✈️ Lisbon");
    expect(d.start_at).toBe("2027-06-03T04:00:00.000Z");
    expect(d.end_at).toBe("2027-06-09T04:00:00.000Z");
    expect(d.type_id).toBe("type1");
    expect(tripCalendarDraft({ destination: "X", start_date: null, end_date: null, notes: null }, "UTC", null)).toBeNull();
  });
});

describe("who's in, checklist, maps, totals", () => {
  it("toggles interest", () => {
    expect(toggleInterest([], "u1")).toEqual(["u1"]);
    expect(toggleInterest(["u1", "u2"], "u1")).toEqual(["u2"]);
  });
  it("reads and adds checklist lines", () => {
    expect(readChecklist([{ text: " Passports ", done: 1 }, { text: "" }, "junk", null])).toEqual([{ text: "Passports", done: true }]);
    expect(readChecklist("nope")).toEqual([]);
    const list = addChecklistLines([{ text: "Passports", done: true }], "- passports\n* Sunscreen\n\n1. Book kennel\n[ ] Chargers");
    expect(list.map((c) => c.text)).toEqual(["Passports", "Sunscreen", "Book kennel", "Chargers"]);
  });
  it("links to a map search", () => {
    expect(mapsUrl(" Lisbon, Portugal ")).toBe("https://www.google.com/maps/search/?api=1&query=Lisbon%2C%20Portugal");
  });
  it("adds up rough prices", () => {
    expect(roughTotal([
      idea({ cost_low: 1000, cost_high: 2000 }),
      idea({ cost_low: 100, cost_per: "night", start_date: "2027-01-01", end_date: "2027-01-04" }),
      idea({ cost_low: 500, cost_per: "person", interested: ["a", "b"] }),
      idea({ cost_low: 300, cost_per: "night" }),
      idea({}),
    ])).toBe(1500 + 300 + 1000);
  });
});

describe("sortTravel soonest", () => {
  it("puts dated trips first by start date", () => {
    const list = [idea({ destination: "A" }), idea({ destination: "B", start_date: "2027-05-01" }), idea({ destination: "C", start_date: "2027-02-01" })];
    expect(sortTravel(list, "soonest").map((i) => i.destination)).toEqual(["C", "B", "A"]);
  });
});
