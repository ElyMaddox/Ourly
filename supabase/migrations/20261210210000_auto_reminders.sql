-- Automatic reminders: dated to-dos and Appointment events get a reminder for
-- their creator 1 hour before (9 AM on the day for all-day / no-time items).
-- Covers every way an item is made (editor, quick add, iPhone app). The web
-- editor then writes the person's own choice over it, including "none".
-- Same rule as core defaultReminderMinutes.

create function private.auto_reminder_minutes(i public.items)
returns int language sql stable security definer set search_path = '' as $$
  select case
    when i.start_at is null and i.due_at is null then null
    when i.is_task or exists (
      select 1 from public.item_types t where t.id = i.type_id and t.key = 'appointment'
    ) then case when i.all_day then 0 else 60 end
    else null
  end;
$$;
revoke execute on function private.auto_reminder_minutes(public.items) from public, anon, authenticated;

create function private.add_auto_reminder()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  m int := private.auto_reminder_minutes(new);
begin
  if m is null then
    return null;
  end if;
  -- On update, only when the item newly qualifies (got a date, became a to-do
  -- or an appointment) and its creator has no reminders on it yet, so removing
  -- the reminder by hand sticks.
  if tg_op = 'UPDATE' then
    if private.auto_reminder_minutes(old) is not null then
      return null;
    end if;
    if exists (select 1 from public.reminders r where r.item_id = new.id and r.user_id = new.created_by) then
      return null;
    end if;
  end if;
  insert into public.reminders (item_id, user_id, minutes_before)
  values (new.id, new.created_by, m)
  on conflict (item_id, user_id, minutes_before) do nothing;
  return null;
end;
$$;
revoke execute on function private.add_auto_reminder() from public, anon, authenticated;

create trigger items_auto_reminder_insert after insert on public.items
  for each row execute function private.add_auto_reminder();
create trigger items_auto_reminder_update after update of start_at, due_at, type_id, is_task on public.items
  for each row execute function private.add_auto_reminder();

-- Existing items: upcoming (or repeating) dated to-dos that aren't done, and
-- upcoming or repeating appointments, whose creator has no reminder on them yet.
insert into public.reminders (item_id, user_id, minutes_before)
select i.id, i.created_by, private.auto_reminder_minutes(i)
from public.items i
where private.auto_reminder_minutes(i) is not null
  and (i.rrule is not null or coalesce(i.start_at, i.due_at) > now() - interval '1 day')
  and not (i.is_task and i.completed_at is not null and i.rrule is null)
  and not exists (select 1 from public.reminders r where r.item_id = i.id and r.user_id = i.created_by)
on conflict do nothing;
