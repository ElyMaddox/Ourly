/**
 * Nutrition facts for a meal: macros and micronutrients, per serving.
 * Stored as a flat { nutrientId: amount } object so new nutrients need no
 * schema change. Daily values are the FDA's adult label values (2020 labels).
 */

export type NutrientGroup = "macro" | "fat-carb" | "vitamin" | "mineral";

export interface Nutrient {
  id: string;
  label: string;
  unit: "kcal" | "g" | "mg" | "mcg";
  group: NutrientGroup;
  /** FDA adult daily value, when there is one. */
  dv?: number;
}

export const NUTRIENTS: readonly Nutrient[] = [
  // Macros: always shown in the editor.
  { id: "calories", label: "Calories", unit: "kcal", group: "macro" },
  { id: "protein", label: "Protein", unit: "g", group: "macro", dv: 50 },
  { id: "carbs", label: "Carbs", unit: "g", group: "macro", dv: 275 },
  { id: "fat", label: "Fat", unit: "g", group: "macro", dv: 78 },
  { id: "fiber", label: "Fiber", unit: "g", group: "macro", dv: 28 },
  { id: "sugar", label: "Sugar", unit: "g", group: "macro" },
  // More label lines.
  { id: "saturated_fat", label: "Saturated fat", unit: "g", group: "fat-carb", dv: 20 },
  { id: "trans_fat", label: "Trans fat", unit: "g", group: "fat-carb" },
  { id: "added_sugar", label: "Added sugars", unit: "g", group: "fat-carb", dv: 50 },
  { id: "cholesterol", label: "Cholesterol", unit: "mg", group: "fat-carb", dv: 300 },
  // Vitamins.
  { id: "vitamin_a", label: "Vitamin A", unit: "mcg", group: "vitamin", dv: 900 },
  { id: "vitamin_c", label: "Vitamin C", unit: "mg", group: "vitamin", dv: 90 },
  { id: "vitamin_d", label: "Vitamin D", unit: "mcg", group: "vitamin", dv: 20 },
  { id: "vitamin_e", label: "Vitamin E", unit: "mg", group: "vitamin", dv: 15 },
  { id: "vitamin_k", label: "Vitamin K", unit: "mcg", group: "vitamin", dv: 120 },
  { id: "thiamin", label: "Thiamin (B1)", unit: "mg", group: "vitamin", dv: 1.2 },
  { id: "riboflavin", label: "Riboflavin (B2)", unit: "mg", group: "vitamin", dv: 1.3 },
  { id: "niacin", label: "Niacin (B3)", unit: "mg", group: "vitamin", dv: 16 },
  { id: "vitamin_b6", label: "Vitamin B6", unit: "mg", group: "vitamin", dv: 1.7 },
  { id: "folate", label: "Folate", unit: "mcg", group: "vitamin", dv: 400 },
  { id: "vitamin_b12", label: "Vitamin B12", unit: "mcg", group: "vitamin", dv: 2.4 },
  { id: "choline", label: "Choline", unit: "mg", group: "vitamin", dv: 550 },
  // Minerals.
  { id: "sodium", label: "Sodium", unit: "mg", group: "mineral", dv: 2300 },
  { id: "potassium", label: "Potassium", unit: "mg", group: "mineral", dv: 4700 },
  { id: "calcium", label: "Calcium", unit: "mg", group: "mineral", dv: 1300 },
  { id: "iron", label: "Iron", unit: "mg", group: "mineral", dv: 18 },
  { id: "magnesium", label: "Magnesium", unit: "mg", group: "mineral", dv: 420 },
  { id: "phosphorus", label: "Phosphorus", unit: "mg", group: "mineral", dv: 1250 },
  { id: "zinc", label: "Zinc", unit: "mg", group: "mineral", dv: 11 },
  { id: "selenium", label: "Selenium", unit: "mcg", group: "mineral", dv: 55 },
  { id: "copper", label: "Copper", unit: "mg", group: "mineral", dv: 0.9 },
  { id: "manganese", label: "Manganese", unit: "mg", group: "mineral", dv: 2.3 },
  { id: "iodine", label: "Iodine", unit: "mcg", group: "mineral", dv: 150 },
];

