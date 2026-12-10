import { describe, expect, it } from "vitest";
import { MAX_SCAN_IMAGES, MEAL_LIMITS, instructionSteps, numberSteps, RecipeScanError, normalizeScannedRecipe, validateScanImages } from "../src";

describe("normalizeScannedRecipe", () => {
  it("cleans a model answer into editor fields", () => {
    const r = normalizeScannedRecipe({
      is_recipe: true,
      name: "  Grandma's Pound Cake ",
      ingredients: ["- 2 cups flour", "", "• 1 cup sugar", 3, "4 eggs"],
      steps: ["Cream butter.", "", "2. Bake at 325°F\nfor 1 hr."],
      notes: "",
    });
    expect(r).toEqual({
      name: "Grandma's Pound Cake",
      ingredients: ["2 cups flour", "1 cup sugar", "4 eggs"],
      instructions: "1. Cream butter.\n2. Bake at 325°F for 1 hr.",
      notes: null,
    });
  });

  it("parses JSON text, with or without a code fence", () => {
    const json = JSON.stringify({ is_recipe: true, name: "Chili", ingredients: ["1 lb beef"], steps: [], notes: "Serves 4" });
    expect(normalizeScannedRecipe(json).notes).toBe("Serves 4");
    expect(normalizeScannedRecipe("```json\n" + json + "\n```").name).toBe("Chili");
  });

  it("names an untitled recipe", () => {
    expect(normalizeScannedRecipe({ is_recipe: true, name: "", ingredients: ["1 egg"], steps: [], notes: "" }).name).toBe("Scanned recipe");
  });

  it("keeps within the meal limits", () => {
    const r = normalizeScannedRecipe({ is_recipe: true, name: "x".repeat(500), ingredients: Array(150).fill("salt"), steps: [], notes: "" });
    expect(r.name).toHaveLength(MEAL_LIMITS.name);
    expect(r.ingredients).toHaveLength(MEAL_LIMITS.ingredients);
  });

  it("rejects non-recipes and unreadable answers", () => {
    expect(() => normalizeScannedRecipe({ is_recipe: false, name: "", ingredients: [], steps: [], notes: "" })).toThrow(RecipeScanError);
    expect(() => normalizeScannedRecipe({ is_recipe: true, name: " ", ingredients: [], steps: [], notes: "" })).toThrow(RecipeScanError);
    expect(() => normalizeScannedRecipe("not json")).toThrow(RecipeScanError);
    expect(() => normalizeScannedRecipe(null)).toThrow(RecipeScanError);
  });
});

describe("validateScanImages", () => {
  const ok = { media_type: "image/jpeg", data: "QUJD" };
  it("accepts JPEG, PNG and WebP base64", () => {
    expect(validateScanImages([ok, { media_type: "image/png", data: "QUI=" }])).toHaveLength(2);
  });
  it("rejects empty, too many, wrong types and bad data", () => {
    expect(() => validateScanImages([])).toThrow(RecipeScanError);
    expect(() => validateScanImages(undefined)).toThrow(RecipeScanError);
    expect(() => validateScanImages(Array(MAX_SCAN_IMAGES + 1).fill(ok))).toThrow(/Up to/);
    expect(() => validateScanImages([{ media_type: "image/gif", data: "QUJD" }])).toThrow(/JPEG/);
    expect(() => validateScanImages([{ media_type: "image/jpeg", data: "data:image/jpeg;base64,QUJD" }])).toThrow(RecipeScanError);
    expect(() => validateScanImages([{ media_type: "image/jpeg", data: "A".repeat(2_000_000) }])).toThrow(/too large/);
  });
});

describe("instructionSteps / numberSteps", () => {
  it("splits typed or scanned instructions into steps without their numbers", () => {
    expect(instructionSteps("1. Preheat to 350.\n\nStep 2: Mix.\n3) Bake 1-2 hours.\n- Cool")).toEqual([
      "Preheat to 350.", "Mix.", "Bake 1-2 hours.", "Cool",
    ]);
    expect(instructionSteps("2 eggs beaten into the flour")).toEqual(["2 eggs beaten into the flour"]);
    expect(instructionSteps(null)).toEqual([]);
  });
  it("numbers steps once, even if the model numbered them", () => {
    expect(numberSteps(["1. Mix", " ", "Bake  at 350"])).toBe("1. Mix\n2. Bake at 350");
  });
  it("keeps older one-string scan answers working", () => {
    expect(normalizeScannedRecipe({ is_recipe: true, name: "X", ingredients: [], instructions: "Mix\nBake", notes: "" }).instructions).toBe("1. Mix\n2. Bake");
  });
});
