-- Ourly initial schema: profiles, families, calendars, item types, items.
-- Events and to-dos are one table (`items`). See docs in README.

create schema if not exists private;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.family_role as enum ('owner', 'member');
create type public.calendar_kind as enum ('personal', 'family');

-- ---------------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  avatar_color text not null default '#6366f1' check (avatar_color ~ '^#[0-9a-fA-F]{6}$'),
  time_zone text not null default 'America/Chicago',
  week_start smallint not null default 0 check (week_start between 0 and 6),
  archive_after_days smallint not null default 3 check (archive_after_days between 0 and 60),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Families
-- ---------------------------------------------------------------------------
create table public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 80),
  settings jsonb not null default '{}'::jsonb,
  created_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.family_members (
  family_id uuid not null references public.families (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.family_role not null default 'member',
  joined_at timestamptz not null default now(),
  primary key (family_id, user_id)
);
create index family_members_user_idx on public.family_members (user_id);

create table public.family_invites (
  code text primary key default encode(extensions.gen_random_bytes(6), 'hex'),
  family_id uuid not null references public.families (id) on delete cascade,
  created_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  expires_at timestamptz not null default now() + interval '7 days',
  created_at timestamptz not null default now()
);
create index family_invites_family_idx on public.family_invites (family_id);

-- ---------------------------------------------------------------------------
-- Calendars: one personal per user, one per family (created automatically)
-- ---------------------------------------------------------------------------
create table public.calendars (
  id uuid primary key default gen_random_uuid(),
  kind public.calendar_kind not null,
  owner_id uuid references public.profiles (id) on delete cascade,
  family_id uuid references public.families (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  check (
    (kind = 'personal' and owner_id is not null and family_id is null)
    or (kind = 'family' and family_id is not null and owner_id is null)
  )
);
create unique index calendars_one_personal on public.calendars (owner_id) where kind = 'personal';
create unique index calendars_one_family on public.calendars (family_id) where kind = 'family';

-- ---------------------------------------------------------------------------
-- Item types: built-in (owner_id null) + custom per user. Colors are per user.
-- ---------------------------------------------------------------------------
create table public.item_types (
  id uuid primary key default gen_random_uuid(),
  key text unique,
  name text not null check (length(name) between 1 and 40),
  icon text,
  default_color text not null default '#9ca3af' check (default_color ~ '^#[0-9a-fA-F]{6}$'),
  owner_id uuid references public.profiles (id) on delete cascade,
  sort_order int not null default 100,
  created_at timestamptz not null default now()
);
create unique index item_types_owner_name on public.item_types (owner_id, lower(name)) where owner_id is not null;
create unique index item_types_builtin_name on public.item_types (lower(name)) where owner_id is null;

create table public.user_type_colors (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  type_id uuid not null references public.item_types (id) on delete cascade,
  color text not null check (color ~ '^#[0-9a-fA-F]{6}$'),
  primary key (user_id, type_id)
);
create index user_type_colors_type_idx on public.user_type_colors (type_id);

-- ---------------------------------------------------------------------------
-- Items: events and to-dos in one table
--   start_at + end_at  -> time block on the calendar
--   due_at only        -> due marker on the calendar
--   no dates           -> to-do list only
-- ---------------------------------------------------------------------------
create table public.items (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 1 and 500),
  notes text,
  type_id uuid references public.item_types (id) on delete set null,
  is_task boolean not null default false,
  urgency smallint check (urgency between 1 and 5),
  start_at timestamptz,
  end_at timestamptz,
  all_day boolean not null default false,
  due_at timestamptz,
  completed_at timestamptz,
  parent_id uuid references public.items (id) on delete cascade,
  rrule text,
  time_zone text not null default 'UTC',
  created_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((start_at is null) = (end_at is null)),
  check (end_at is null or end_at >= start_at),
  check (rrule is null or start_at is not null or due_at is not null)
);
create index items_created_by_idx on public.items (created_by);
create index items_parent_idx on public.items (parent_id);
create index items_type_idx on public.items (type_id);
create index items_start_idx on public.items (start_at);
create index items_due_idx on public.items (due_at);

create table public.item_calendars (
  item_id uuid not null references public.items (id) on delete cascade,
  calendar_id uuid not null references public.calendars (id) on delete cascade,
  primary key (item_id, calendar_id)
);
create index item_calendars_calendar_idx on public.item_calendars (calendar_id);

create table public.item_assignees (
  item_id uuid not null references public.items (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  primary key (item_id, user_id)
);
create index item_assignees_user_idx on public.item_assignees (user_id);

-- Changes to a single occurrence of a repeating item ("this one" edits,
-- skipped occurrences, and per-occurrence completion of repeating tasks).
create table public.item_occurrences (
  item_id uuid not null references public.items (id) on delete cascade,
  original_start timestamptz not null,
  cancelled boolean not null default false,
  title text,
  notes text,
  start_at timestamptz,
  end_at timestamptz,
  completed_at timestamptz,
  primary key (item_id, original_start)
);

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  minutes_before int not null check (minutes_before between 0 and 40320),
  created_at timestamptz not null default now(),
  unique (item_id, user_id, minutes_before)
);
create index reminders_user_idx on public.reminders (user_id);

-- ---------------------------------------------------------------------------
-- Helper functions (private schema: not exposed through the API)
-- ---------------------------------------------------------------------------
create function private.is_family_member(fid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.family_members m
    where m.family_id = fid and m.user_id = (select auth.uid())
  );
$$;

create function private.is_family_owner(fid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.family_members m
    where m.family_id = fid and m.user_id = (select auth.uid()) and m.role = 'owner'
  );
$$;

create function private.shares_family(other uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.family_members a
    join public.family_members b on a.family_id = b.family_id
    where a.user_id = (select auth.uid()) and b.user_id = other
  );
$$;

create function private.can_read_calendar(cid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.calendars c
    where c.id = cid
      and (
        c.owner_id = (select auth.uid())
        or (c.family_id is not null and exists (
          select 1 from public.family_members m
          where m.family_id = c.family_id and m.user_id = (select auth.uid())
        ))
      )
  );
$$;

-- An item is readable by its creator, by anyone who can read a calendar it is
-- on, and (for subtasks) by anyone who can read its parent.
create function private.can_read_item(iid uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  cur uuid := iid;
  depth int := 0;
  rec record;
begin
  while cur is not null and depth < 10 loop
    select i.created_by, i.parent_id into rec from public.items i where i.id = cur;
    if not found then
      return false;
    end if;
    if rec.created_by = (select auth.uid()) then
      return true;
    end if;
    if exists (
      select 1 from public.item_calendars ic
      where ic.item_id = cur and private.can_read_calendar(ic.calendar_id)
    ) then
      return true;
    end if;
    cur := rec.parent_id;
    depth := depth + 1;
  end loop;
  return false;
end;
$$;

-- Editing: the creator, or any member of a family the item (or its parent) is
-- shared with. Deleting is limited to the creator by policy.
create function private.can_edit_item(iid uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  cur uuid := iid;
  depth int := 0;
  rec record;
begin
  while cur is not null and depth < 10 loop
    select i.created_by, i.parent_id into rec from public.items i where i.id = cur;
    if not found then
      return false;
    end if;
    if rec.created_by = (select auth.uid()) then
      return true;
    end if;
    if exists (
      select 1 from public.item_calendars ic
      join public.calendars c on c.id = ic.calendar_id
      where ic.item_id = cur and c.kind = 'family' and private.is_family_member(c.family_id)
    ) then
      return true;
    end if;
    cur := rec.parent_id;
    depth := depth + 1;
  end loop;
  return false;
end;
$$;

create function private.can_read_type(tid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.item_types t
    where t.id = tid
      and (
        t.owner_id is null
        or t.owner_id = (select auth.uid())
        or private.shares_family(t.owner_id)
      )
  );
$$;

grant usage on schema private to authenticated;
grant execute on all functions in schema private to authenticated;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
create function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), split_part(new.email, '@', 1), '')
  );
  insert into public.calendars (kind, owner_id, name)
  values ('personal', new.id, 'Personal');
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

