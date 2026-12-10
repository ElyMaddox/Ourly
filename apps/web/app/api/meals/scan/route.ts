import { RecipeScanError, normalizeScannedRecipe, validateScanImages, type ScanImage } from "@ourly/core";
import { HttpError, readJson, requireUser, route } from "@/lib/server/plaid";
import { recipeScanner } from "@/lib/server/recipeScan";

export const dynamic = "force-dynamic";
// Reading handwriting can take a while; Vercel Hobby allows up to 60 s.
export const maxDuration = 60;

/**
 * Turn photos of a recipe card into meal fields for the editor. Nothing is
 * saved here: the person checks the result and saves it themselves.
 * Body: { images: [{ media_type: "image/jpeg", data: "<base64>" }, ...] }
 */
export const POST = route(async (req) => {
  await requireUser(req);
  const { images } = await readJson<{ images: ScanImage[] }>(req);
  try {
    const checked = validateScanImages(images);
    const { scan } = recipeScanner();
    return { recipe: normalizeScannedRecipe(await scan(checked)) };
  } catch (e) {
    if (e instanceof RecipeScanError) throw new HttpError(422, e.message);
    throw e;
  }
});
