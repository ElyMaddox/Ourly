import { describe, expect, it } from "vitest";
import {
  ingredientToDraft,
  isPantryStaple,
  mealNote,
  mealShoppingLines,
  normalizeRecipeUrl,
  parseIngredientLines,
  randomMeal,
  recipeSiteLabel,
  searchMeals,
  sortMeals,
  type Meal,
} from "../src";

let n = 0;
function meal(over: Partial<Meal> = {}): Meal {
  n++;
  return {
    id: `m${n}`,
    family_id: "f1",
    user_id: "u1",
    name: `Meal ${n}`,
    ingredients: [],
    instructions: null,
    source_url: null,
    notes: null,
    servings: null,
    nutrition: {},
    favorite: false,
    last_shopped_at: null,
    created_at: `2026-12-10T00:00:${String(n % 60).padStart(2, "0")}Z`,
    updated_at: "2026-12-10T00:00:00Z",
    ...over,
  };
}

describe("parseIngredientLines", () => {
  it("splits lines and drops bullets, numbers, checkboxes and blanks", () => {
    expect(parseIngredientLines("- 2 cups rice\n\n• 1 onion\n3. garlic\n▢ 1 lb beef\n[ ] salt\n  * cheese  ")).toEqual([
      "2 cups rice",
      "1 onion",
      "garlic",
      "1 lb beef",
      "salt",
      "cheese",
    ]);
  });
  it("keeps a leading quantity that is not a list number", () => {
    expect(parseIngredientLines("2 eggs\n1.5 lb chicken")).toEqual(["2 eggs", "1.5 lb chicken"]);
  });
});

describe("ingredientToDraft", () => {
  it.each([
    ["2 cups jasmine rice", "jasmine rice", "2 cups"],
    ["1 ½ lb ground beef", "ground beef", "1 1/2 lb"],
    ["1½ lb ground beef", "ground beef", "1 1/2 lb"],
    ["½ cup sour cream", "sour cream", "1/2 cup"],
    ["1 yellow onion, finely chopped", "yellow onion", "1"],
    ["1 large onion", "onion", "1 large"],
    ["3 cloves garlic, minced", "garlic", "3 cloves"],
    ["2 tbsp. olive oil", "olive oil", "2 tbsp"],
    ["2 (14 oz) cans diced tomatoes", "diced tomatoes", "2 (14 oz) cans"],
    ["1-2 jalapeños (optional)", "jalapenos", "1-2"],
    ["Salt and pepper to taste", "Salt and pepper", null],
    ["12 corn tortillas", "corn tortillas", "12"],
    ["shredded cheese", "shredded cheese", null],
    ["1 cup of milk", "milk", "1 cup"],
    ["Cilantro, for garnish", "Cilantro", null],
  ])("%s", (line, name, quantity) => {
    const d = ingredientToDraft(line);
    expect(d.name.normalize("NFKD").replace(/[̀-ͯ]/g, "")).toBe(name);
    expect(d.quantity).toBe(quantity);
  });
  it("guesses an aisle", () => {
    expect(ingredientToDraft("1 lb chicken thighs").category).toBe("Meat & Seafood");
    expect(ingredientToDraft("2 cups milk").category).toBe("Dairy & Eggs");
  });
});

describe("isPantryStaple", () => {
  it("spots kitchen basics", () => {
    expect(isPantryStaple("Salt")).toBe(true);
    expect(isPantryStaple("olive oil")).toBe(true);
    expect(isPantryStaple("salt and pepper")).toBe(true);
    expect(isPantryStaple("chicken")).toBe(false);
  });
});

