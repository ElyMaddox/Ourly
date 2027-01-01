-- Two-step sign-in (MFA), enforced in the database. It is opt-in per person:
-- once an account has a verified authenticator, a session that only gave the
-- password (aal1) can't read or write anything. Accounts without one are
-- unaffected.

create function private.mfa_ok()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2'
    or not exists (
      select 1 from auth.mfa_factors f
      where f.user_id = (select auth.uid()) and f.status = 'verified'
    );
$$;
revoke all on function private.mfa_ok() from public;
grant execute on function private.mfa_ok() to authenticated;

-- Restrictive: it narrows every other policy on the table instead of adding access.
-- New tables need the same policy in their own migration.
do $$
declare
  t record;
begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')
  loop
    execute format(
      'create policy "two-step sign-in" on public.%I as restrictive for all to authenticated
         using ((select private.mfa_ok())) with check ((select private.mfa_ok()))', t.relname);
  end loop;
end;
$$;

-- These run as their owner and skip the policies above, so they check for themselves.
-- Otherwise unchanged.
create or replace function public.create_family(family_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  fid uuid;
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'not signed in';
  end if;
  if not private.mfa_ok() then
    raise exception 'enter your two-step sign-in code first';
  end if;
  insert into public.families (name, created_by) values (family_name, uid) returning id into fid;
  insert into public.family_members (family_id, user_id, role) values (fid, uid, 'owner');
  insert into public.calendars (kind, family_id, name) values ('family', fid, family_name);
  return fid;
end;
$$;

create or replace function public.create_family_invite(fid uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  invite_code text;
begin
  if not private.mfa_ok() then
    raise exception 'enter your two-step sign-in code first';
  end if;
  if not private.is_family_member(fid) then
    raise exception 'not a member of this family';
  end if;
  insert into public.family_invites (family_id, created_by)
  values (fid, (select auth.uid()))
  returning code into invite_code;
  return invite_code;
end;
$$;

create or replace function public.join_family(invite_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  fid uuid;
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'not signed in';
  end if;
  if not private.mfa_ok() then
    raise exception 'enter your two-step sign-in code first';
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
