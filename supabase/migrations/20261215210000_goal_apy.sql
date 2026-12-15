-- Average yearly interest (APY, %) a savings goal grows at, for the forecast.
-- null = use the linked account's rate, if it has one.
alter table public.savings_goals add column apy numeric(6, 3)
  check (apy >= 0 and apy <= 100);
