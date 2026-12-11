import { describe, expect, it } from "vitest";
import {
  cleanNutrition,
  formatAmount,
  formatNutrient,
  hasNutrition,
  macroSplit,
  NUTRIENTS,
  nutritionRows,
  nutritionSummary,
  parseAmount,
  percentDailyValue,
} from "../src";

describe("NUTRIENTS", () => {
  it("has unique ids", () => {
    expect(new Set(NUTRIENTS.map((n) => n.id)).size).toBe(NUTRIENTS.length);
  });
});

describe("parseAmount", () => {
  it("reads plain, decimal, comma and unit-suffixed amounts", () => {
    expect(parseAmount("12")).toBe(12);
    expect(parseAmount(" 12.5 ")).toBe(12.5);
    expect(parseAmount("12,5")).toBe(12.5);
    expect(parseAmount("1,200")).toBe(1200);
    expect(parseAmount("1,200 mg")).toBe(1200);
    expect(parseAmount("30g")).toBe(30);
    expect(parseAmount("450 kcal")).toBe(450);
    expect(parseAmount(".5")).toBe(0.5);
  });
  it("returns null for blanks and junk", () => {
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("  ")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("-3")).toBeNull();
    expect(parseAmount("1.2.3")).toBeNull();
  });
});

describe("cleanNutrition", () => {
  it("keeps known, valid amounts and rounds them", () => {
    expect(cleanNutrition({ calories: 520, protein: "32.456", bogus: 3, fat: -1, carbs: Infinity, iron: 2.5 })).toEqual({
      calories: 520,
      protein: 32.46,
      iron: 2.5,
    });
  });
  it("handles null, arrays and non-objects", () => {
    expect(cleanNutrition(null)).toEqual({});
    expect(cleanNutrition([1, 2])).toEqual({});
    expect(cleanNutrition("x")).toEqual({});
    expect(cleanNutrition(undefined)).toEqual({});
  });
  it("keeps zero", () => {
    expect(cleanNutrition({ sugar: 0 })).toEqual({ sugar: 0 });
  });
});

describe("formatting", () => {
  it("formats amounts", () => {
    expect(formatAmount(12)).toBe("12");
    expect(formatAmount(1.256)).toBe("1.26");
    expect(formatAmount(1200.4)).toBe("1,200");
  });
  it("adds units", () => {
    expect(formatNutrient("calories", 520)).toBe("520 cal");
    expect(formatNutrient("protein", 32)).toBe("32 g");
    expect(formatNutrient("vitamin_d", 5)).toBe("5 mcg");
  });
  it("computes percent daily value", () => {
    expect(percentDailyValue("sodium", 1150)).toBe(50);
    expect(percentDailyValue("calories", 500)).toBeNull();
    expect(percentDailyValue("nope", 5)).toBeNull();
  });
  it("summarizes for a card", () => {
    expect(nutritionSummary({ calories: 520, protein: 32 })).toBe("520 cal · 32 g protein");
    expect(nutritionSummary({ iron: 2 })).toBeNull();
    expect(hasNutrition({})).toBe(false);
    expect(hasNutrition({ iron: 2 })).toBe(true);
  });
});

describe("nutritionRows", () => {
  it("lists entered nutrients in label order", () => {
    const rows = nutritionRows({ iron: 9, calories: 400, protein: 25 });
    expect(rows.map((r) => r.nutrient.id)).toEqual(["calories", "protein", "iron"]);
    expect(rows[2]!.dv).toBe(50);
  });
});

describe("macroSplit", () => {
  it("splits calories between protein, carbs and fat", () => {
    // 25 g protein = 100, 50 g carbs = 200, 11.1 g fat ≈ 100
    expect(macroSplit({ protein: 25, carbs: 50, fat: 100 / 9 })).toEqual({ protein: 25, carbs: 50, fat: 25 });
  });
  it("is null with no macros", () => {
    expect(macroSplit({ calories: 300 })).toBeNull();
  });
});