describe("mealShoppingLines", () => {
  it("merges ingredients across meals and marks what is on the list", () => {
    const tacos = meal({ name: "Tacos", ingredients: ["1 lb ground beef", "1 onion, diced", "tortillas", "salt"] });
    const chili = meal({ name: "Chili", ingredients: ["2 lb ground beef", "2 onions", "1 can beans"] });
    const lines = mealShoppingLines([tacos, chili], [
      { name: "Tortillas", checked: false },
      { name: "Beans", checked: true },
    ]);
    expect(lines.map((l) => l.draft.name)).toEqual(["ground beef", "onion", "tortillas", "salt", "beans"]);
    expect(lines[0]!.draft.quantity).toBe("1 lb + 2 lb");
    expect(lines[0]!.meals).toEqual(["Tacos", "Chili"]);
    expect(lines[1]!.meals).toEqual(["Tacos", "Chili"]);
    expect(lines[2]!.onList).toBe(true);
    expect(lines[3]!.staple).toBe(true);
    // Checked-off items don't count as already on the list.
    expect(lines[4]!.onList).toBe(false);
  });
  it("skips blank ingredients", () => {
    expect(mealShoppingLines([meal({ ingredients: ["", "  "] })])).toEqual([]);
  });
});

describe("mealNote", () => {
  it("names the meals", () => {
    expect(mealNote(["Tacos", "Chili"])).toBe("For Tacos, Chili");
  });
});

describe("searchMeals", () => {
  const a = meal({ name: "Chicken Alfredo", ingredients: ["fettuccine", "cream"] });
  const b = meal({ name: "Beef tacos", ingredients: ["tortillas"], notes: "Kids love it" });
  it("matches name, ingredients and notes", () => {
    expect(searchMeals([a, b], "chicken")).toEqual([a]);
    expect(searchMeals([a, b], "tortilla")).toEqual([b]);
    expect(searchMeals([a, b], "kids")).toEqual([b]);
    expect(searchMeals([a, b], "")).toEqual([a, b]);
    expect(searchMeals([a, b], "beef cream")).toEqual([]);
  });
});

describe("sortMeals", () => {
  const a = meal({ name: "b soup", created_at: "2026-12-01T00:00:00Z", last_shopped_at: "2026-12-05T00:00:00Z" });
  const b = meal({ name: "A pasta", created_at: "2026-12-03T00:00:00Z", last_shopped_at: null });
  const c = meal({ name: "Curry", favorite: true, created_at: "2026-11-01T00:00:00Z", last_shopped_at: "2026-12-09T00:00:00Z" });
  it("puts favorites first", () => {
    expect(sortMeals([a, b, c], "name").map((m) => m.name)).toEqual(["Curry", "A pasta", "b soup"]);
    expect(sortMeals([a, b, c], "recent").map((m) => m.name)).toEqual(["Curry", "A pasta", "b soup"]);
    expect(sortMeals([a, b, c], "least-recent").map((m) => m.name)).toEqual(["Curry", "A pasta", "b soup"]);
  });
  it("orders least recently shopped first", () => {
    const d = meal({ name: "Zzz", last_shopped_at: "2026-11-01T00:00:00Z" });
    expect(sortMeals([a, d], "least-recent").map((m) => m.name)).toEqual(["Zzz", "b soup"]);
  });
});

describe("recipe links", () => {
  it("labels and normalizes", () => {
    expect(recipeSiteLabel("https://www.allrecipes.com/recipe/1")).toBe("allrecipes.com");
    expect(recipeSiteLabel("budgetbytes.com/x")).toBe("budgetbytes.com");
    expect(recipeSiteLabel("grandma's book")).toBe(null);
    expect(normalizeRecipeUrl("budgetbytes.com/x")).toBe("https://budgetbytes.com/x");
    expect(normalizeRecipeUrl("javascript:alert(1)")).toBe(null);
    expect(normalizeRecipeUrl("http://a.com")).toBe("http://a.com");
    expect(normalizeRecipeUrl("  ")).toBe(null);
  });
});

describe("randomMeal", () => {
  it("picks within range", () => {
    expect(randomMeal([], () => 0.5)).toBeUndefined();
    expect(randomMeal([1, 2, 3], () => 0.99)).toBe(3);
    expect(randomMeal([1, 2, 3], () => 0)).toBe(1);
  });
});