export const NUTRIENT_GROUP_LABELS: Record<NutrientGroup, string> = {
  macro: "Macros",
  "fat-carb": "Fats, sugars and cholesterol",
  vitamin: "Vitamins",
  mineral: "Minerals",
};

const BY_ID = new Map(NUTRIENTS.map((n) => [n.id, n]));
export const nutrientById = (id: string): Nutrient | undefined => BY_ID.get(id);

/** Amount per serving, keyed by nutrient id. Missing = not entered. */
export type Nutrition = Record<string, number>;

export const MAX_SERVINGS = 100;
const MAX_AMOUNT = 100_000;

/**
 * Keep only known nutrients with a sensible, non-negative amount, rounded to
 * two decimals. Use on anything read from the database or typed by a person.
 */
export function cleanNutrition(raw: unknown): Nutrition {
  const out: Nutrition = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const n of NUTRIENTS) {
    const v = (raw as Record<string, unknown>)[n.id];
    const num = typeof v === "string" ? parseAmount(v) : typeof v === "number" ? v : null;
    if (num == null || !Number.isFinite(num) || num < 0 || num > MAX_AMOUNT) continue;
    out[n.id] = Math.round(num * 100) / 100;
  }
  return out;
}

/** Read a typed amount: "12", "12.5", "12,5", "12 g", "1,200 mg". Blank = null. */
export function parseAmount(text: string): number | null {
  let t = text.trim().toLowerCase().replace(/\s*(kcal|cal|mcg|µg|μg|mg|g)\s*$/, "");
  if (!t) return null;
  // "1,200" is a thousands separator; "12,5" is a decimal comma.
  t = /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) ? t.replace(/,/g, "") : t.replace(",", ".");
  if (!/^\d*\.?\d+$/.test(t)) return null;
  return Number(t);
}

export function hasNutrition(n: Nutrition | null | undefined): boolean {
  return !!n && Object.keys(n).length > 0;
}

/** "12", "1.5", "0.25", "1,200". */
export function formatAmount(v: number): string {
  const r = v >= 100 ? Math.round(v) : Math.round(v * 100) / 100;
  return r.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

/** "32 g", "520 cal", "450 mcg". */
export function formatNutrient(id: string, v: number): string {
  const n = nutrientById(id);
  if (!n) return formatAmount(v);
  return n.unit === "kcal" ? `${formatAmount(v)} cal` : `${formatAmount(v)} ${n.unit}`;
}

/** Percent of the daily value, rounded, or null when there is no DV. */
export function percentDailyValue(id: string, v: number): number | null {
  const dv = nutrientById(id)?.dv;
  return dv ? Math.round((v / dv) * 100) : null;
}

/** Entered nutrients in label order, with their facts. */
export function nutritionRows(n: Nutrition): { nutrient: Nutrient; amount: number; dv: number | null }[] {
  return NUTRIENTS.filter((x) => n[x.id] != null).map((x) => ({
    nutrient: x,
    amount: n[x.id]!,
    dv: percentDailyValue(x.id, n[x.id]!),
  }));
}

/** Calories from protein, carbs and fat, as shares of the total (each 0–100, summing to 100). */
export function macroSplit(n: Nutrition): { protein: number; carbs: number; fat: number } | null {
  const p = (n.protein ?? 0) * 4;
  const c = (n.carbs ?? 0) * 4;
  const f = (n.fat ?? 0) * 9;
  const total = p + c + f;
  if (!total) return null;
  const protein = Math.round((p / total) * 100);
  const carbs = Math.round((c / total) * 100);
  return { protein, carbs, fat: 100 - protein - carbs };
}

/** Short line for a meal card: "520 cal · 32 g protein". */
export function nutritionSummary(n: Nutrition): string | null {
  const bits = [
    n.calories != null ? `${formatAmount(n.calories)} cal` : null,
    n.protein != null ? `${formatAmount(n.protein)} g protein` : null,
  ].filter(Boolean);
  return bits.length ? bits.join(" · ") : null;
}