create function private.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger items_touch_updated_at
  before update on public.items
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------------
-- RPCs for family management
-- ---------------------------------------------------------------------------
create function public.create_family(family_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  fid uuid;
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'not signed in';
  end if;
  insert into public.families (name, created_by) values (family_name, uid) returning id into fid;
  insert into public.family_members (family_id, user_id, role) values (fid, uid, 'owner');
  insert into public.calendars (kind, family_id, name) values ('family', fid, family_name);
  return fid;
end;
$$;

create function public.create_family_invite(fid uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  invite_code text;
begin
  if not private.is_family_member(fid) then
    raise exception 'not a member of this family';
  end if;
  insert into public.family_invites (family_id, created_by)
  values (fid, (select auth.uid()))
  returning code into invite_code;
  return invite_code;
end;
$$;

create function public.join_family(invite_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  fid uuid;
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'not signed in';
  end if;
  select i.family_id into fid from public.family_invites i
  where i.code = lower(trim(invite_code)) and i.expires_at > now();
  if fid is null then
    raise exception 'invite code is invalid or expired';
  end if;
  insert into public.family_members (family_id, user_id, role)
  values (fid, uid, 'member')
  on conflict do nothing;
  return fid;
end;
$$;

revoke execute on function public.create_family(text) from anon;
revoke execute on function public.create_family_invite(uuid) from anon;
revoke execute on function public.join_family(text) from anon;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.families enable row level security;
alter table public.family_members enable row level security;
alter table public.family_invites enable row level security;
alter table public.calendars enable row level security;
alter table public.item_types enable row level security;
alter table public.user_type_colors enable row level security;
alter table public.items enable row level security;
alter table public.item_calendars enable row level security;
alter table public.item_assignees enable row level security;
alter table public.item_occurrences enable row level security;
alter table public.reminders enable row level security;

-- profiles
create policy "read own or family profiles" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.shares_family(id));
create policy "update own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- families
create policy "members read family" on public.families for select to authenticated
  using (private.is_family_member(id));
create policy "owners update family" on public.families for update to authenticated
  using (private.is_family_owner(id)) with check (private.is_family_owner(id));
create policy "owners delete family" on public.families for delete to authenticated
  using (private.is_family_owner(id));

-- family_members (insert happens through create_family / join_family)
create policy "members read members" on public.family_members for select to authenticated
  using (private.is_family_member(family_id));
create policy "leave or owner removes" on public.family_members for delete to authenticated
  using (user_id = (select auth.uid()) or private.is_family_owner(family_id));
create policy "owners change roles" on public.family_members for update to authenticated
  using (private.is_family_owner(family_id)) with check (private.is_family_owner(family_id));

-- family_invites
create policy "members read invites" on public.family_invites for select to authenticated
  using (private.is_family_member(family_id));
create policy "members delete invites" on public.family_invites for delete to authenticated
  using (private.is_family_member(family_id));

-- calendars
create policy "read visible calendars" on public.calendars for select to authenticated
  using (private.can_read_calendar(id));
create policy "rename own or family calendar" on public.calendars for update to authenticated
  using (private.can_read_calendar(id)) with check (private.can_read_calendar(id));

-- item_types
create policy "read visible types" on public.item_types for select to authenticated
  using (owner_id is null or owner_id = (select auth.uid()) or private.shares_family(owner_id));
create policy "create own types" on public.item_types for insert to authenticated
  with check (owner_id = (select auth.uid()) and key is null);
create policy "update own types" on public.item_types for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()) and key is null);
create policy "delete own types" on public.item_types for delete to authenticated
  using (owner_id = (select auth.uid()));

