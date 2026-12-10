-- Budget: manual accounts (e.g. a loan from a family member that can't be
-- linked through Plaid), a payments log for them, and savings / payoff goals.

-- ---------------------------------------------------------------------------
-- Manual accounts live in bank_accounts with no connection.
-- ---------------------------------------------------------------------------
alter table public.bank_accounts
  alter column connection_id drop not null,
  alter column plaid_account_id drop not null,
  add column manual boolean not null default false,
  add column apr numeric(5, 2) check (apr between 0 and 100),
  add column lender text check (length(lender) between 1 and 80),
  add constraint bank_accounts_manual_has_no_connection
    check (manual = (connection_id is null) and manual = (plaid_account_id is null));

-- Owners create, edit and delete their manual accounts. Linked accounts stay
-- server-written; only their nickname and hidden flag can change (trigger below).
create policy "create manual accounts" on public.bank_accounts for insert to authenticated
  with check (user_id = (select auth.uid()) and manual);
create policy "delete manual accounts" on public.bank_accounts for delete to authenticated
  using (user_id = (select auth.uid()) and manual);
grant insert (user_id, name, type, subtype, current_cents, currency, display_name, hidden, manual, apr, lender, balances_at)
  on public.bank_accounts to authenticated;
grant update (name, subtype, current_cents, apr, lender, balances_at) on public.bank_accounts to authenticated;
grant delete on public.bank_accounts to authenticated;

create function private.guard_linked_account_edit()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- The server (service role) writes Plaid data; browsers may only rename or hide a linked account.
  if not old.manual and (select auth.role()) = 'authenticated' and (
    new.name is distinct from old.name or new.subtype is distinct from old.subtype
    or new.current_cents is distinct from old.current_cents or new.apr is distinct from old.apr
    or new.lender is distinct from old.lender or new.balances_at is distinct from old.balances_at
  ) then
    raise exception 'Linked accounts are updated from the bank';
  end if;
  return new;
end;
$$;
create trigger bank_accounts_guard_linked before update on public.bank_accounts
  for each row execute function private.guard_linked_account_edit();

-- Keep the net worth trend moving for manual accounts: one snapshot per day.
create function private.snapshot_manual_account()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.manual and (tg_op = 'INSERT' or new.current_cents is distinct from old.current_cents) then
    insert into public.balance_snapshots (account_id, day, current_cents)
    values (new.id, (now() at time zone 'America/New_York')::date, new.current_cents)
    on conflict (account_id, day) do update set current_cents = excluded.current_cents;
  end if;
  return new;
end;
$$;
create trigger bank_accounts_snapshot_manual after insert or update on public.bank_accounts
  for each row execute function private.snapshot_manual_account();

-- ---------------------------------------------------------------------------
-- Payments on manual accounts. Recording one lowers the balance owed (or, for
-- an asset, raises it as a deposit); deleting it puts the balance back.
-- ---------------------------------------------------------------------------
create table public.account_payments (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.bank_accounts (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  date date not null default current_date,
  amount_cents bigint not null check (amount_cents > 0),
  note text check (length(note) <= 200),
  created_at timestamptz not null default now()
);
create index account_payments_account_idx on public.account_payments (account_id, date desc);

create function private.owns_manual_account(aid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.bank_accounts a where a.id = aid and a.manual and a.user_id = (select auth.uid()));
$$;
revoke execute on function private.owns_manual_account(uuid) from public, anon;
grant execute on function private.owns_manual_account(uuid) to authenticated;

create function private.apply_account_payment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  dir int;
  aid uuid;
  amt bigint;
begin
  if tg_op = 'DELETE' then aid := old.account_id; amt := old.amount_cents;
  else aid := new.account_id; amt := new.amount_cents; end if;
  -- Loans and cards: a payment lowers what's owed. Assets: a deposit raises the balance.
  select case when a.type in ('loan', 'credit') then -1 else 1 end into dir
  from public.bank_accounts a where a.id = aid;
  if tg_op = 'DELETE' then dir := -dir; end if;
  update public.bank_accounts
    set current_cents = coalesce(current_cents, 0) + dir * amt, balances_at = now()
    where id = aid;
  return null;
end;
$$;
create trigger account_payments_apply after insert or delete on public.account_payments
  for each row execute function private.apply_account_payment();

alter table public.account_payments enable row level security;
create policy "read payments" on public.account_payments for select to authenticated
  using (private.can_read_account(account_id));
create policy "record payments" on public.account_payments for insert to authenticated
  with check (user_id = (select auth.uid()) and private.owns_manual_account(account_id));
create policy "delete payments" on public.account_payments for delete to authenticated
  using (private.owns_manual_account(account_id));
revoke update on public.account_payments from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Goals: save toward an amount, or pay off a loan, with a planned monthly amount.
-- Owned by a person (private) or a family (any member edits).
-- ---------------------------------------------------------------------------
create table public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete cascade,
  family_id uuid references public.families (id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  kind text not null default 'save' check (kind in ('save', 'payoff')),
  -- The account it tracks: a savings account's balance, or a loan's balance owed.
  account_id uuid references public.bank_accounts (id) on delete set null,
  target_cents bigint not null check (target_cents > 0),
  -- Payoff goals: what was owed when the goal started. Save goals without an
  -- account: what's been put aside so far, entered by hand.
  start_cents bigint,
  saved_cents bigint not null default 0 check (saved_cents >= 0),
  monthly_cents bigint check (monthly_cents >= 0),
  target_date date,
  created_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  check ((user_id is null) <> (family_id is null))
);
create index savings_goals_user_idx on public.savings_goals (user_id);
create index savings_goals_family_idx on public.savings_goals (family_id);

alter table public.savings_goals enable row level security;
create policy "read goals" on public.savings_goals for select to authenticated
  using (user_id = (select auth.uid()) or (family_id is not null and private.is_family_member(family_id)));
create policy "create goals" on public.savings_goals for insert to authenticated
  with check (user_id = (select auth.uid()) or (family_id is not null and private.is_family_member(family_id)));
create policy "update goals" on public.savings_goals for update to authenticated
  using (user_id = (select auth.uid()) or (family_id is not null and private.is_family_member(family_id)))
  with check (user_id = (select auth.uid()) or (family_id is not null and private.is_family_member(family_id)));
create policy "delete goals" on public.savings_goals for delete to authenticated
  using (user_id = (select auth.uid()) or (family_id is not null and private.is_family_member(family_id)));
