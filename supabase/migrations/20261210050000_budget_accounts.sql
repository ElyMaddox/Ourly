-- Budget, step 1: bank connections (one per Plaid login) and their accounts.
-- Plaid data is written only by the server (Next.js API routes using the service
-- role key). People can read their own rows, and rename or hide their accounts.
-- Money is stored in whole cents.

create table public.bank_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  plaid_item_id text not null unique,
  institution_id text,
  institution_name text not null default 'Bank' check (length(institution_name) between 1 and 120),
  -- ok | needs_login (the bank wants the person to sign in again) | error
  status text not null default 'ok' check (status in ('ok', 'needs_login', 'error')),
  error_code text,
  last_synced_at timestamptz,
  created_at timestamptz not null default now()
);
create index bank_connections_user_idx on public.bank_connections (user_id);

-- Plaid access tokens. Server only: RLS is on with no policies, and the browser
-- roles have no grants at all.
create table public.plaid_tokens (
  connection_id uuid primary key references public.bank_connections (id) on delete cascade,
  access_token text not null,
  transactions_cursor text,
  updated_at timestamptz not null default now()
);
alter table public.plaid_tokens enable row level security;
revoke all on public.plaid_tokens from anon, authenticated;

create table public.bank_accounts (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references public.bank_connections (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  plaid_account_id text not null unique,
  name text not null,
  official_name text,
  mask text,
  -- Plaid's type: depository | credit | loan | investment | other
  type text not null,
  subtype text,
  -- For credit and loan accounts, current is the amount owed.
  current_cents bigint,
  available_cents bigint,
  limit_cents bigint,
  currency text not null default 'USD',
  display_name text check (length(display_name) between 1 and 80),
  hidden boolean not null default false,
  balances_at timestamptz,
  created_at timestamptz not null default now()
);
create index bank_accounts_user_idx on public.bank_accounts (user_id);
create index bank_accounts_connection_idx on public.bank_accounts (connection_id);

alter table public.bank_connections enable row level security;
alter table public.bank_accounts enable row level security;

create policy "read own connections" on public.bank_connections for select to authenticated
  using (user_id = (select auth.uid()));
create policy "read own accounts" on public.bank_accounts for select to authenticated
  using (user_id = (select auth.uid()));
create policy "rename or hide own accounts" on public.bank_accounts for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Browsers only read, plus rename/hide. Everything else goes through the server.
revoke insert, update, delete on public.bank_connections from anon, authenticated;
revoke insert, update, delete on public.bank_accounts from anon, authenticated;
grant update (display_name, hidden) on public.bank_accounts to authenticated;
