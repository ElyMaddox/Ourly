-- Budget, steps 2 to 5: transactions, categories, merchant rules, limits,
-- sharing accounts with families, and daily balance history.
-- Plaid data (transactions, snapshots) is written only by the server.

-- ---------------------------------------------------------------------------
-- Categories: built-in (key set, owner null) + custom per person.
-- kind: expense counts as spending, income as income, transfer as neither.
-- ---------------------------------------------------------------------------
create table public.budget_categories (
  id uuid primary key default gen_random_uuid(),
  key text unique,
  name text not null check (length(name) between 1 and 40),
  color text not null default '#9ca3af' check (color ~ '^#[0-9a-fA-F]{6}$'),
  kind text not null default 'expense' check (kind in ('expense', 'income', 'transfer')),
  position smallint not null default 100,
  owner_id uuid default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  check ((key is null) = (owner_id is not null))
);
create index budget_categories_owner_idx on public.budget_categories (owner_id);

insert into public.budget_categories (key, name, color, kind, position, owner_id) values
  ('groceries',     'Groceries',     '#16a34a', 'expense',  1, null),
  ('dining',        'Dining',        '#ea580c', 'expense',  2, null),
  ('housing',       'Housing',       '#7c3aed', 'expense',  3, null),
  ('utilities',     'Utilities',     '#0891b2', 'expense',  4, null),
  ('transport',     'Transport',     '#2563eb', 'expense',  5, null),
  ('shopping',      'Shopping',      '#db2777', 'expense',  6, null),
  ('health',        'Health',        '#dc2626', 'expense',  7, null),
  ('entertainment', 'Entertainment', '#ca8a04', 'expense',  8, null),
  ('travel',        'Travel',        '#0d9488', 'expense',  9, null),
  ('kids',          'Kids',          '#f472b6', 'expense', 10, null),
  ('subscriptions', 'Subscriptions', '#6366f1', 'expense', 11, null),
  ('gifts',         'Gifts',         '#e11d48', 'expense', 12, null),
  ('other',         'Other',         '#78716c', 'expense', 13, null),
  ('income',        'Income',        '#15803d', 'income',  20, null),
  ('transfers',     'Transfers',     '#a8a29e', 'transfer', 21, null);

-- ---------------------------------------------------------------------------
-- Sharing an account with a family: full (balance + transactions) or balance.
-- ---------------------------------------------------------------------------
create table public.account_shares (
  account_id uuid not null references public.bank_accounts (id) on delete cascade,
  family_id uuid not null references public.families (id) on delete cascade,
  level text not null default 'full' check (level in ('full', 'balance')),
  created_at timestamptz not null default now(),
  primary key (account_id, family_id)
);
create index account_shares_family_idx on public.account_shares (family_id);

-- ---------------------------------------------------------------------------
-- Transactions. amount_cents follows Plaid: positive = money out.
-- ---------------------------------------------------------------------------
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.bank_accounts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  plaid_transaction_id text not null unique,
  pending_transaction_id text,
  date date not null,
  authorized_date date,
  amount_cents bigint not null,
  currency text not null default 'USD',
  name text not null default '',
  merchant_name text,
  logo_url text,
  pfc_primary text,
  pfc_detailed text,
  category_id uuid references public.budget_categories (id) on delete set null,
  category_by_user boolean not null default false,
  pending boolean not null default false,
  hidden boolean not null default false,
  note text check (length(note) <= 500),
  created_at timestamptz not null default now()
);
create index transactions_account_date_idx on public.transactions (account_id, date desc);
create index transactions_user_date_idx on public.transactions (user_id, date desc);

-- Merchant rules: "always put this merchant in this category" for one person's accounts.
create table public.category_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  merchant text not null check (length(merchant) between 1 and 200),
  category_id uuid not null references public.budget_categories (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, merchant)
);

-- Monthly limits, for one person (user_id) or one family (family_id).
-- category_id null = overall limit.
create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete cascade,
  family_id uuid references public.families (id) on delete cascade,
  category_id uuid references public.budget_categories (id) on delete cascade,
  amount_cents bigint not null check (amount_cents > 0),
  created_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  check ((user_id is null) <> (family_id is null)),
  unique nulls not distinct (user_id, family_id, category_id)
);
create index budgets_family_idx on public.budgets (family_id);

-- One balance per account per day, for the net worth trend.
create table public.balance_snapshots (
  account_id uuid not null references public.bank_accounts (id) on delete cascade,
  day date not null,
  current_cents bigint,
  primary key (account_id, day)
);

