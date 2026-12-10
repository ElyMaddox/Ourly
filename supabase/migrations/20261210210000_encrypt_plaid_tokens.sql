-- Plaid access tokens move into Supabase Vault, which encrypts them at rest.
-- plaid_tokens keeps only the Vault secret's id and the sync cursor, so a copy
-- of the table (or a read of it with the service key) no longer hands out live
-- bank access. The server reads and writes tokens only through the two
-- functions below, which only the service role may call.

alter table public.plaid_tokens add column token_secret_id uuid;

-- Move every existing token into Vault, one secret per connection.
update public.plaid_tokens t
set token_secret_id = vault.create_secret(
      t.access_token,
      'plaid_token_' || t.connection_id::text,
      'Plaid access token for bank connection ' || t.connection_id::text
    ),
    updated_at = now()
where t.token_secret_id is null;

alter table public.plaid_tokens alter column token_secret_id set not null;
alter table public.plaid_tokens drop column access_token;

-- Save (or replace) the token for a connection.
create function public.save_plaid_token(conn uuid, token text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  sid uuid;
  secret_name text := 'plaid_token_' || conn::text;
begin
  if token is null or length(token) = 0 then
    raise exception 'token is required';
  end if;
  select t.token_secret_id into sid from public.plaid_tokens t where t.connection_id = conn;
  if sid is null then
    -- A secret left behind by an earlier link of the same connection.
    select s.id into sid from vault.secrets s where s.name = secret_name;
  end if;
  if sid is null then
    sid := vault.create_secret(token, secret_name, 'Plaid access token for bank connection ' || conn::text);
  else
    perform vault.update_secret(sid, token);
  end if;
  insert into public.plaid_tokens (connection_id, token_secret_id, updated_at)
  values (conn, sid, now())
  on conflict (connection_id) do update
    set token_secret_id = excluded.token_secret_id, updated_at = now();
end;
$$;

-- The decrypted token for a connection, or null when there is none.
create function public.plaid_token(conn uuid)
returns text language sql stable security definer set search_path = '' as $$
  select s.decrypted_secret
  from public.plaid_tokens t
  join vault.decrypted_secrets s on s.id = t.token_secret_id
  where t.connection_id = conn;
$$;

revoke execute on function public.save_plaid_token(uuid, text) from public, anon, authenticated;
revoke execute on function public.plaid_token(uuid) from public, anon, authenticated;
grant execute on function public.save_plaid_token(uuid, text) to service_role;
grant execute on function public.plaid_token(uuid) to service_role;

-- Removing a bank (which cascades to plaid_tokens) deletes its secret too.
create function private.delete_plaid_token_secret() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from vault.secrets s where s.id = old.token_secret_id;
  return old;
end;
$$;
revoke execute on function private.delete_plaid_token_secret() from public, anon, authenticated;

create trigger plaid_tokens_delete_secret after delete on public.plaid_tokens
  for each row execute function private.delete_plaid_token_secret();
