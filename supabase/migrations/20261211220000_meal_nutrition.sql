-- Nutrition facts for meal ideas: how many servings the recipe makes, and
-- macros/micronutrients per serving as { nutrient_id: amount } (see
-- packages/core/src/nutrition.ts for the ids and units). Existing RLS on
-- meals covers the new columns.

alter table public.meals
  add column servings smallint check (servings between 1 and 100),
  add column nutrition jsonb not null default '{}'::jsonb
    check (jsonb_typeof(nutrition) = 'object' and pg_column_size(nutrition) <= 4000);
