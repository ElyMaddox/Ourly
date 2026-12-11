/**
 * Meal ideas: pure helpers for reading ingredient lists, turning them into
 * shopping list entries, and searching/sorting meals. No I/O here.
 */
import {
  findDuplicate,
  guessCategory,
  normalizeShoppingName,
  parseShoppingEntry,
  sameShoppingItem,
  type ShoppingDraft,
  type ShoppingItem,
} from "./shopping";
import type { Nutrition } from "./nutrition";
import type { UUID } from "./types";

export interface Meal {
  id: UUID;
  /** null = the creator's personal meals. */
  family_id: UUID | null;
  user_id: UUID;
  name: string;
  /** One ingredient per entry, as typed ("2 cups rice", "1 onion, diced"). */
  ingredients: string[];
  instructions: string | null;
  source_url: string | null;
  notes: string | null;
  /** How many servings the recipe makes; nutrition is per serving. */
  servings: number | null;
  /** Macros and micronutrients per serving (see nutrition.ts). */
  nutrition: Nutrition;
  favorite: boolean;
  last_shopped_at: string | null;
  created_at: string;
  updated_at: string;
}

export const MEAL_LIMITS = { name: 120, ingredients: 100, ingredient: 200, instructions: 20000, url: 2000, notes: 1000 } as const;

/**
 * Split a typed or pasted ingredient list into one entry per line, dropping
 * bullets, numbering, checkboxes and blank lines.
 */
export function parseIngredientLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) =>
      l
        .replace(/^\s*(?:[-*•·▢□☐◦‣]|\[\s?\]|\d+[.)](?=\s))\s*/, "")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter(Boolean)
    .map((l) => l.slice(0, MEAL_LIMITS.ingredient))
    .slice(0, MEAL_LIMITS.ingredients);
}

const FRACTIONS: Record<string, string> = {
  "½": "1/2", "⅓": "1/3", "⅔": "2/3", "¼": "1/4", "¾": "3/4", "⅕": "1/5", "⅛": "1/8", "⅜": "3/8", "⅝": "5/8", "⅞": "7/8",
};

// Units seen in recipes, on top of the store units shopping.ts already knows.
const UNITS = new Set([
  "cup", "cups", "c", "tbsp", "tbs", "tbsps", "tablespoon", "tablespoons", "tsp", "tsps", "teaspoon", "teaspoons",
  "clove", "cloves", "pinch", "pinches", "dash", "dashes", "slice", "slices", "stick", "sticks", "sprig", "sprigs",
  "handful", "handfuls", "piece", "pieces", "inch", "fillet", "fillets", "stalk", "stalks", "package", "packages",
  "pkg", "container", "containers", "envelope", "packet", "packets", "small", "medium", "large",
  "lb", "lbs", "pound", "pounds", "oz", "ounce", "ounces", "kg", "g", "gram", "grams", "l", "liter", "liters",
  "litre", "litres", "ml", "gal", "gallon", "gallons", "qt", "quart", "quarts", "pt", "pint", "pints", "dozen",
  "pack", "packs", "box", "boxes", "bag", "bags", "can", "cans", "jar", "jars", "bottle", "bottles", "bunch",
  "bunches", "head", "heads", "loaf", "loaves", "carton", "cartons", "roll", "rolls",
]);

// Words after which the rest of the line is prep, not shopping ("onion, diced").
const TRAILING_NOTES = /\s*(?:,|\s-\s|;).*$|\s+\b(?:to taste|for serving|for garnish|or more|plus more|optional|divided)\b.*$/i;

/** Things most kitchens already have; unticked by default when importing. */
const STAPLES = [
  "salt", "pepper", "black pepper", "salt and pepper", "kosher salt", "sea salt", "water", "ice", "olive oil",
  "vegetable oil", "canola oil", "oil", "cooking spray", "sugar", "flour", "all purpose flour", "ice water",
];

export function isPantryStaple(name: string): boolean {
  const n = normalizeShoppingName(name);
  return STAPLES.some((s) => n === s || sameShoppingItem(n, s));
}

/**
 * Turn one recipe line into a shopping entry.
 *   "2 cups jasmine rice"            -> rice name "jasmine rice", quantity "2 cups"
 *   "1 ½ lb ground beef"             -> "ground beef", "1 1/2 lb"
 *   "1 yellow onion, finely chopped" -> "yellow onion", "1"
 *   "Salt and pepper to taste"       -> "Salt and pepper", no quantity
 */
export function ingredientToDraft(line: string): ShoppingDraft {
  let s = line.trim();
  for (const [f, v] of Object.entries(FRACTIONS)) s = s.replaceAll(f, ` ${v}`);
  s = s.replace(/\s+/g, " ").trim();
  // "(14 oz) can tomatoes" style sizes are kept with the quantity.
  let quantity: string | null = null;
  const num = String.raw`\d+(?:\.\d+)?(?:\s\d+\/\d+|\/\d+)?`;
  const lead = s.match(new RegExp(`^(${num}(?:\\s*(?:-|–|to)\\s*${num})?)\\s*(\\([^)]{1,30}\\)\\s*)?(.+)$`, "i"));
  if (lead) {
    let qty = lead[1]!.replace(/\s*(?:-|–)\s*/, "-");
    if (lead[2]) qty += ` ${lead[2].trim()}`;
    let rest = lead[3]!.trim();
    const unit = rest.match(/^([a-z]+)\.?\s+(?:of\s+)?(.+)$/i);
    if (unit && UNITS.has(unit[1]!.toLowerCase())) {
      qty += ` ${unit[1]!}`;
      rest = unit[2]!;
    }
    quantity = qty;
    s = rest;
  } else {
    const parsed = parseShoppingEntry(s);
    quantity = parsed.quantity;
    s = parsed.name;
  }
  s = s.replace(/^of\s+/i, "").replace(/\([^)]*\)/g, " ").replace(TRAILING_NOTES, "").replace(/\s+/g, " ").trim();
  const name = (s || line.trim()).slice(0, 200);
  return { name, quantity: quantity ? quantity.slice(0, 40) : null, category: guessCategory(name) };
}

