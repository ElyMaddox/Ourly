-- Who may link banks with Plaid. Off by default; only the service role (or the
-- SQL editor) can turn it on, so the 10-Item Plaid Trial can't be used up by
-- strangers who sign up.
alter table public.profiles add column plaid_enabled boolean not null default false;

-- "update own profile" lets people update their own row, so block this column
-- for client roles with a trigger (column grants would need updating for every
-- new profile column).
create or replace function private.guard_plaid_enabled() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.plaid_enabled is distinct from old.plaid_enabled
     and current_user in ('anon', 'authenticated') then
    raise exception 'plaid_enabled can only be changed by an admin' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger profiles_guard_plaid_enabled before update on public.profiles
  for each row execute function private.guard_plaid_enabled();
