/**
 * Recipe card scanning: the instructions and JSON shape sent to a vision
 * model, plus pure helpers to check the photos going in and clean up what
 * comes back. The model call itself lives in the web app (server only), so
 * the provider (OpenAI or Anthropic) can change without touching this file.
 */
import { MEAL_LIMITS, numberSteps, parseIngredientLines } from "./meals";

/** What a scan fills into the meal editor. The person checks it before saving. */
export interface ScannedRecipe {
  name: string;
  ingredients: string[];
  instructions: string | null;
  notes: string | null;
}

/** One photo, base64 without the data: prefix. */
export interface ScanImage {
  media_type: ScanMediaType;
  data: string;
}

export const SCAN_MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type ScanMediaType = (typeof SCAN_MEDIA_TYPES)[number];

/** Front and back of a card, or a recipe that runs over a few pages. */
export const MAX_SCAN_IMAGES = 6;
/**
 * Per photo, as base64 characters. Vercel caps a request body at 4.5 MB, so
 * the browser shrinks photos (about 1600 px, JPEG) well under this first.
 */
export const MAX_SCAN_IMAGE_CHARS = 1_500_000;

export const RECIPE_SCAN_PROMPT = `You are reading photos of a recipe: a handwritten or printed recipe card, a cookbook page, or a screenshot. All photos belong to the same recipe: for example the front and back of one card, or several pages. They may be in any order and may overlap; combine them into one recipe, putting the ingredients and steps in the recipe's own order and writing anything that appears in two photos only once.

Transcribe it faithfully into the JSON fields:
- name: the recipe's title. If there is none, give a short plain name for the dish.
- ingredients: one entry per ingredient, in the order written, with its amount and unit as written ("2 cups flour", "1 egg, beaten"). Write fractions as 1/2, 1/4 and so on. Do not add ingredients that are not on the card. Leave out section headings such as "For the sauce".
- steps: the method, one array entry per step, in order. Do not number them or add bullets. Keep oven temperatures, times and pan sizes exactly as written. If the card writes the method as one paragraph, split it into steps at each new action (one or two sentences each). Leave out headings such as "Directions". Empty array if the card has no steps.
- notes: anything else worth keeping, such as servings, who the recipe is from, or a tip in the margin. Empty string if none.
- is_recipe: false if the photos do not show a recipe at all; then leave the other fields empty.

Where handwriting is hard to read, give your best reading and add "[?]" after the uncertain word. Never invent amounts.`;

/** JSON Schema for the model's answer. Every field required, no extras: both providers' strict modes accept it. */
export const RECIPE_SCAN_SCHEMA = {
  type: "object",
  properties: {
    is_recipe: { type: "boolean" },
    name: { type: "string" },
    ingredients: { type: "array", items: { type: "string" } },
    steps: { type: "array", items: { type: "string" } },
    notes: { type: "string" },
  },
  required: ["is_recipe", "name", "ingredients", "steps", "notes"],
  additionalProperties: false,
} as const;

export class RecipeScanError extends Error {}

/** Checks the request body's photos. Throws RecipeScanError with a message fit to show. */
export function validateScanImages(input: unknown): ScanImage[] {
  if (!Array.isArray(input) || input.length === 0) throw new RecipeScanError("Add a photo of the recipe");
  if (input.length > MAX_SCAN_IMAGES) throw new RecipeScanError(`Up to ${MAX_SCAN_IMAGES} photos at a time`);
  return input.map((img) => {
    const { media_type, data } = (img ?? {}) as Partial<ScanImage>;
    if (!SCAN_MEDIA_TYPES.includes(media_type as ScanMediaType)) {
      throw new RecipeScanError("Photos must be JPEG, PNG or WebP");
    }
    if (typeof data !== "string" || !data || !/^[A-Za-z0-9+/]+=*$/.test(data)) {
      throw new RecipeScanError("A photo could not be read");
    }
    if (data.length > MAX_SCAN_IMAGE_CHARS) throw new RecipeScanError("A photo is too large. Try a smaller one.");
    return { media_type: media_type as ScanMediaType, data };
  });
}

function text(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/\r\n/g, "\n").trim();
  return t ? t.slice(0, max) : null;
}

/**
 * The model's JSON (as text or parsed) cleaned into a ScannedRecipe: trimmed,
 * within the meal limits, ingredients split one per line. Throws
 * RecipeScanError when it isn't a recipe or can't be read.
 */
export function normalizeScannedRecipe(raw: unknown): ScannedRecipe {
  let obj = raw;
  if (typeof raw === "string") {
    // Tolerate a ```json fence, in case a model adds one.
    const body = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    try {
      obj = JSON.parse(body);
    } catch {
      throw new RecipeScanError("The recipe could not be read. Try a clearer photo.");
    }
  }
  if (!obj || typeof obj !== "object") throw new RecipeScanError("The recipe could not be read. Try a clearer photo.");
  const r = obj as Record<string, unknown>;
  const ingredients = Array.isArray(r.ingredients)
    ? parseIngredientLines(r.ingredients.filter((x): x is string => typeof x === "string").join("\n"))
    : [];
  // Steps come back as an array; stored as numbered lines ("1. …") in meals.instructions.
  const steps = Array.isArray(r.steps)
    ? r.steps.filter((x): x is string => typeof x === "string")
    : typeof r.instructions === "string" ? r.instructions.split(/\r?\n/) : [];
  const instructions = text(numberSteps(steps), MEAL_LIMITS.instructions);
  const name = text(r.name, MEAL_LIMITS.name);
  if (r.is_recipe === false || (!name && !ingredients.length && !instructions)) {
    throw new RecipeScanError("That doesn't look like a recipe. Try a photo of the whole card.");
  }
  return {
    name: name ?? "Scanned recipe",
    ingredients,
    instructions,
    notes: text(r.notes, MEAL_LIMITS.notes),
  };
}