export interface MealShoppingLine {
  /** What would be added to the list. */
  draft: ShoppingDraft;
  /** Names of the meals that need it. */
  meals: string[];
  /** Already on the list and not checked off. */
  onList: boolean;
  /** A pantry staple like salt or oil. */
  staple: boolean;
}

/**
 * Everything the chosen meals need, merged across meals ("onion" from two
 * recipes becomes one line), with what is already on the list marked.
 */
export function mealShoppingLines(
  meals: Pick<Meal, "name" | "ingredients">[],
  listItems: Pick<ShoppingItem, "name" | "checked">[] = [],
): MealShoppingLine[] {
  const lines: MealShoppingLine[] = [];
  for (const meal of meals) {
    for (const raw of meal.ingredients) {
      if (!raw.trim()) continue;
      const draft = ingredientToDraft(raw);
      const same = lines.find((l) => sameShoppingItem(l.draft.name, draft.name));
      if (same) {
        if (!same.meals.includes(meal.name)) same.meals.push(meal.name);
        if (draft.quantity) {
          same.draft.quantity = (same.draft.quantity ? `${same.draft.quantity} + ${draft.quantity}` : draft.quantity).slice(0, 40);
        }
        continue;
      }
      lines.push({
        draft: { ...draft },
        meals: [meal.name],
        onList: !!findDuplicate(listItems, draft.name),
        staple: isPantryStaple(draft.name),
      });
    }
  }
  return lines;
}

/** A shopping item note saying which meals an ingredient is for. */
export function mealNote(mealNames: string[]): string {
  return `For ${mealNames.join(", ")}`.slice(0, 500);
}

/** Meals whose name, ingredients or notes contain every word of the query. */
export function searchMeals<T extends Pick<Meal, "name" | "ingredients" | "notes">>(meals: T[], query: string): T[] {
  const words = normalizeShoppingName(query).split(" ").filter(Boolean);
  if (!words.length) return meals;
  return meals.filter((m) => {
    const hay = normalizeShoppingName([m.name, ...m.ingredients, m.notes ?? ""].join(" "));
    return words.every((w) => hay.includes(w));
  });
}

export type MealSort = "name" | "recent" | "least-recent";

/**
 * Favorites first, then by the chosen order: name, most recently added, or
 * "haven't had in a while" (longest since last shopped, never-shopped first).
 */
export function sortMeals<T extends Pick<Meal, "name" | "favorite" | "created_at" | "last_shopped_at">>(meals: T[], sort: MealSort = "name"): T[] {
  return [...meals].sort((a, b) => {
    if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
    if (sort === "recent") return b.created_at.localeCompare(a.created_at);
    if (sort === "least-recent") {
      const x = a.last_shopped_at ?? "";
      const y = b.last_shopped_at ?? "";
      if (x !== y) return x.localeCompare(y);
    }
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });
}

/** "allrecipes.com" from a recipe link, or null when it isn't a web address. */
export function recipeSiteLabel(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
    if (!u.hostname.includes(".")) return null;
    return u.hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** A recipe link made safe to open: only http(s), "https://" added when missing. */
export function normalizeRecipeUrl(url: string | null | undefined): string | null {
  const t = url?.trim();
  if (!t) return null;
  if (/^https?:\/\//i.test(t)) return t;
  if (/^[a-z][a-z0-9+.-]*:/i.test(t)) return null;
  return recipeSiteLabel(t) ? `https://${t}` : null;
}

/** Pick one meal at random for "What's for dinner?". */
export function randomMeal<T>(meals: T[], rand: () => number = Math.random): T | undefined {
  if (!meals.length) return undefined;
  return meals[Math.min(meals.length - 1, Math.floor(rand() * meals.length))];
}

const STEP_PREFIX = /^\s*(?:(?:step\s*)?\d+\s*[.):]\s*|step\s*\d+\s*|[-*•·]\s+)/i;

/**
 * Recipe instructions as separate steps, for showing as a numbered list.
 * One step per line; existing numbering ("1.", "Step 2:", bullets) is
 * dropped so it isn't shown twice. Blank lines are ignored.
 */
export function instructionSteps(text: string | null | undefined): string[] {
  if (!text) return [];
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(STEP_PREFIX, "").trim())
    .filter(Boolean);
}

/** Steps written back as numbered lines ("1. …"), the format the editor and scans use. */
export function numberSteps(steps: string[]): string {
  return steps
    .map((s) => s.replace(STEP_PREFIX, "").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .map((s, i) => `${i + 1}. ${s}`)
    .join("\n");
}
