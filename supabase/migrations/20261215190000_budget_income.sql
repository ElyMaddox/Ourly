-- Expected monthly income, for one person (user_id) or one family (family_id).
-- The Budgets tab uses it to project what's left over if the limits hold.
-- Same access as budgets: your own, or any family you belong to.
create table public.budget_incomes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete cascade,
  family_id uuid references public.families (id) on delete cascade,
  amount_cents bigint not null check (amount_cents > 0 and amount_cents < 100000000000),
  created_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  check ((user_id is null) <> (family_id is null)),
  unique nulls not distinct (user_id, family_id)
);
create index budget_incomes_family_idx on public.budget_incomes (family_id);

alter table public.budget_incomes enable row level security;

create policy "read budget incomes" on public.budget_incomes for select to authenticated
  using (user_id = (select auth.uid()) or (family_id is not null and private.is_family_member(family_id)));
create policy "create budget incomes" on public.budget_incomes for insert to authenticated
  with check (user_id = (select auth.uid()) or (family_id is not null and private.is_family_member(family_id)));
create policy "update budget incomes" on public.budget_incomes for update to authenticated
  using (user_id = (select auth.uid()) or (family_id is not null and private.is_family_member(family_id)))
  with check (user_id = (select auth.uid()) or (family_id is not null and private.is_family_member(family_id)));
create policy "delete budget incomes" on public.budget_incomes for delete to authenticated
  using (user_id = (select auth.uid()) or (family_id is not null and private.is_family_member(family_id)));

revoke all on public.budget_incomes from anon;
