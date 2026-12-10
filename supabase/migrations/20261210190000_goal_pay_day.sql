-- Day of the month a goal's payment or deposit is planned (1-28; null = the 1st).
alter table public.savings_goals add column pay_day smallint check (pay_day between 1 and 28);
