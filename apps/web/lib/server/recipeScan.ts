/**
 * Reads recipe photos with a vision model. Server only: API keys never reach
 * the browser.
 *
 * Provider choice (Vercel env, never NEXT_PUBLIC_):
 *   RECIPE_SCAN_PROVIDER   openai | anthropic. Optional: defaults to whichever key is set (OpenAI first).
 *   OPENAI_API_KEY         for openai
 *   OPENAI_RECIPE_MODEL    optional, default DEFAULT_MODELS.openai
 *   ANTHROPIC_API_KEY      for anthropic
 *   ANTHROPIC_RECIPE_MODEL optional, default DEFAULT_MODELS.anthropic
 *
 * Each provider gets the same prompt and JSON schema from @ourly/core and
 * returns the model's raw JSON text; normalizeScannedRecipe cleans it up. To
 * add a provider, add a RecipeScanner below and a case in recipeScanner().
 */
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { RECIPE_SCAN_PROMPT, RECIPE_SCAN_SCHEMA, type ScanImage } from "@ourly/core";
import { HttpError } from "./plaid";

if (typeof window !== "undefined") throw new Error("lib/server/recipeScan.ts must not be imported in the browser");

export type ScanProvider = "openai" | "anthropic";

export const DEFAULT_MODELS: Record<ScanProvider, string> = {
  openai: "gpt-6.2-sol",
  anthropic: "claude-opus-5-5",
};

/** Sends the photos and returns the model's answer as JSON text. */
type RecipeScanner = (images: ScanImage[]) => Promise<string>;

function env(name: string): string | undefined {
  return process.env[name]?.trim() || undefined;
}

const openaiScanner = (apiKey: string, model: string): RecipeScanner => async (images) => {
  const client = new OpenAI({ apiKey, timeout: 55_000, maxRetries: 1 });
  try {
    const res = await client.responses.create({
      model,
      input: [{
        role: "user",
        content: [
          ...images.map((img) => ({
            type: "input_image" as const,
            image_url: `data:${img.media_type};base64,${img.data}`,
            detail: "high" as const,
          })),
          { type: "input_text" as const, text: RECIPE_SCAN_PROMPT },
        ],
      }],
      text: { format: { type: "json_schema", name: "recipe", schema: RECIPE_SCAN_SCHEMA, strict: true } },
      max_output_tokens: 8000,
    });
    if (!res.output_text) throw new HttpError(502, "The recipe reader gave no answer. Try again.");
    return res.output_text;
  } catch (e) {
    throw providerError(e, e instanceof OpenAI.APIError ? e.status : undefined, "OpenAI");
  }
};

const anthropicScanner = (apiKey: string, model: string): RecipeScanner => async (images) => {
  const client = new Anthropic({ apiKey, timeout: 55_000, maxRetries: 1 });
  try {
    const res = await client.messages.create({
      model,
      max_tokens: 8000,
      output_config: { effort: "low", format: { type: "json_schema", schema: RECIPE_SCAN_SCHEMA } },
      messages: [{
        role: "user",
        content: [
          ...images.map((img) => ({
            type: "image" as const,
            source: { type: "base64" as const, media_type: img.media_type, data: img.data },
          })),
          { type: "text" as const, text: RECIPE_SCAN_PROMPT },
        ],
      }],
    });
    if (res.stop_reason === "refusal") throw new HttpError(422, "The recipe reader declined this photo.");
    const out = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    if (!out) throw new HttpError(502, "The recipe reader gave no answer. Try again.");
    return out;
  } catch (e) {
    throw providerError(e, e instanceof Anthropic.APIError ? e.status : undefined, "Anthropic");
  }
};

function providerError(e: unknown, status: number | undefined, name: string): Error {
  if (e instanceof HttpError) return e;
  console.error(`${name} recipe scan failed`, status, e instanceof Error ? e.message : e);
  if (status === 401 || status === 403) return new HttpError(500, `${name} rejected the API key. Check it in Vercel.`);
  if (status === 429) return new HttpError(429, `${name} is out of credit or busy. Try again in a minute.`);
  return new HttpError(502, "The recipe reader isn't responding. Try again.");
}

/** The configured scanner, or a 503 saying which env vars to set. */
export function recipeScanner(): { provider: ScanProvider; model: string; scan: RecipeScanner } {
  const openaiKey = env("OPENAI_API_KEY");
  const anthropicKey = env("ANTHROPIC_API_KEY");
  const choice = env("RECIPE_SCAN_PROVIDER")?.toLowerCase();
  if (choice && choice !== "openai" && choice !== "anthropic") {
    throw new HttpError(500, "RECIPE_SCAN_PROVIDER must be openai or anthropic");
  }
  const provider: ScanProvider | null = (choice as ScanProvider | undefined) ?? (openaiKey ? "openai" : anthropicKey ? "anthropic" : null);
  if (provider === "openai" && openaiKey) {
    const model = env("OPENAI_RECIPE_MODEL") ?? DEFAULT_MODELS.openai;
    return { provider, model, scan: openaiScanner(openaiKey, model) };
  }
  if (provider === "anthropic" && anthropicKey) {
    const model = env("ANTHROPIC_RECIPE_MODEL") ?? DEFAULT_MODELS.anthropic;
    return { provider, model, scan: anthropicScanner(anthropicKey, model) };
  }
  const want = provider === "anthropic" ? "ANTHROPIC_API_KEY" : "OPENAI_API_KEY";
  throw new HttpError(503, `Recipe scanning isn't set up yet. Add ${want} in Vercel's environment variables, then redeploy.`);
}
