-- Period tracker, plus a per-person choice of which tabs show in the app.
--
-- period_days is strictly private: one row per day someone logged (flow,
-- symptoms, mood, a note), readable and writable only by that person. No
-- family sharing, not even read-only, and the table is left out of the
-- realtime publication on purpose.

create table public.period_days (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  day date not null,
  -- null = no bleeding that day (a symptoms-only log).
  flow text check (flow in ('spotting', 'light', 'medium', 'heavy')),
  symptoms text[] not null default '{}'
    check (cardinality(symptoms) <= 30 and length(array_to_string(symptoms, ',')) <= 600),
  mood text check (length(mood) <= 30),
  notes text check (length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, day)
);

create trigger period_days_touch before update on public.period_days
  for each row execute function private.touch_updated_at();

-- The owner never changes.
create function private.period_days_keep_owner() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.user_id := old.user_id;
  new.created_at := old.created_at;
  return new;
end;
$$;
revoke execute on function private.period_days_keep_owner() from public, anon;

create trigger period_days_keep_owner before update on public.period_days
  for each row execute function private.period_days_keep_owner();

alter table public.period_days enable row level security;

create policy "own period days" on public.period_days for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on public.period_days from anon;

-- Tabs this person has turned off. Stored as the tabs hidden (not shown) so a
-- tab added later shows up for everyone until they turn it off. Unknown keys
-- are ignored by the app. profiles' existing RLS (update: self) covers it.
alter table public.profiles
  add column hidden_tabs text[] not null default '{}'
  check (cardinality(hidden_tabs) <= 30 and length(array_to_string(hidden_tabs, ',')) <= 600);