-- user_type_colors
create policy "own colors" on public.user_type_colors for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and private.can_read_type(type_id));

-- items
create policy "read items" on public.items for select to authenticated
  using (created_by = (select auth.uid()) or private.can_read_item(id));
create policy "create items" on public.items for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (parent_id is null or private.can_edit_item(parent_id))
    and (type_id is null or private.can_read_type(type_id))
  );
create policy "edit items" on public.items for update to authenticated
  using (private.can_edit_item(id))
  with check (type_id is null or private.can_read_type(type_id));
create policy "creator deletes items" on public.items for delete to authenticated
  using (created_by = (select auth.uid()));

-- item_calendars
create policy "read item calendars" on public.item_calendars for select to authenticated
  using (private.can_read_item(item_id));
create policy "add item to calendar" on public.item_calendars for insert to authenticated
  with check (private.can_edit_item(item_id) and private.can_read_calendar(calendar_id));
create policy "remove item from calendar" on public.item_calendars for delete to authenticated
  using (private.can_edit_item(item_id));

-- item_assignees
create policy "read assignees" on public.item_assignees for select to authenticated
  using (private.can_read_item(item_id));
create policy "assign" on public.item_assignees for insert to authenticated
  with check (
    private.can_edit_item(item_id)
    and (user_id = (select auth.uid()) or private.shares_family(user_id))
  );
create policy "unassign" on public.item_assignees for delete to authenticated
  using (private.can_edit_item(item_id));

-- item_occurrences
create policy "read occurrences" on public.item_occurrences for select to authenticated
  using (private.can_read_item(item_id));
create policy "write occurrences" on public.item_occurrences for insert to authenticated
  with check (private.can_edit_item(item_id));
create policy "update occurrences" on public.item_occurrences for update to authenticated
  using (private.can_edit_item(item_id)) with check (private.can_edit_item(item_id));
create policy "delete occurrences" on public.item_occurrences for delete to authenticated
  using (private.can_edit_item(item_id));

-- reminders
create policy "own reminders" on public.reminders for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and private.can_read_item(item_id));

-- ---------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table
  public.items, public.item_calendars, public.item_assignees, public.item_occurrences;

-- ---------------------------------------------------------------------------
-- Built-in item types
-- ---------------------------------------------------------------------------
insert into public.item_types (key, name, icon, default_color, sort_order) values
  ('work',        'Work',        'briefcase',   '#2563eb', 10),
  ('school',      'School',      'book',        '#7c3aed', 20),
  ('appointment', 'Appointment', 'stethoscope', '#dc2626', 30),
  ('social',      'Social',      'party',       '#ec4899', 40),
  ('family',      'Family',      'home',        '#f97316', 50),
  ('errand',      'Errand',      'cart',        '#ca8a04', 60),
  ('chore',       'Chore',       'broom',       '#65a30d', 70),
  ('exercise',    'Exercise',    'dumbbell',    '#16a34a', 80),
  ('travel',      'Travel',      'plane',       '#0891b2', 90),
  ('holiday',     'Holiday',     'gift',        '#be123c', 100),
  ('birthday',    'Birthday',    'cake',        '#db2777', 110),
  ('bills',       'Bills',       'receipt',     '#4d7c0f', 120),
  ('reminder',    'Reminder',    'bell',        '#0d9488', 130),
  ('pet',         'Pet',         'paw',         '#a16207', 140),
  ('personal',    'Personal',    'user',        '#6366f1', 150),
  ('other',       'Other',       'dot',         '#64748b', 160);
