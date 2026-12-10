-- Push reminders for events and to-dos.
--
-- `reminders` (from the first migration) holds each person's own reminders per
-- item. This adds the browser push subscriptions that reminders are delivered
-- to, a log of what was sent (so each reminder fires once per occurrence), and
-- a function the server uses to find reminders whose owner can still see the item.
-- A pg_cron job (see 20261210190100) calls the website every minute to send them.

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  endpoint text not null unique check (endpoint like 'https://%' and length(endpoint) <= 2000),
  p256dh text not null check (length(p256dh) <= 200),
  auth text not null check (length(auth) <= 200),
  user_agent text check (length(user_agent) <= 500),
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

create policy "own push subscriptions" on public.push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()));
create policy "add own push subscription" on public.push_subscriptions for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "update own push subscription" on public.push_subscriptions for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "remove own push subscription" on public.push_subscriptions for delete to authenticated
  using (user_id = (select auth.uid()));

-- One row per reminder per occurrence that was sent. Written by the server only.
create table public.reminder_deliveries (
  reminder_id uuid not null references public.reminders (id) on delete cascade,
  occurrence_at timestamptz not null,
  sent_at timestamptz not null default now(),
  primary key (reminder_id, occurrence_at)
);
create index reminder_deliveries_sent_idx on public.reminder_deliveries (sent_at);

alter table public.reminder_deliveries enable row level security;

create policy "read own deliveries" on public.reminder_deliveries for select to authenticated
  using (exists (
    select 1 from public.reminders r where r.id = reminder_id and r.user_id = (select auth.uid())
  ));

-- Same rule as private.can_read_item, for a given user instead of auth.uid().
create function private.user_can_read_item(uid uuid, iid uuid)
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
    if rec.created_by = uid then
      return true;
    end if;
    if exists (
      select 1 from public.item_calendars ic
      join public.calendars c on c.id = ic.calendar_id
      where ic.item_id = cur
        and (c.owner_id = uid or (c.family_id is not null and exists (
          select 1 from public.family_members m where m.family_id = c.family_id and m.user_id = uid
        )))
    ) then
      return true;
    end if;
    cur := rec.parent_id;
    depth := depth + 1;
  end loop;
  return false;
end;
$$;
revoke execute on function private.user_can_read_item(uuid, uuid) from public, anon, authenticated;

-- Every reminder whose owner has a push subscription and can still see the item.
-- Server only (service role).
create function public.active_reminders()
returns setof public.reminders language sql stable security definer set search_path = '' as $$
  select r.* from public.reminders r
  where exists (select 1 from public.push_subscriptions s where s.user_id = r.user_id)
    and private.user_can_read_item(r.user_id, r.item_id);
$$;
revoke execute on function public.active_reminders() from public, anon, authenticated;
grant execute on function public.active_reminders() to service_role;
