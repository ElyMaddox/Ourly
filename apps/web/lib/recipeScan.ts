"use client";
import { MAX_SCAN_IMAGES, type ScanImage, type ScannedRecipe } from "@ourly/core";
import { getSupabase } from "./supabase";

/**
 * Vercel caps a request body at 4.5 MB. Photos are shrunk to JPEG, and if
 * several together are still too big they are shrunk again, smaller.
 * 1600 px is enough to read handwriting; 1200 px still reads a card well.
 */
const BODY_BUDGET = 3_900_000;
const SIZES = [
  { side: 1600, quality: 0.85 },
  { side: 1280, quality: 0.8 },
  { side: 1024, quality: 0.72 },
];

/** Shrink a photo to a JPEG (keeping the camera's rotation) and return it as base64. */
async function shrink(file: File, { side: MAX_SIDE, quality }: { side: number; quality: number }): Promise<ScanImage> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error(`“${file.name}” isn't a photo this browser can open. Try a JPEG or PNG.`);
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't prepare the photo");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const dataUrl = canvas.toDataURL("image/jpeg", quality);
  return { media_type: "image/jpeg", data: dataUrl.slice(dataUrl.indexOf(",") + 1) };
}

/** Send recipe photos to the server, which reads them with the configured AI model. */
export async function scanRecipePhotos(files: File[]): Promise<ScannedRecipe> {
  if (!files.length) throw new Error("Pick a photo of the recipe");
  if (files.length > MAX_SCAN_IMAGES) throw new Error(`Pick up to ${MAX_SCAN_IMAGES} photos`);
  let images: ScanImage[] = [];
  for (const size of SIZES) {
    images = await Promise.all(files.map((f) => shrink(f, size)));
    if (images.reduce((n, img) => n + img.data.length, 0) <= BODY_BUDGET) break;
  }
  const { data } = await getSupabase().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Not signed in");
  const res = await fetch("/api/meals/scan", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ images }),
  });
  const json = (await res.json().catch(() => ({}))) as { error?: string; recipe?: ScannedRecipe };
  if (!res.ok || !json.recipe) throw new Error(json.error ?? `The recipe couldn't be read (${res.status})`);
  return json.recipe;
}
