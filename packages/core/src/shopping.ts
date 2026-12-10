/**
 * Shopping list: pure helpers for parsing what people type, guessing the store
 * aisle, grouping the list, and spotting duplicates. No I/O here.
 */
import type { UUID } from "./types";

export interface ShoppingItem {
  id: UUID;
  /** null = the creator's personal list. */
  family_id: UUID | null;
  user_id: UUID;
  name: string;
  quantity: string | null;
  category: string;
  notes: string | null;
  checked: boolean;
  checked_at: string | null;
  checked_by: UUID | null;
  created_at: string;
  updated_at: string;
}

export interface ShoppingDraft {
  name: string;
  quantity: string | null;
  category: string;
}

/** Aisles in a typical walk through a grocery store; the list is shown in this order. */
export const SHOPPING_CATEGORIES = [
  "Produce",
  "Bakery",
  "Meat & Seafood",
  "Deli",
  "Dairy & Eggs",
  "Frozen",
  "Pantry",
  "Snacks",
  "Drinks",
  "Household",
  "Personal Care",
  "Baby",
  "Pets",
  "Other",
] as const;
export type ShoppingCategory = (typeof SHOPPING_CATEGORIES)[number];

export const CATEGORY_ICONS: Record<string, string> = {
  Produce: "🥬",
  Bakery: "🥖",
  "Meat & Seafood": "🥩",
  Deli: "🧀",
  "Dairy & Eggs": "🥛",
  Frozen: "🧊",
  Pantry: "🥫",
  Snacks: "🍿",
  Drinks: "🧃",
  Household: "🧻",
  "Personal Care": "🧴",
  Baby: "🍼",
  Pets: "🐾",
  Other: "🛒",
};

// Checked in order, so more specific words come before general ones
// ("ice cream" before "cream", "peanut butter" before "butter").
const KEYWORDS: [ShoppingCategory, string[]][] = [
  ["Frozen", ["frozen", "ice cream", "popsicle", "ice pop", "waffles", "pizza rolls", "tater tots", "ice"]],
  ["Pantry", [
    "peanut butter", "almond butter", "jam", "jelly", "honey", "syrup", "rice", "pasta", "spaghetti", "noodle",
    "macaroni", "flour", "sugar", "salt", "black pepper", "pepper flakes", "spice", "cinnamon", "oregano", "paprika", "cumin", "oil",
    "vinegar", "ketchup", "mustard", "mayo", "mayonnaise", "salsa", "sauce", "soup", "broth", "stock", "can",
    "canned", "beans", "lentil", "cereal", "oatmeal", "oats", "granola", "baking soda", "baking powder", "yeast",
    "vanilla", "coffee", "tea", "nutella", "tortilla", "taco", "quinoa", "breadcrumbs", "dressing", "olive",
    "powder", "seasoning", "bouillon", "diced tomato", "crushed tomato", "tomato paste", "canned tomato",
  ]],
  ["Drinks", ["water", "juice", "soda", "pop", "sparkling", "seltzer", "lemonade", "gatorade", "beer", "wine", "kombucha", "drink", "coke", "la croix"]],
  ["Dairy & Eggs", [
    "milk", "egg", "eggs", "butter", "cheese", "yogurt", "yoghurt", "cream", "sour cream", "cottage",
    "half and half", "creamer", "margarine", "kefir",
  ]],
  ["Produce", [
    "apple", "banana", "orange", "lemon", "lime", "grape", "berry", "berries", "strawberr", "blueberr",
    "raspberr", "avocado", "tomato", "potato", "onion", "garlic", "lettuce", "spinach", "kale", "carrot",
    "celery", "cucumber", "pepper", "broccoli", "cauliflower", "zucchini", "squash", "mushroom", "corn",
    "pear", "peach", "plum", "melon", "watermelon", "pineapple", "mango", "cilantro", "parsley", "basil",
    "ginger", "salad", "cabbage", "asparagus", "green beans", "sweet potato", "kiwi", "cherr", "fruit",
    "veggie", "vegetable", "herbs", "scallion", "jalapeno",
  ]],
  ["Bakery", ["bread", "bagel", "bun", "buns", "roll", "rolls", "muffin", "croissant", "cake", "donut", "pita", "baguette", "english muffin"]],
  ["Meat & Seafood", [
    "chicken", "beef", "steak", "pork", "bacon", "sausage", "ground", "turkey", "ham", "lamb", "fish",
    "salmon", "tuna", "shrimp", "tilapia", "cod", "crab", "meat", "ribs", "brisket", "hot dog", "meatball",
  ]],
  ["Deli", ["deli", "salami", "pepperoni", "prosciutto", "hummus", "rotisserie", "lunch meat", "sliced"]],
  ["Snacks", ["chips", "cracker", "crackers", "cookie", "cookies", "pretzel", "popcorn", "candy", "chocolate", "nuts", "almonds", "peanuts", "trail mix", "snack", "bar", "bars", "gummies"]],
  ["Household", [
    "paper towel", "toilet paper", "tp", "napkin", "trash bag", "garbage bag", "foil", "plastic wrap",
    "ziploc", "zip lock", "detergent", "laundry", "dish soap", "dishwasher", "sponge", "bleach", "cleaner",
    "wipes", "light bulb", "batteries", "battery", "tissues", "kleenex", "candle", "air filter",
  ]],
  ["Personal Care", [
    "shampoo", "conditioner", "soap", "body wash", "toothpaste", "toothbrush", "floss", "deodorant", "lotion",
    "sunscreen", "razor", "shaving", "tampon", "pads", "vitamin", "medicine", "ibuprofen", "tylenol",
    "advil", "bandaid", "band-aid", "makeup", "mouthwash", "q-tips", "cotton",
  ]],
  ["Baby", ["diaper", "diapers", "formula", "baby", "pacifier", "onesie"]],
  ["Pets", ["dog food", "cat food", "litter", "treats", "dog", "cat", "kibble", "pet"]],
];

