"use client";
import {
  CATEGORY_ICONS,
  cleanNutrition,
  formatAmount,
  formatNutrient,
  hasNutrition,
  instructionSteps,
  macroSplit,
  MAX_SERVINGS,
  NUTRIENT_GROUP_LABELS,
  NUTRIENTS,
  nutrientById,
  nutritionRows,
  nutritionSummary,
  type Nutrition,
  type NutrientGroup,
  MEAL_LIMITS,
  mealShoppingLines,
  normalizeRecipeUrl,
  numberSteps,
  parseIngredientLines,
  randomMeal,
  recipeSiteLabel,
  searchMeals,
  sortMeals,
  type Meal,
  type MealShoppingLine,
  type MealSort,
  type ScannedRecipe,
} from "@ourly/core";
import {
  MealsNotSetUpError,
  PERSONAL_LIST,
  useMealMutations,
  useMeals,
  useRealtimeMeals,
  useShoppingList,
  type MealFields,
  type ShoppingListId,
} from "@ourly/data";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { scanRecipePhotos } from "@/lib/recipeScan";
import { useAppData } from "@/lib/useAppData";

// Same choice as the Shopping tab, so meals and the list they feed line up.
const LIST_KEY = "ourly.shoppingList";
const SORT_KEY = "ourly.mealSort";

type ListOption = { id: string; label: string; icon: string };

