-- Meal ideas: dinners (or any meal) the family wants to remember, with an
-- optional recipe. Ingredients are kept one per line so they can be sent to the
-- shopping list. Same sharing rules as shopping_items: family_id set = shared
-- with that family, family_id null = personal to its creator.

create table public.meals (
  id uuid primary key default gen_random_uuid(),
  family_id uuid references public.families (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 120),
  ingredients text[] not null default '{}' check (cardinality(ingredients) <= 100),
  instructions text check (length(instructions) <= 20000),
  source_url text check (length(source_url) <= 2000),
  notes text check (length(notes) <= 1000),
  favorite boolean not null default false,
  -- Last time its ingredients were sent to the shopping list.
  last_shopped_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index meals_family_idx on public.meals (family_id);
create index meals_user_idx on public.meals (user_id) where family_id is null;

create trigger meals_touch before update on public.meals
  for each row execute function private.touch_updated_at();

-- The creator never changes.
create function private.meals_keep_owner() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.user_id := old.user_id;
  return new;
end;
$$;
revoke execute on function private.meals_keep_owner() from public, anon;

create trigger meals_keep_owner before update on public.meals
  for each row execute function private.meals_keep_owner();

alter table public.meals enable row level security;

create policy "read meals" on public.meals for select to authenticated
  using (
    (family_id is null and user_id = (select auth.uid()))
    or (family_id is not null and private.is_family_member(family_id))
  );

create policy "add meals" on public.meals for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (family_id is null or private.is_family_member(family_id))
  );

create policy "edit meals" on public.meals for update to authenticated
  using (
    (family_id is null and user_id = (select auth.uid()))
    or (family_id is not null and private.is_family_member(family_id))
  )
  with check (
    (family_id is null and user_id = (select auth.uid()))
    or (family_id is not null and private.is_family_member(family_id))
  );

create policy "remove meals" on public.meals for delete to authenticated
  using (
    (family_id is null and user_id = (select auth.uid()))
    or (family_id is not null and private.is_family_member(family_id))
  );

grant select, insert, update, delete on public.meals to authenticated;

alter publication supabase_realtime add table public.meals;
