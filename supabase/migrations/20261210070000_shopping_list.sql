-- Shopping list: items the family needs to buy.
-- A row with family_id set is shared with everyone in that family; a row with
-- family_id null is a personal list only its creator can see.
-- Aisle grouping (category) is guessed by the app from the name and can be changed.

create table public.shopping_items (
  id uuid primary key default gen_random_uuid(),
  family_id uuid references public.families (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 200),
  quantity text check (length(quantity) <= 40),
  category text not null default 'Other' check (length(category) between 1 and 40),
  notes text check (length(notes) <= 500),
  checked boolean not null default false,
  checked_at timestamptz,
  checked_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index shopping_items_family_idx on public.shopping_items (family_id, checked);
create index shopping_items_user_idx on public.shopping_items (user_id) where family_id is null;

create trigger shopping_items_touch before update on public.shopping_items
  for each row execute function private.touch_updated_at();

-- Record who checked an item off and when; clear it when unchecked.
create function private.shopping_stamp_checked() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.checked and (tg_op = 'INSERT' or not old.checked) then
    new.checked_at := now();
    new.checked_by := (select auth.uid());
  elsif not new.checked then
    new.checked_at := null;
    new.checked_by := null;
  end if;
  -- The creator never changes.
  if tg_op = 'UPDATE' then
    new.user_id := old.user_id;
  end if;
  return new;
end;
$$;
revoke execute on function private.shopping_stamp_checked() from public, anon;

create trigger shopping_items_stamp before insert or update on public.shopping_items
  for each row execute function private.shopping_stamp_checked();

alter table public.shopping_items enable row level security;

create policy "read shopping items" on public.shopping_items for select to authenticated
  using (
    (family_id is null and user_id = (select auth.uid()))
    or (family_id is not null and private.is_family_member(family_id))
  );

create policy "add shopping items" on public.shopping_items for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (family_id is null or private.is_family_member(family_id))
  );

create policy "edit shopping items" on public.shopping_items for update to authenticated
  using (
    (family_id is null and user_id = (select auth.uid()))
    or (family_id is not null and private.is_family_member(family_id))
  )
  with check (
    (family_id is null and user_id = (select auth.uid()))
    or (family_id is not null and private.is_family_member(family_id))
  );

create policy "remove shopping items" on public.shopping_items for delete to authenticated
  using (
    (family_id is null and user_id = (select auth.uid()))
    or (family_id is not null and private.is_family_member(family_id))
  );

grant select, insert, update, delete on public.shopping_items to authenticated;

-- Live updates so a list edited on one phone shows up on the other.
alter publication supabase_realtime add table public.shopping_items;