/** Lower-case, drop punctuation, collapse spaces. */
export function normalizeShoppingName(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9& ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** A rough singular form, so "eggs" and "egg" count as the same thing. */
function singular(word: string): string {
  if (word.length > 4 && word.endsWith("ies")) return word.slice(0, -3) + "y";
  if (word.length > 4 && /(ches|shes|xes|oes)$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

function comparable(name: string): string {
  return normalizeShoppingName(name).split(" ").map(singular).join(" ");
}

/** Guess the aisle for an item from its name. Falls back to "Other". */
export function guessCategory(name: string): ShoppingCategory {
  const n = ` ${normalizeShoppingName(name)} `;
  const words = ` ${comparable(name)} `;
  for (const [cat, keys] of KEYWORDS) {
    for (const k of keys) {
      // Keys ending in a letter fragment like "strawberr" match as prefixes.
      const partial = /(rr|err)$/.test(k);
      const re = partial ? new RegExp(`\\b${escape(k)}`) : new RegExp(`\\b${escape(k)}\\b`);
      if (re.test(n) || re.test(words)) return cat;
    }
  }
  return "Other";
}

function escape(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const UNITS = [
  "lb", "lbs", "pound", "pounds", "oz", "ounce", "ounces", "kg", "g", "gram", "grams", "l", "liter", "liters",
  "ml", "gal", "gallon", "gallons", "qt", "quart", "quarts", "pt", "pint", "pints", "dozen", "doz", "pack",
  "packs", "pk", "box", "boxes", "bag", "bags", "can", "cans", "jar", "jars", "bottle", "bottles", "bunch",
  "bunches", "head", "heads", "loaf", "loaves", "carton", "cartons", "roll", "rolls", "ct", "count",
];

/**
 * Split one typed entry into a name and a quantity.
 *   "2 lbs chicken breast" -> { name: "chicken breast", quantity: "2 lbs" }
 *   "milk x2"              -> { name: "milk", quantity: "2" }
 *   "eggs (dozen)"         -> { name: "eggs", quantity: "dozen" }
 */
export function parseShoppingEntry(input: string): { name: string; quantity: string | null } {
  let s = input.trim().replace(/\s+/g, " ");
  let quantity: string | null = null;

  const paren = s.match(/^(.*\S)\s*\(([^)]{1,30})\)$/);
  if (paren) {
    s = paren[1]!;
    quantity = paren[2]!.trim();
  }

  const times = s.match(/^(.*\S)\s*[x×*]\s*(\d+(?:\.\d+)?)$/i) ?? s.match(/^(\d+(?:\.\d+)?)\s*[x×]\s+(.+)$/i);
  if (!quantity && times) {
    const [a, b] = /^\d/.test(times[1]!) ? [times[2]!, times[1]!] : [times[1]!, times[2]!];
    s = a;
    quantity = b;
  }

  if (!quantity) {
    const lead = s.match(/^(\d+(?:[./]\d+)?|a|an|one|two|three|four|five|six|half(?: a)?)\s+(.+)$/i);
    if (lead && /\S/.test(lead[2]!)) {
      const rest = lead[2]!;
      const unit = rest.match(/^([a-z.]+)\.?\s+(?:of\s+)?(.+)$/i);
      if (unit && UNITS.includes(unit[1]!.toLowerCase().replace(/\.$/, ""))) {
        quantity = `${lead[1]!} ${unit[1]!}`;
        s = unit[2]!;
      } else if (/^\d/.test(lead[1]!)) {
        quantity = lead[1]!;
        s = rest;
      }
    }
  }

  const name = s.trim();
  return { name: name || input.trim(), quantity: quantity ? quantity.slice(0, 40) : null };
}

/** Turn what was typed into drafts. Commas, semicolons and new lines separate items. */
export function parseShoppingInput(input: string): ShoppingDraft[] {
  return input
    .split(/[\n,;]+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const { name, quantity } = parseShoppingEntry(p);
      return { name: name.slice(0, 200), quantity, category: guessCategory(name) };
    });
}

/** True when two names mean the same item ("Eggs" vs "egg"). */
export function sameShoppingItem(a: string, b: string): boolean {
  return comparable(a) === comparable(b);
}

/** An unchecked item already on the list with the same name, if any. */
export function findDuplicate<T extends Pick<ShoppingItem, "name" | "checked">>(items: T[], name: string): T | undefined {
  return items.find((i) => !i.checked && sameShoppingItem(i.name, name));
}

export interface ShoppingGroup<T> {
  category: string;
  icon: string;
  items: T[];
}

function categoryRank(c: string): number {
  const i = (SHOPPING_CATEGORIES as readonly string[]).indexOf(c);
  return i === -1 ? SHOPPING_CATEGORIES.length - 1.5 : i; // custom categories sit just before "Other"
}

/**
 * Unchecked items grouped by aisle in store order, each aisle sorted by name; and
 * checked items on their own, most recently checked first.
 */
export function groupShoppingList<T extends Pick<ShoppingItem, "name" | "category" | "checked" | "checked_at" | "created_at">>(
  items: T[],
): { groups: ShoppingGroup<T>[]; checked: T[] } {
  const byCat = new Map<string, T[]>();
  const checked: T[] = [];
  for (const it of items) {
    if (it.checked) {
      checked.push(it);
      continue;
    }
    const c = it.category || "Other";
    if (!byCat.has(c)) byCat.set(c, []);
    byCat.get(c)!.push(it);
  }
  const groups = [...byCat.entries()]
    .sort(([a], [b]) => categoryRank(a) - categoryRank(b) || a.localeCompare(b))
    .map(([category, list]) => ({
      category,
      icon: CATEGORY_ICONS[category] ?? "🛒",
      items: list.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" })),
    }));
  checked.sort((a, b) => (b.checked_at ?? b.created_at).localeCompare(a.checked_at ?? a.created_at));
  return { groups, checked };
}

/**
 * Names to suggest while typing: things bought before (checked items) that start
 * with or contain the query, most-bought first, skipping what is already on the list.
 */
export function shoppingSuggestions<T extends Pick<ShoppingItem, "name" | "checked">>(
  items: T[],
  query: string,
  limit = 6,
): string[] {
  const q = normalizeShoppingName(query);
  if (!q) return [];
  const open = items.filter((i) => !i.checked);
  const counts = new Map<string, { name: string; n: number }>();
  for (const i of items) {
    if (!i.checked) continue;
    const key = comparable(i.name);
    const cur = counts.get(key);
    if (cur) cur.n++;
    else counts.set(key, { name: i.name.trim(), n: 1 });
  }
  return [...counts.values()]
    .filter((c) => normalizeShoppingName(c.name).includes(q) && !findDuplicate(open, c.name))
    .sort((a, b) => {
      const ap = normalizeShoppingName(a.name).startsWith(q) ? 0 : 1;
      const bp = normalizeShoppingName(b.name).startsWith(q) ? 0 : 1;
      return ap - bp || b.n - a.n || a.name.localeCompare(b.name);
    })
    .slice(0, limit)
    .map((c) => c.name);
}

/** Plain-text copy of the list for pasting into a message. */
export function shoppingListText<T extends Pick<ShoppingItem, "name" | "quantity" | "category" | "checked" | "checked_at" | "created_at">>(
  items: T[],
): string {
  const { groups } = groupShoppingList(items);
  return groups
    .map((g) => [`${g.category}:`, ...g.items.map((i) => `- ${i.name}${i.quantity ? ` (${i.quantity})` : ""}`)].join("\n"))
    .join("\n\n");
}
