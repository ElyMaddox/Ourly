"use client";
import { MAX_SCAN_IMAGES, type ScannedRecipe } from "@ourly/core";
import { useEffect, useRef, useState } from "react";
import { scanRecipePhotos } from "@/lib/recipeScan";

type Photo = { id: number; file: File; url: string };
let nextId = 0;

/**
 * Collect one or more photos of a single recipe (front and back of a card,
 * several pages), then read them together. Photos can be taken one at a time
 * with the camera or picked several at once from the library.
 */
export function ScanSheet({ onScanned, onClose }: { onScanned: (r: ScannedRecipe) => void; onClose: () => void }) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [touch, setTouch] = useState(false);
  const camera = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);
  const urls = useRef<string[]>([]);

  useEffect(() => {
    setTouch(window.matchMedia("(pointer: coarse)").matches);
    return () => urls.current.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const room = MAX_SCAN_IMAGES - photos.length;

  function add(list: FileList | null) {
    const files = Array.from(list ?? []).filter((f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name));
    if (!files.length) return;
    setError(files.length > room ? `Up to ${MAX_SCAN_IMAGES} photos per recipe. Only the first ${room} were added.` : null);
    const added = files.slice(0, room).map((file) => {
      const url = URL.createObjectURL(file);
      urls.current.push(url);
      return { id: nextId++, file, url };
    });
    setPhotos((p) => [...p, ...added]);
  }

  function removePhoto(id: number) {
    setPhotos((p) => {
      const gone = p.find((x) => x.id === id);
      if (gone) URL.revokeObjectURL(gone.url);
      return p.filter((x) => x.id !== id);
    });
  }

  async function read() {
    setError(null);
    setReading(true);
    try {
      onScanned(await scanRecipePhotos(photos.map((p) => p.file)));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setReading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/30 sm:items-center sm:p-4"
      onClick={() => { if (!reading && !photos.length) onClose(); }}>
      <div className="card flex max-h-[92vh] w-full max-w-lg flex-col gap-3 overflow-y-auto rounded-b-none p-4 sm:rounded-b-lg"
        onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Scan a recipe">
        <div>
          <h2>Scan a recipe</h2>
          <p className="text-sm text-ink-muted">
            Add a photo of each side or page of the recipe, up to {MAX_SCAN_IMAGES}. They're read together as one recipe.
          </p>
        </div>

        {photos.length > 0 && (
          <ul className="grid grid-cols-3 gap-2" aria-label="Photos to read">
            {photos.map((p, i) => (
              <li key={p.id} className="relative aspect-[3/4] overflow-hidden rounded-md border border-line bg-surface-muted">
                {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
                <img src={p.url} alt={`Photo ${i + 1}`} className="size-full object-cover" />
                <span className="absolute bottom-1 left-1 rounded bg-ink/70 px-1.5 text-xs font-semibold text-surface">{i + 1}</span>
                {!reading && (
                  <button type="button" onClick={() => removePhoto(p.id)} aria-label={`Remove photo ${i + 1}`}
                    className="absolute right-1 top-1 grid size-7 place-items-center rounded-full bg-ink/70 text-sm text-surface hover:bg-ink">
                    ✕
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}

        {room > 0 && !reading && (
          <div className="flex flex-wrap gap-2">
            {touch && (
              <button type="button" className={photos.length ? "btn" : "btn-primary"} onClick={() => camera.current?.click()}>
                📷 {photos.length ? "Take another photo" : "Take a photo"}
              </button>
            )}
            <button type="button" className={!touch && !photos.length ? "btn-primary" : "btn"} onClick={() => library.current?.click()}>
              🖼️ {touch ? "Choose from library" : photos.length ? "Add more photos" : "Choose photos"}
            </button>
          </div>
        )}
        <input ref={camera} type="file" accept="image/*" capture="environment" hidden
          onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
        <input ref={library} type="file" accept="image/*" multiple hidden
          onChange={(e) => { add(e.target.files); e.target.value = ""; }} />

        {error && <p className="rounded-md bg-red-50 p-2 text-sm text-red-700">{error}</p>}
        {reading && (
          <p className="rounded-md bg-accent-soft p-2 text-sm text-accent" role="status">
            Reading {photos.length > 1 ? `${photos.length} photos` : "your recipe"}. Handwriting can take up to half a minute…
          </p>
        )}

        <div className="flex gap-2 border-t border-line pt-3">
          <button type="button" className="btn-primary" disabled={!photos.length || reading} onClick={read}>
            {reading ? "Reading…" : photos.length > 1 ? `Read ${photos.length} photos` : "Read recipe"}
          </button>
          <button type="button" className="btn" onClick={onClose} disabled={reading}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
