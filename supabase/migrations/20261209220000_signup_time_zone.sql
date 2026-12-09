-- New accounts start in the time zone their browser reported at signup
-- (raw_user_meta_data.time_zone), falling back to America/New_York.
create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  tz text := nullif(new.raw_user_meta_data ->> 'time_zone', '');
begin
  if tz is null or not exists (select 1 from pg_catalog.pg_timezone_names where name = tz) then
    tz := 'America/New_York';
  end if;
  insert into public.profiles (id, display_name, time_zone)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), split_part(new.email, '@', 1), ''),
    tz
  );
  insert into public.calendars (kind, owner_id, name)
  values ('personal', new.id, 'Personal');
  return new;
end;
$$;

-- New York is the standard zone for new profiles.
alter table public.profiles alter column time_zone set default 'America/New_York';
