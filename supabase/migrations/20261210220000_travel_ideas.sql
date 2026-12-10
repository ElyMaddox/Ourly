-- Travel ideas: places the family wants to go, with a rough price and the
-- basics (when, how long, notes, a link), plus optional trip dates, who's in,
-- and a short checklist. Not a full trip planner.
-- Same sharing rules as meals: family_id set = shared with that family,
-- family_id null = personal to its creator.

create table public.travel_ideas (
  id uuid primary key default gen_random_uuid(),
  family_id uuid references public.families (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  -- Where: "Lisbon, Portugal", "Smoky Mountains cabin".
  destination text not null check (length(btrim(destination)) between 1 and 120),
  status text not null default 'idea' check (status in ('idea', 'planning', 'booked', 'been')),
  -- Rough price in whole dollars. Either end can be left out ("about $800" = low only).
  cost_low integer check (cost_low between 0 and 10000000),
  cost_high integer check (cost_high between 0 and 10000000),
  cost_per text not null default 'trip' check (cost_per in ('trip', 'person', 'night')),
  -- Free text on purpose: "Spring", "October 2027", "Any long weekend".
  best_time text check (length(best_time) <= 80),
  nights smallint check (nights between 0 and 365),
  link text check (length(link) <= 2000),
  notes text check (length(notes) <= 4000),
  favorite boolean not null default false,
  -- Optional trip dates once it's real. Nights are worked out from them.
  start_date date,
  end_date date,
  -- The all-day Planner event made by "Add to calendar", if any.
  item_id uuid references public.items (id) on delete set null,
  -- Who is keen ("I'm in"): profile ids.
  interested uuid[] not null default '{}' check (cardinality(interested) <= 50),
  -- Simple per-trip to-do/packing list: [{"text": "Renew passport", "done": false}].
  checklist jsonb not null default '[]'
    check (jsonb_typeof(checklist) = 'array' and jsonb_array_length(checklist) <= 200 and length(checklist::text) <= 20000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (cost_low is null or cost_high is null or cost_high >= cost_low),
  check (start_date is null or end_date is null or end_date >= start_date)
);
create index travel_ideas_family_idx on public.travel_ideas (family_id);
create index travel_ideas_user_idx on public.travel_ideas (user_id) where family_id is null;

create trigger travel_ideas_touch before update on public.travel_ideas
  for each row execute function private.touch_updated_at();

-- The creator never changes.
create function private.travel_ideas_keep_owner() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.user_id := old.user_id;
  new.created_at := old.created_at;
  return new;
end;
$$;
revoke execute on function private.travel_ideas_keep_owner() from public, anon;

create trigger travel_ideas_keep_owner before update on public.travel_ideas
  for each row execute function private.travel_ideas_keep_owner();

alter table public.travel_ideas enable row level security;

create policy "read travel ideas" on public.travel_ideas for select to authenticated
  using (
    (family_id is null and user_id = (select auth.uid()))
    or (family_id is not null and private.is_family_member(family_id))
  );

create policy "add travel ideas" on public.travel_ideas for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (family_id is null or private.is_family_member(family_id))
  );

create policy "edit travel ideas" on public.travel_ideas for update to authenticated
  using (
    (family_id is null and user_id = (select auth.uid()))
    or (family_id is not null and private.is_family_member(family_id))
  )
  with check (
    (family_id is null and user_id = (select auth.uid()))
    or (family_id is not null and private.is_family_member(family_id))
  );

create policy "remove travel ideas" on public.travel_ideas for delete to authenticated
  using (
    (family_id is null and user_id = (select auth.uid()))
    or (family_id is not null and private.is_family_member(family_id))
  );

grant select, insert, update, delete on public.travel_ideas to authenticated;

alter publication supabase_realtime add table public.travel_ideas;
