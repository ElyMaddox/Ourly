-- To-do lists: named lists such as "Cleaning" or "Yard work" that to-dos can
-- be filed under. A to-do with no list sits on the main "To-dos" list.
-- A list with family_id set is shared with everyone in that family; one with
-- family_id null is personal and only its owner can see it.
-- Lists only group to-dos: who can see a to-do is still decided by its
-- calendars (the app puts a family list's to-dos on that family's calendar).

create table public.todo_lists (
  id uuid primary key default gen_random_uuid(),
  family_id uuid references public.families (id) on delete cascade,
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 60),
  icon text check (length(icon) <= 16),
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index todo_lists_family_idx on public.todo_lists (family_id);
create index todo_lists_owner_idx on public.todo_lists (owner_id) where family_id is null;

-- Deleting a list moves its to-dos back to the main list.
alter table public.items
  add column list_id uuid references public.todo_lists (id) on delete set null;
create index items_list_idx on public.items (list_id) where list_id is not null;

create function private.can_read_todo_list(lid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.todo_lists l
    where l.id = lid
      and (
        (l.family_id is null and l.owner_id = (select auth.uid()))
        or (l.family_id is not null and private.is_family_member(l.family_id))
      )
  );
$$;
revoke execute on function private.can_read_todo_list(uuid) from public, anon;
grant execute on function private.can_read_todo_list(uuid) to authenticated;

-- The owner never changes, and a list can't be moved to a family you aren't in.
create function private.todo_lists_keep_owner() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.id := old.id;
  new.owner_id := old.owner_id;
  new.created_at := old.created_at;
  return new;
end;
$$;
revoke execute on function private.todo_lists_keep_owner() from public, anon;

create trigger todo_lists_keep_owner before update on public.todo_lists
  for each row execute function private.todo_lists_keep_owner();

-- A to-do can only be filed under a list the person filing it can see.
create function private.items_check_list() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.list_id is not null
     and (tg_op = 'INSERT' or new.list_id is distinct from old.list_id)
     and (select auth.uid()) is not null
     and not private.can_read_todo_list(new.list_id) then
    raise exception 'you can only file a to-do under a list you can see' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function private.items_check_list() from public, anon;

create trigger items_check_list before insert or update of list_id on public.items
  for each row execute function private.items_check_list();

alter table public.todo_lists enable row level security;

create policy "read todo lists" on public.todo_lists for select to authenticated
  using (
    (family_id is null and owner_id = (select auth.uid()))
    or (family_id is not null and private.is_family_member(family_id))
  );

create policy "add todo lists" on public.todo_lists for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and (family_id is null or private.is_family_member(family_id))
  );

create policy "edit todo lists" on public.todo_lists for update to authenticated
  using (
    (family_id is null and owner_id = (select auth.uid()))
    or (family_id is not null and private.is_family_member(family_id))
  )
  with check (
    (family_id is null and owner_id = (select auth.uid()))
    or (family_id is not null and private.is_family_member(family_id))
  );

create policy "remove todo lists" on public.todo_lists for delete to authenticated
  using (
    (family_id is null and owner_id = (select auth.uid()))
    or (family_id is not null and private.is_family_member(family_id))
  );

grant select, insert, update, delete on public.todo_lists to authenticated;

-- Live updates so a list made on one phone shows up on the other.
alter publication supabase_realtime add table public.todo_lists;