-- ---------------------------------------------------------------------------
-- Access helpers
-- ---------------------------------------------------------------------------
-- Can the caller see this account? Owner, or a member of a family it is shared with.
create function private.can_read_account(aid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.bank_accounts a
    where a.id = aid and (
      a.user_id = (select auth.uid())
      or exists (
        select 1 from public.account_shares s
        join public.family_members m on m.family_id = s.family_id
        where s.account_id = a.id and m.user_id = (select auth.uid())
      )
    )
  );
$$;

-- Can the caller see (and recategorize) this account's transactions?
-- Owner, or a member of a family it is shared with at the full level.
create function private.can_read_account_transactions(aid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.bank_accounts a
    where a.id = aid and (
      a.user_id = (select auth.uid())
      or exists (
        select 1 from public.account_shares s
        join public.family_members m on m.family_id = s.family_id
        where s.account_id = a.id and s.level = 'full' and m.user_id = (select auth.uid())
      )
    )
  );
$$;

create function private.owns_account(aid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.bank_accounts a where a.id = aid and a.user_id = (select auth.uid()));
$$;

revoke execute on function private.can_read_account(uuid) from public, anon;
revoke execute on function private.can_read_account_transactions(uuid) from public, anon;
revoke execute on function private.owns_account(uuid) from public, anon;
grant execute on function private.can_read_account(uuid) to authenticated;
grant execute on function private.can_read_account_transactions(uuid) to authenticated;
grant execute on function private.owns_account(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.budget_categories enable row level security;
alter table public.account_shares enable row level security;
alter table public.transactions enable row level security;
alter table public.category_rules enable row level security;
alter table public.budgets enable row level security;
alter table public.balance_snapshots enable row level security;

-- Accounts shared with my family are visible to me too (step 1 allowed owner only).
drop policy "read own accounts" on public.bank_accounts;
create policy "read own or shared accounts" on public.bank_accounts for select to authenticated
  using (user_id = (select auth.uid()) or private.can_read_account(id));

-- Categories: built-ins, mine, and those of people I share a family with (their
-- transactions on shared accounts may use them).
create policy "read categories" on public.budget_categories for select to authenticated
  using (owner_id is null or owner_id = (select auth.uid()) or private.shares_family(owner_id));
create policy "create own categories" on public.budget_categories for insert to authenticated
  with check (owner_id = (select auth.uid()) and key is null);
create policy "update own categories" on public.budget_categories for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()) and key is null);
create policy "delete own categories" on public.budget_categories for delete to authenticated
  using (owner_id = (select auth.uid()));

create policy "read shares" on public.account_shares for select to authenticated
  using (private.owns_account(account_id) or private.is_family_member(family_id));
create policy "owner shares" on public.account_shares for insert to authenticated
  with check (private.owns_account(account_id) and private.is_family_member(family_id));
create policy "owner changes share" on public.account_shares for update to authenticated
  using (private.owns_account(account_id)) with check (private.owns_account(account_id));
create policy "owner unshares" on public.account_shares for delete to authenticated
  using (private.owns_account(account_id));

create policy "read transactions" on public.transactions for select to authenticated
  using (private.can_read_account_transactions(account_id));
create policy "recategorize transactions" on public.transactions for update to authenticated
  using (private.can_read_account_transactions(account_id))
  with check (private.can_read_account_transactions(account_id));
revoke insert, update, delete on public.transactions from anon, authenticated;
grant update (category_id, category_by_user, hidden, note) on public.transactions to authenticated;

create policy "own rules" on public.category_rules for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "read budgets" on public.budgets for select to authenticated
  using (user_id = (select auth.uid()) or (family_id is not null and private.is_family_member(family_id)));
create policy "create budgets" on public.budgets for insert to authenticated
  with check (user_id = (select auth.uid()) or (family_id is not null and private.is_family_member(family_id)));
create policy "update budgets" on public.budgets for update to authenticated
  using (user_id = (select auth.uid()) or (family_id is not null and private.is_family_member(family_id)))
  with check (user_id = (select auth.uid()) or (family_id is not null and private.is_family_member(family_id)));
create policy "delete budgets" on public.budgets for delete to authenticated
  using (user_id = (select auth.uid()) or (family_id is not null and private.is_family_member(family_id)));

create policy "read snapshots" on public.balance_snapshots for select to authenticated
  using (private.can_read_account(account_id));
revoke insert, update, delete on public.balance_snapshots from anon, authenticated;
