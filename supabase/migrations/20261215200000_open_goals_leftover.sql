-- Save goals no longer need a target: "put $1,000 a month in" with no end.
-- Payoff goals still need one (what's owed).
alter table public.savings_goals alter column target_cents drop not null;
alter table public.savings_goals add constraint savings_goals_payoff_target
  check (kind = 'save' or target_cents is not null);

-- What's left over each month (entered by hand), split across Plan goals.
-- A row can hold expected income, the leftover, or both.
alter table public.budget_incomes alter column amount_cents drop not null;
alter table public.budget_incomes add column leftover_cents bigint
  check (leftover_cents >= 0 and leftover_cents < 100000000000);
alter table public.budget_incomes add constraint budget_incomes_something
  check (amount_cents is not null or leftover_cents is not null);