/** Meal ideas and recipes, shared with the family, that can fill the shopping list. */
export default function MealsPage() {
  const app = useAppData();
  const [stored, setStored] = useState<string | null>(null);
  useEffect(() => setStored(localStorage.getItem(LIST_KEY)), []);

  const lists: ListOption[] = useMemo(
    () => [
      ...app.families.map((f) => ({ id: f.id, label: f.name, icon: "👪" })),
      { id: PERSONAL_LIST, label: "Just me", icon: "🙋" },
    ],
    [app.families],
  );
  const listId: ShoppingListId | undefined = app.loading
    ? undefined
    : lists.some((l) => l.id === stored)
      ? stored!
      : lists[0]!.id;
  const choose = (id: string) => {
    setStored(id);
    localStorage.setItem(LIST_KEY, id);
  };

  const q = useMeals(listId);
  const notSetUp = q.error instanceof MealsNotSetUpError;
  useRealtimeMeals(!!listId && !notSetUp);

  return (
    <div className="mx-auto h-full max-w-2xl space-y-4 overflow-y-auto p-4 pb-28">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="font-display text-2xl font-bold tracking-tight">Meals</h1>
        {lists.length > 1 && (
          <div className="ml-auto flex flex-wrap gap-1" role="tablist" aria-label="Whose meals">
            {lists.map((l) => (
              <button key={l.id} role="tab" aria-selected={l.id === listId} onClick={() => choose(l.id)}
                className={`rounded-full px-3 py-1 text-sm font-medium ${l.id === listId ? "bg-accent-soft text-accent" : "text-ink-muted hover:bg-surface-muted"}`}>
                {l.icon} {l.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {notSetUp ? (
        <section className="card space-y-2 p-4 text-sm">
          <h2>Almost ready</h2>
          <p className="text-ink-muted">
            Meal ideas need a one-time database update. Run <code className="break-all font-mono">supabase/migrations/20261210200000_meal_ideas.sql</code> in
            the Supabase SQL Editor, then reload this page.
          </p>
        </section>
      ) : q.error ? (
        <p className="rounded-md bg-red-50 p-2 text-sm text-red-700">{q.error.message}</p>
      ) : !listId || q.isLoading ? (
        <p className="text-sm text-ink-muted">Loading…</p>
      ) : (
        <MealList key={listId} listId={listId} meals={q.data ?? []} lists={lists} />
      )}
    </div>
  );
}

function MealList({ listId, meals, lists }: { listId: ShoppingListId; meals: Meal[]; lists: ListOption[] }) {
  const { create, update, remove, toShopping } = useMealMutations(listId);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<MealSort>("name");
  useEffect(() => {
    const s = localStorage.getItem(SORT_KEY);
    if (s === "name" || s === "recent" || s === "least-recent") setSort(s);
  }, []);
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<Meal | "new" | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; listId: string } | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [scanned, setScanned] = useState<ScannedRecipe | null>(null);
  const [scanning, setScanning] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);

  async function scan(files: File[]) {
    if (!files.length) return;
    setError(null);
    setScanning(true);
    try {
      setScanned(await scanRecipePhotos(files));
      setEditing("new");
    } catch (e) {
      fail(e);
    } finally {
      setScanning(false);
    }
  }

  const shown = useMemo(() => sortMeals(searchMeals(meals, query), sort), [meals, query, sort]);
  const chosen = meals.filter((m) => selected.has(m.id));
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e));

  function toggleSelect(id: string) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function save(fields: MealFields) {
    setError(null);
    if (editing === "new") {
      create.mutate(fields, { onError: fail, onSuccess: (m) => { setEditing(null); setScanned(null); setOpen(m.id); } });
    } else if (editing) {
      const id = editing.id;
      update.mutate({ id, changes: fields }, { onError: fail, onSuccess: () => setEditing(null) });
    }
  }

  function surprise() {
    const pool = shown.length ? shown : meals;
    const m = randomMeal(pool.length > 1 ? pool.filter((x) => x.id !== picked) : pool);
    if (!m) return;
    setPicked(m.id);
    setOpen(m.id);
    setTimeout(() => document.getElementById(`meal-${m.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-primary" onClick={() => { setScanned(null); setEditing("new"); }}>+ New meal</button>
        <button className="btn" disabled={scanning} onClick={() => photoInput.current?.click()}
          title="Take or pick a photo of a recipe card and fill in the meal for you">
          {scanning ? "Reading recipe…" : "📷 Scan a recipe card"}
        </button>
        {/* No capture attribute: phones offer both the camera and the photo library. */}
        <input ref={photoInput} type="file" accept="image/*" multiple hidden
          onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ""; void scan(files); }} />
        {meals.length > 1 && <button className="btn" onClick={surprise} title="Pick a meal at random">🎲 What's for dinner?</button>}
        <Link href="/shopping" className="btn-ghost ml-auto text-ink-muted">🛒 Shopping list</Link>
      </div>

      {notice && (
        <p className="rounded-md bg-accent-soft p-2 text-sm text-accent">
          {notice.text} <Link href="/shopping" className="font-semibold underline"
            onClick={() => localStorage.setItem(LIST_KEY, notice.listId)}>Open the list</Link>
        </p>
      )}
      {error && <p className="rounded-md bg-red-50 p-2 text-sm text-red-700">{error}</p>}
      {scanning && (
        <p className="rounded-md bg-accent-soft p-2 text-sm text-accent" role="status">
          Reading your recipe. Handwriting can take up to half a minute…
        </p>
      )}

      {meals.length === 0 ? (
        <div className="py-12 text-center text-sm text-ink-muted">
          <p className="mb-1 text-3xl">🍽️</p>
          <p>No meal ideas yet. Add the dinners you make (or want to try).</p>
          <p className="mt-1 text-xs">A recipe is optional. List the ingredients and you can send them to the shopping list in one tap.</p>
          <p className="mt-1 text-xs">Have recipe cards? Tap “Scan a recipe card” and snap a photo (front and back is fine).</p>
        </div>
      ) : (
        <>
          <div className="flex gap-2">
            <input className="input" type="search" placeholder="Search meals or ingredients" value={query}
              onChange={(e) => setQuery(e.target.value)} aria-label="Search meals" />
            <select className="input w-auto!" value={sort} aria-label="Sort meals"
              onChange={(e) => { const v = e.target.value as MealSort; setSort(v); localStorage.setItem(SORT_KEY, v); }}>
              <option value="name">A to Z</option>
              <option value="recent">Newest</option>
              <option value="least-recent">Not had in a while</option>
            </select>
          </div>
          {shown.length === 0 && <p className="text-sm text-ink-muted">No meals match “{query}”.</p>}
          <ul className="space-y-2">
            {shown.map((m) => (
              <MealCard key={m.id} meal={m} open={open === m.id} selected={selected.has(m.id)} highlight={picked === m.id}
                onOpen={() => setOpen(open === m.id ? null : m.id)}
                onSelect={() => toggleSelect(m.id)}
                onFavorite={() => update.mutate({ id: m.id, changes: { favorite: !m.favorite } }, { onError: fail })}
                onEdit={() => setEditing(m)}
                onShop={() => { setSelected(new Set([m.id])); setImporting(true); }}
                onDelete={() => {
                  if (!confirm(`Delete “${m.name}”?`)) return;
                  setSelected((s) => { const n = new Set(s); n.delete(m.id); return n; });
                  remove.mutate(m.id, { onError: fail });
                }} />
            ))}
          </ul>
        </>
      )}

      {chosen.length > 0 && !importing && (
        <div className="fixed inset-x-0 bottom-0 z-40 flex justify-center p-3">
          <div className="card flex w-full max-w-2xl items-center gap-2 p-2 pl-4 shadow-lg">
            <span className="text-sm font-medium">{chosen.length} meal{chosen.length > 1 ? "s" : ""} picked</span>
            <button className="btn-ghost text-ink-muted" onClick={() => setSelected(new Set())}>Clear</button>
            <button className="btn-primary ml-auto" onClick={() => setImporting(true)}>🛒 Add ingredients to list</button>
          </div>
        </div>
      )}

      {editing && <MealEditor meal={editing === "new" ? null : editing} draft={editing === "new" ? scanned : null}
        busy={create.isPending || update.isPending}
        onSave={save} onClose={() => { setEditing(null); setScanned(null); }} />}

      {importing && chosen.length > 0 && (
        <ImportSheet meals={chosen} lists={lists} defaultList={listId} busy={toShopping.isPending}
          onClose={() => setImporting(false)}
          onAdd={(target, lines) => {
            setError(null);
            toShopping.mutate({ shoppingListId: target, lines, mealIds: chosen.map((m) => m.id) }, {
              onError: fail,
              onSuccess: (count) => {
                const where = lists.find((l) => l.id === target)?.label ?? "the list";
                setNotice({ text: count ? `Added ${count} item${count > 1 ? "s" : ""} to ${where}.` : "Nothing new to add.", listId: target });
                setImporting(false);
                setSelected(new Set());
              },
            });
          }} />
      )}
    </>
  );
}

function ago(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.round(days / 7)} weeks ago`;
  return `${Math.round(days / 30)} months ago`;
}

function MealCard({ meal, open, selected, highlight, onOpen, onSelect, onFavorite, onEdit, onShop, onDelete }: {
  meal: Meal;
  open: boolean;
  selected: boolean;
  highlight: boolean;
  onOpen: () => void;
  onSelect: () => void;
  onFavorite: () => void;
  onEdit: () => void;
  onShop: () => void;
  onDelete: () => void;
}) {
  const site = recipeSiteLabel(meal.source_url);
  const href = normalizeRecipeUrl(meal.source_url);
  const steps = instructionSteps(meal.instructions);
  const bits = [
    meal.ingredients.length ? `${meal.ingredients.length} ingredient${meal.ingredients.length > 1 ? "s" : ""}` : null,
    steps.length ? `${steps.length} step${steps.length > 1 ? "s" : ""}` : null,
    nutritionSummary(meal.nutrition),
    site,
    meal.last_shopped_at ? `shopped ${ago(meal.last_shopped_at)}` : null,
  ].filter(Boolean);
  return (
    <li id={`meal-${meal.id}`} className={`card overflow-hidden ${highlight ? "ring-2 ring-accent" : ""}`}>
      <div className="flex items-center gap-3 px-3 py-2">
        <input type="checkbox" checked={selected} onChange={onSelect} disabled={!meal.ingredients.length}
          aria-label={`Pick ${meal.name} for the shopping list`}
          title={meal.ingredients.length ? "Pick for the shopping list" : "Add ingredients to shop for this meal"}
          className="size-5 shrink-0 cursor-pointer accent-[var(--color-accent)] disabled:cursor-not-allowed disabled:opacity-40" />
        <button className="min-w-0 flex-1 text-left" onClick={onOpen} aria-expanded={open}>
          <span className="block truncate font-medium">{meal.name}</span>
          {bits.length > 0 && <span className="block truncate text-xs text-ink-muted">{bits.join(" · ")}</span>}
        </button>
        <button onClick={onFavorite} aria-pressed={meal.favorite} aria-label={meal.favorite ? "Unfavorite" : "Favorite"}
          className={`text-xl leading-none ${meal.favorite ? "text-amber-500" : "text-ink-muted/50 hover:text-amber-500"}`}>
          {meal.favorite ? "★" : "☆"}
        </button>
      </div>
      {open && (
        <div className="space-y-3 border-t border-line bg-surface-muted/40 px-4 py-3 text-sm">
          {meal.ingredients.length > 0 && (
            <div>
              <h3 className="mb-1 font-semibold">Ingredients</h3>
              <ul className="list-disc space-y-0.5 pl-5">
                {meal.ingredients.map((ing, i) => <li key={i}>{ing}</li>)}
              </ul>
            </div>
          )}
          {steps.length > 0 && (
            <div>
              <h3 className="mb-1 font-semibold">Recipe steps</h3>
              {steps.length === 1 ? (
                <p className="whitespace-pre-wrap">{steps[0]}</p>
              ) : (
                <ol className="list-decimal space-y-1.5 pl-5 marker:font-semibold marker:text-accent">
                  {steps.map((step, i) => <li key={i} className="pl-1">{step}</li>)}
                </ol>
              )}
            </div>
          )}
          {hasNutrition(meal.nutrition) && <NutritionFacts nutrition={meal.nutrition} servings={meal.servings} />}
          {meal.notes && <p className="whitespace-pre-wrap text-ink-muted">{meal.notes}</p>}
          {href && (
            <a href={href} target="_blank" rel="noopener noreferrer" className="inline-block font-medium text-accent underline">
              Open recipe on {site ?? "the web"} ↗
            </a>
          )}
          {!meal.ingredients.length && !meal.instructions && !meal.notes && !href && !hasNutrition(meal.nutrition) && (
            <p className="text-ink-muted">No details yet. Add ingredients and recipe steps, or scan a recipe card.</p>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            {meal.ingredients.length > 0 && <button className="btn-primary" onClick={onShop}>🛒 Add to shopping list</button>}
            <button className="btn" onClick={onEdit}>Edit</button>
            <button className="btn-ghost ml-auto text-red-600" onClick={onDelete}>Delete</button>
          </div>
        </div>
      )}
    </li>
  );
}

function MealEditor({ meal, draft, busy, onSave, onClose }: {
  meal: Meal | null;
  /** A scanned recipe card to start a new meal from. */
  draft?: ScannedRecipe | null;
  busy: boolean;
  onSave: (f: MealFields) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(meal?.name ?? draft?.name ?? "");
  const [ingredients, setIngredients] = useState((meal ?? draft)?.ingredients.join("\n") ?? "");
  const [instructions, setInstructions] = useState(meal?.instructions ?? draft?.instructions ?? "");
  const [url, setUrl] = useState(meal?.source_url ?? "");
  const [notes, setNotes] = useState(meal?.notes ?? draft?.notes ?? "");
  const [showLink, setShowLink] = useState(!!meal?.source_url);
  const [servings, setServings] = useState(meal?.servings ? String(meal.servings) : "");
  const [amounts, setAmounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(meal?.nutrition ?? {}).map(([k, v]) => [k, String(v)])));
  const nutrition = cleanNutrition(amounts);
  const servingsNum = parseServings(servings);
  const nutritionChanged = JSON.stringify(nutrition) !== JSON.stringify(cleanNutrition(meal?.nutrition)) ||
    servingsNum !== (meal?.servings ?? null);
  const stepCount = instructionSteps(instructions).length;
  const unsure = !!draft && [name, ingredients, instructions, notes].some((t) => t.includes("[?]"));
  const lines = parseIngredientLines(ingredients);
  const dirty = name !== (meal?.name ?? "") || ingredients !== (meal?.ingredients.join("\n") ?? "") ||
    instructions !== (meal?.instructions ?? "") || url !== (meal?.source_url ?? "") || notes !== (meal?.notes ?? "") ||
    nutritionChanged;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/30 sm:items-center sm:p-4" onClick={() => { if (!dirty && !busy) onClose(); }}>
      <form className="card max-h-[92vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-b-none p-4 sm:rounded-b-lg"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          onSave({
            name: name.trim(),
            ingredients: lines,
            // Several lines become numbered steps ("1. …"); a single paragraph is kept as typed.
            instructions: (stepCount > 1 ? numberSteps(instructionSteps(instructions)) : instructions.trim()) || null,
            source_url: url.trim() || null,
            notes: notes.trim() || null,
            // Only sent when touched, so meals still save before the nutrition columns exist.
            ...(nutritionChanged ? { servings: servingsNum, nutrition } : {}),
          });
        }}>
        <h2>{meal ? "Edit meal" : draft ? "Check the scanned recipe" : "New meal idea"}</h2>
        {draft && (
          <p className="rounded-md bg-accent-soft p-2 text-sm text-accent">
            Read from your photo. Look it over and fix anything before saving.
            {unsure && " Words marked [?] were hard to read."}
          </p>
        )}
        <label className="block"><span className="label">Meal</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={MEAL_LIMITS.name}
            placeholder="e.g. Taco night" autoFocus={!draft} required />
        </label>
        <label className="block"><span className="label">Ingredients <span className="font-normal text-ink-muted">(one per line, optional)</span></span>
          <textarea className="input min-h-32 font-normal" value={ingredients} onChange={(e) => setIngredients(e.target.value)}
            placeholder={"1 lb ground beef\n12 corn tortillas\n1 onion, diced\nshredded cheese"} />
          {lines.length > 0 && <span className="mt-1 block text-xs text-ink-muted">{lines.length} ingredient{lines.length > 1 ? "s" : ""}. Pasting a list from a recipe site works too.</span>}
        </label>
        <label className="block"><span className="label">Recipe steps <span className="font-normal text-ink-muted">(one step per line, optional)</span></span>
          <textarea className="input min-h-36" value={instructions} onChange={(e) => setInstructions(e.target.value)}
            maxLength={MEAL_LIMITS.instructions}
            placeholder={"1. Brown the beef with the onion.\n2. Stir in the taco seasoning and 2/3 cup water.\n3. Simmer 5 minutes, then fill the tortillas."} />
          {stepCount > 1 && <span className="mt-1 block text-xs text-ink-muted">{stepCount} steps. They're numbered for you when you save.</span>}
        </label>
        {showLink ? (
          <label className="block"><span className="label">Recipe link</span>
            <input className="input" value={url} onChange={(e) => setUrl(e.target.value)} maxLength={MEAL_LIMITS.url}
              placeholder="https://…" inputMode="url" />
          </label>
        ) : (
          <button type="button" className="btn-ghost text-accent" onClick={() => setShowLink(true)}>+ Add a recipe link</button>
        )}
        <label className="block"><span className="label">Notes</span>
          <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={MEAL_LIMITS.notes}
            placeholder="Kids love it, double the sauce…" />
        </label>
        <NutritionEditor servings={servings} onServings={setServings} amounts={amounts} onAmounts={setAmounts} />
        <div className="flex gap-2 pt-1">
          <button type="submit" className="btn-primary" disabled={!name.trim() || busy}>{busy ? "Saving…" : "Save"}</button>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </div>
  );
}

function parseServings(text: string): number | null {
  const n = Math.round(Number(text.trim()));
  return text.trim() && Number.isFinite(n) && n >= 1 && n <= MAX_SERVINGS ? n : null;
}

const MACRO_IDS = NUTRIENTS.filter((n) => n.group === "macro").map((n) => n.id);
const MORE_GROUPS: NutrientGroup[] = ["fat-carb", "vitamin", "mineral"];

/** Macros always; micronutrients added one at a time from a picker. Amounts are per serving. */
function NutritionEditor({ servings, onServings, amounts, onAmounts }: {
  servings: string;
  onServings: (v: string) => void;
  amounts: Record<string, string>;
  onAmounts: (f: (prev: Record<string, string>) => Record<string, string>) => void;
}) {
  const entered = Object.keys(amounts).filter((k) => amounts[k]?.trim());
  const [open, setOpen] = useState(entered.length > 0 || !!servings);
  const [added, setAdded] = useState<string[]>([]);
  const extras = NUTRIENTS.filter((n) => n.group !== "macro" && (entered.includes(n.id) || added.includes(n.id)));
  const available = NUTRIENTS.filter((n) => n.group !== "macro" && !extras.includes(n));
  const set = (id: string, v: string) => onAmounts((prev) => ({ ...prev, [id]: v }));
  const removeExtra = (id: string) => {
    setAdded((a) => a.filter((x) => x !== id));
    onAmounts((prev) => { const n = { ...prev }; delete n[id]; return n; });
  };
  const invalid = (id: string) => !!amounts[id]?.trim() && cleanNutrition({ [id]: amounts[id] })[id] == null;

  if (!open) {
    return <button type="button" className="btn-ghost text-accent" onClick={() => setOpen(true)}>+ Add nutrition info</button>;
  }
  const field = (id: string, removable: boolean) => {
    const n = nutrientById(id)!;
    return (
      <label key={id} className="block min-w-0">
        <span className="flex items-center gap-1 text-xs font-medium text-ink-muted">
          <span className="truncate">{n.label}</span>
          {removable && (
            <button type="button" className="ml-auto px-1 text-ink-muted hover:text-red-600" aria-label={`Remove ${n.label}`}
              onClick={() => removeExtra(id)}>×</button>
          )}
        </span>
        <span className="relative block">
          <input className={`input pr-11 ${invalid(id) ? "border-red-400" : ""}`} inputMode="decimal" value={amounts[id] ?? ""}
            onChange={(e) => set(id, e.target.value)} placeholder="–" aria-invalid={invalid(id)} />
          <span className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-xs text-ink-muted">
            {n.unit === "kcal" ? "cal" : n.unit}
          </span>
        </span>
      </label>
    );
  };

  return (
    <fieldset className="space-y-3 rounded-lg border border-line p-3">
      <legend className="px-1 text-sm font-semibold">Nutrition <span className="font-normal text-ink-muted">(per serving, optional)</span></legend>
      <label className="flex items-center gap-2 text-sm"><span className="text-ink-muted">Makes</span>
        <input className="input w-20!" inputMode="numeric" value={servings} onChange={(e) => onServings(e.target.value)}
          placeholder="4" aria-label="Servings" />
        <span className="text-ink-muted">servings</span>
      </label>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{MACRO_IDS.map((id) => field(id, false))}</div>
      {extras.length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{extras.map((n) => field(n.id, true))}</div>
      )}
      {available.length > 0 && (
        <select className="input w-auto!" value="" aria-label="Add a micronutrient"
          onChange={(e) => { const id = e.target.value; if (id) setAdded((a) => [...a, id]); }}>
          <option value="">+ Add vitamins, minerals and more…</option>
          {MORE_GROUPS.map((g) => {
            const opts = available.filter((n) => n.group === g);
            return opts.length ? (
              <optgroup key={g} label={NUTRIENT_GROUP_LABELS[g]}>
                {opts.map((n) => <option key={n.id} value={n.id}>{n.label} ({n.unit})</option>)}
              </optgroup>
            ) : null;
          })}
        </select>
      )}
      {(Object.keys(amounts).some(invalid) || (servings.trim() && parseServings(servings) == null)) && (
        <p className="text-xs text-red-600">Some amounts aren't numbers, so they won't be saved.</p>
      )}
    </fieldset>
  );
}

/** Read-only nutrition panel on an opened meal card. */
function NutritionFacts({ nutrition, servings }: { nutrition: Nutrition; servings: number | null }) {
  const rows = nutritionRows(nutrition);
  const top = rows.filter((r) => ["calories", "protein", "carbs", "fat"].includes(r.nutrient.id));
  const rest = rows.filter((r) => !top.includes(r));
  const split = macroSplit(nutrition);
  return (
    <div>
      <h3 className="mb-1 font-semibold">
        Nutrition <span className="font-normal text-ink-muted">per serving{servings ? ` · makes ${servings}` : ""}</span>
      </h3>
      {top.length > 0 && (
        <div className="mb-2 grid grid-cols-4 gap-2">
          {top.map((r) => (
            <div key={r.nutrient.id} className="rounded-md bg-surface px-2 py-1.5 text-center">
              <div className="font-semibold tabular-nums">{formatAmount(r.amount)}<span className="ml-0.5 text-xs font-normal text-ink-muted">{r.nutrient.unit === "kcal" ? "" : r.nutrient.unit}</span></div>
              <div className="text-xs text-ink-muted">{r.nutrient.label}</div>
            </div>
          ))}
        </div>
      )}
      {split && (
        <p className="mb-2 text-xs text-ink-muted">Calories from {split.protein}% protein · {split.carbs}% carbs · {split.fat}% fat</p>
      )}
      {rest.length > 0 && (
        <table className="w-full text-sm">
          <tbody className="divide-y divide-line">
            {rest.map((r) => (
              <tr key={r.nutrient.id}>
                <td className="py-1">{r.nutrient.label}</td>
                <td className="py-1 text-right tabular-nums">{formatNutrient(r.nutrient.id, r.amount)}</td>
                <td className="w-14 py-1 text-right tabular-nums text-ink-muted">{r.dv != null ? `${r.dv}%` : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {rest.some((r) => r.dv != null) && <p className="mt-1 text-xs text-ink-muted">% is of the daily value on US food labels.</p>}
    </div>
  );
}

function ImportSheet({ meals, lists, defaultList, busy, onClose, onAdd }: {
  meals: Meal[];
  lists: ListOption[];
  defaultList: ShoppingListId;
  busy: boolean;
  onClose: () => void;
  onAdd: (target: ShoppingListId, lines: MealShoppingLine[]) => void;
}) {
  const [target, setTarget] = useState<ShoppingListId>(defaultList);
  const list = useShoppingList(target);
  const lines = useMemo(() => mealShoppingLines(meals, list.data ?? []), [meals, list.data]);
  // Untick what is already on the list or in most pantries; the person can tick them back.
  const [unticked, setUnticked] = useState<Set<number> | null>(null);
  useEffect(() => {
    if (list.isLoading) return;
    setUnticked(new Set(lines.flatMap((l, i) => (l.onList || l.staple ? [i] : []))));
    // Only when the list loads or the target changes, so ticks aren't lost on refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, list.isLoading]);
  const ticked = lines.filter((_, i) => !unticked?.has(i));
  const many = meals.length > 1;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/30 sm:items-center sm:p-4" onClick={() => { if (!busy) onClose(); }}>
      <div className="card flex max-h-[92vh] w-full max-w-lg flex-col rounded-b-none sm:rounded-b-lg" onClick={(e) => e.stopPropagation()}>
        <div className="space-y-2 border-b border-line p-4">
          <h2>Add to shopping list</h2>
          <p className="text-sm text-ink-muted">From {meals.map((m) => m.name).join(", ")}</p>
          {lists.length > 1 && (
            <label className="flex items-center gap-2 text-sm"><span className="text-ink-muted">Add to</span>
              <select className="input w-auto!" value={target} onChange={(e) => { setUnticked(null); setTarget(e.target.value); }}>
                {lists.map((l) => <option key={l.id} value={l.id}>{l.icon} {l.label}</option>)}
              </select>
            </label>
          )}
        </div>
        <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto">
          {list.isLoading || !unticked ? (
            <li className="p-4 text-sm text-ink-muted">Checking the list…</li>
          ) : lines.map((l, i) => (
            <li key={i}>
              <label className="flex cursor-pointer items-center gap-3 px-4 py-2">
                <input type="checkbox" checked={!unticked.has(i)} className="size-5 shrink-0 accent-[var(--color-accent)]"
                  onChange={() => setUnticked((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; })} />
                <span aria-hidden className="text-lg">{CATEGORY_ICONS[l.draft.category] ?? "🛒"}</span>
                <span className="min-w-0 flex-1">
                  <span className={`block truncate ${unticked.has(i) ? "text-ink-muted" : "font-medium"}`}>
                    {l.draft.name}
                    {l.draft.quantity && <span className="ml-1.5 text-sm font-normal text-ink-muted">· {l.draft.quantity}</span>}
                  </span>
                  {(many || l.onList || l.staple) && (
                    <span className="block truncate text-xs text-ink-muted">
                      {[l.onList ? "Already on the list" : l.staple ? "Pantry staple" : null, many ? `for ${l.meals.join(", ")}` : null].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </span>
              </label>
            </li>
          ))}
        </ul>
        {list.error && <p className="mx-4 mt-2 rounded-md bg-red-50 p-2 text-sm text-red-700">{list.error.message}</p>}
        <div className="flex gap-2 border-t border-line p-4">
          <button className="btn-primary" disabled={busy || !unticked || !ticked.length || !!list.error} onClick={() => onAdd(target, ticked)}>
            {busy ? "Adding…" : `Add ${ticked.length} item${ticked.length === 1 ? "" : "s"}`}
          </button>
          <button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
